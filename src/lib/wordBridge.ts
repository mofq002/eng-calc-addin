import { latexToPlainText } from './latexToMathjs';
import { buildEquationParagraphOoxml, buildSdtParagraphOoxml, extractParagraphInner } from './omml';

export type InsertMode = 'formatted' | 'plain' | 'latex';

export interface InsertPayload {
  displayLatex: string;
  formattedValue: string;
  unit: string;
  mode: InsertMode;
  suffixText?: string;
}

export interface VariableLinkPayload {
  id: string;
  name: string;
  displayLatex: string;
  formattedValue: string;
  unit: string;
  mode: InsertMode;
  suffixText?: string;
}

export interface WordOpResult {
  ok: boolean;
  message: string;
}

export interface LinkedBlockPayload {
  tag: string;
  title: string;
  text: string;
  html: string;
  ooxml?: string;
  color?: string;
  label: string;
}

export interface LinkedBlockContent {
  html?: string;
  ooxml?: string;
}

export function isWordHostAvailable(): boolean {
  return (
    typeof window !== 'undefined' &&
    typeof Office !== 'undefined' &&
    Boolean(Office.context) &&
    Office.context.host === Office.HostType.Word
  );
}

export function variableLinkTag(variableId: string): string {
  return `engcalc_var_${variableId}`;
}

export function conclusionLinkTag(conclusionId: string): string {
  return `engcalc_concl_${conclusionId}`;
}

export function sentenceLinkTag(templateId: string): string {
  return `engcalc_sent_${templateId}`;
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

function latexToSimpleHtml(latex: string): string {
  let s = latexToPlainText(latex);
  s = escapeHtml(s);
  s = s.replace(/\^\(([^)]+)\)/g, '<sup>$1</sup>');
  s = s.replace(/\^([a-zA-Z0-9]+)/g, '<sup>$1</sup>');
  s = s.replace(/_([a-zA-Z0-9]+)/g, '<sub>$1</sub>');
  return s;
}

function buildSuffix(payload: InsertPayload): string {
  if (payload.suffixText !== undefined) return payload.suffixText;
  const unitSuffix = payload.unit.trim() ? ` ${payload.unit.trim()}` : '';
  return ` = ${payload.formattedValue}${unitSuffix}`;
}

export function buildOutputText(payload: InsertPayload): string {
  if (payload.mode === 'latex') {
    return `${payload.displayLatex}${buildSuffix(payload)}`;
  }
  return `${latexToPlainText(payload.displayLatex)}${buildSuffix(payload)}`;
}

export function buildOutputHtml(payload: InsertPayload): string {
  const exprHtml =
    payload.mode === 'latex' ? escapeHtml(payload.displayLatex) : latexToSimpleHtml(payload.displayLatex);
  if (payload.suffixText !== undefined) {
    return `<span style="font-family:'Cambria Math','Times New Roman','SimSun',serif;font-size:11pt;">${exprHtml}${escapeHtml(payload.suffixText)}</span>`;
  }
  const unitSuffix = payload.unit.trim() ? ` ${escapeHtml(payload.unit.trim())}` : '';
  return `<span style="font-family:'Cambria Math','Times New Roman','SimSun',serif;font-size:11pt;">${exprHtml} = <b>${escapeHtml(payload.formattedValue)}</b>${unitSuffix}</span>`;
}

export function buildVariableLinkOutput(payload: VariableLinkPayload): { text: string; html: string } {
  const insertPayload: InsertPayload = {
    displayLatex: payload.displayLatex,
    formattedValue: payload.formattedValue,
    unit: payload.unit,
    mode: payload.mode,
    suffixText: payload.suffixText,
  };
  return {
    text: buildOutputText(insertPayload),
    html: buildOutputHtml(insertPayload),
  };
}

export function buildVariableLinkContent(payload: VariableLinkPayload): {
  text: string;
  html: string;
  ooxml?: string;
} {
  const { text, html } = buildVariableLinkOutput(payload);
  let ooxml: string | undefined;
  if (payload.mode === 'formatted') {
    const suffix =
      payload.suffixText !== undefined
        ? payload.suffixText
        : ` = ${payload.formattedValue}${payload.unit.trim() ? ` ${payload.unit.trim()}` : ''}`;
    const eq = buildEquationParagraphOoxml(payload.displayLatex, suffix);
    if (eq.ok) ooxml = eq.ooxml;
  }
  return { text, html, ooxml };
}

export function buildBlockHtml(text: string, color?: string): string {
  const safe = escapeHtml(text).replace(/\r?\n/g, '<br/>');
  const colorStyle = color ? `;color:${color}` : '';
  return `<span style="font-family:'Cambria Math','Times New Roman','SimSun',serif;font-size:11pt${colorStyle};">${safe}</span>`;
}

function fillContentControl(cc: Word.ContentControl, content: LinkedBlockContent): void {
  if (content.ooxml) {
    try {
      cc.insertOoxml(content.ooxml, Word.InsertLocation.replace);
      return;
    } catch {
      // 原生公式插入失败时回退为 HTML
    }
  }
  cc.insertHtml(content.html ?? '', Word.InsertLocation.replace);
}

function escapeXmlText(text: string): string {
  return text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

function buildPlainTextParagraphInner(text: string, color?: string): string {
  const lines = text.split(/\r?\n/);
  const escaped = lines.map((line) => escapeXmlText(line)).join('<w:br/>');
  const colorXml = color ? `<w:color w:val="${color.replace('#', '').toUpperCase()}"/>` : '';
  return `<w:r><w:rPr><w:rFonts w:ascii="Cambria Math" w:hAnsi="Cambria Math" w:eastAsia="SimSun"/><w:sz w:val="22"/><w:szCs w:val="22"/>${colorXml}</w:rPr><w:t xml:space="preserve">${escaped}</w:t></w:r>`;
}

export function buildLinkedBlockSdtOoxml(payload: LinkedBlockPayload): string {
  let inner: string | null = null;
  if (payload.ooxml) {
    inner = extractParagraphInner(payload.ooxml);
  }
  if (!inner) {
    inner = buildPlainTextParagraphInner(payload.text, payload.color);
  }
  return buildSdtParagraphOoxml(payload.tag, payload.title, inner);
}

export async function insertIntoWord(
  payload: InsertPayload
): Promise<{ ok: true; message: string } | { ok: false; message: string }> {
  const plain = buildOutputText(payload);

  if (!isWordHostAvailable()) {
    try {
      await navigator.clipboard.writeText(plain);
      return {
        ok: true,
        message: '当前是浏览器预览模式，已为你复制算式结果，可直接粘贴到 Word。',
      };
    } catch {
      return {
        ok: false,
        message: '当前不在 Word 内打开，且浏览器禁止自动复制，请手动复制下方结果。',
      };
    }
  }

  if (payload.mode === 'formatted') {
    const suffix = buildSuffix(payload);
    const eq = buildEquationParagraphOoxml(payload.displayLatex, suffix);
    if (eq.ok) {
      try {
        await Word.run(async (context) => {
          const range = context.document.getSelection();
          range.insertOoxml(eq.ooxml, Word.InsertLocation.replace);
          await context.sync();
        });
        return { ok: true, message: '已作为 Word 原生公式插入到当前光标位置。' };
      } catch {
        // 回退到下方的 HTML 插入
      }
    }
  }

  try {
    await Word.run(async (context) => {
      const range = context.document.getSelection();
      if (payload.mode === 'formatted') {
        range.insertHtml(buildOutputHtml(payload), Word.InsertLocation.replace);
      } else {
        range.insertText(plain, Word.InsertLocation.replace);
      }
      await context.sync();
    });
    return { ok: true, message: '已插入到 Word 当前光标位置。' };
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    return { ok: false, message: `插入 Word 失败：${msg}` };
  }
}

export async function insertLinkedBlockToWord(
  payload: LinkedBlockPayload
): Promise<WordOpResult & { preview?: boolean }> {
  if (!isWordHostAvailable()) {
    let copied = false;
    try {
      await navigator.clipboard.writeText(payload.text);
      copied = true;
    } catch {
      copied = false;
    }
    return {
      ok: true,
      preview: true,
      message: copied
        ? `浏览器预览模式：已复制${payload.label}文字，并登记了一条模拟的“文档引用”，可到“引用管理”体验取消联动。`
        : `浏览器预览模式：已登记一条模拟的“文档引用”（浏览器未允许自动复制，请手动复制${payload.label}文字）。`,
    };
  }

  try {
    let insertedViaSdt = false;
    try {
      const sdtOoxml = buildLinkedBlockSdtOoxml(payload);
      await Word.run(async (context) => {
        const range = context.document.getSelection();
        range.insertOoxml(sdtOoxml, Word.InsertLocation.replace);
        await context.sync();
      });
      insertedViaSdt = true;
    } catch {
      insertedViaSdt = false;
    }

    if (!insertedViaSdt) {
      await Word.run(async (context) => {
        const range = context.document.getSelection();
        const cc = range.insertContentControl();
        cc.tag = payload.tag;
        cc.title = payload.title;
        fillContentControl(cc, { html: payload.html, ooxml: payload.ooxml });
        await context.sync();
      });
    }

    return {
      ok: true,
      message: `已把${payload.label}“${payload.title}”的联动内容插入 Word 光标处，以后变化会自动更新。`,
    };
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    return { ok: false, message: `插入 Word 联动失败：${msg}` };
  }
}

export async function insertLinkedVariableToWord(
  payload: VariableLinkPayload
): Promise<WordOpResult & { preview?: boolean }> {
  const content = buildVariableLinkContent(payload);
  return insertLinkedBlockToWord({
    tag: variableLinkTag(payload.id),
    title: payload.name,
    text: content.text,
    html: content.html,
    ooxml: content.ooxml,
    label: '变量结果',
  });
}

export async function syncLinkedBlocksInWord(
  blocks: { tag: string; html?: string; ooxml?: string }[]
): Promise<WordOpResult & { updatedCount: number }> {
  if (!isWordHostAvailable()) {
    return { ok: false, message: '当前不在 Word 内，无法刷新文档引用。', updatedCount: 0 };
  }
  if (blocks.length === 0) {
    return { ok: true, message: '没有需要刷新的内容。', updatedCount: 0 };
  }

  try {
    let updatedCount = 0;
    await Word.run(async (context) => {
      const entries = blocks.map((block) => {
        const controls = context.document.contentControls.getByTag(block.tag);
        controls.load('items');
        return { controls, html: block.html, ooxml: block.ooxml };
      });
      await context.sync();

      for (const entry of entries) {
        for (const cc of entry.controls.items) {
          fillContentControl(cc, { html: entry.html, ooxml: entry.ooxml });
          updatedCount++;
        }
      }
      await context.sync();
    });
    return {
      ok: true,
      message: `已刷新 Word 中 ${updatedCount} 处联动引用。`,
      updatedCount,
    };
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    return { ok: false, message: `刷新 Word 联动失败：${msg}`, updatedCount: 0 };
  }
}

export async function unbindLinkedBlockInWord(
  tag: string
): Promise<WordOpResult & { removedCount: number }> {
  if (!isWordHostAvailable()) {
    return { ok: false, message: '当前不在 Word 内。', removedCount: 0 };
  }

  try {
    let removedCount = 0;
    await Word.run(async (context) => {
      const controls = context.document.contentControls.getByTag(tag);
      controls.load('items');
      await context.sync();

      for (const cc of controls.items) {
        cc.delete(true);
        removedCount++;
      }
      await context.sync();
    });
    return {
      ok: true,
      message:
        removedCount > 0
          ? `已取消 Word 联动 ${removedCount} 处，文字保留为当前值，以后不再自动更新。`
          : 'Word 中没有找到对应的联动引用。',
      removedCount,
    };
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    return { ok: false, message: `取消 Word 联动失败：${msg}`, removedCount: 0 };
  }
}

export async function countLinkedBlocksInWord(tags: string[]): Promise<Record<string, number>> {
  const counts: Record<string, number> = {};
  for (const tag of tags) counts[tag] = 0;
  if (!isWordHostAvailable() || tags.length === 0) return counts;

  try {
    await Word.run(async (context) => {
      const entries = tags.map((tag) => {
        const controls = context.document.contentControls.getByTag(tag);
        controls.load('items');
        return { tag, controls };
      });
      await context.sync();

      for (const entry of entries) {
        counts[entry.tag] = entry.controls.items.length;
      }
    });
  } catch {
    // 数量统计失败不影响主流程
  }
  return counts;
}
