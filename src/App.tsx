import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Calculator } from 'lucide-react';
import { QuickCalc } from './components/QuickCalc';
import { VariableLibrary } from './components/VariableLibrary';
import { ConclusionsPanel } from './components/ConclusionsPanel';
import { LibraryPanel } from './components/LibraryPanel';
import { ReferenceManager } from './components/ReferenceManager';
import {
  displaySymbol,
  evaluateVariables,
  formatStaticValue,
  makeVariableId,
  renameReferencesInDefs,
  replaceReferenceInLatex,
  stripLeadingLabel,
  validateVariableName,
  type VarRef,
  type VariableDef,
  type VariableResult,
} from './lib/variables';
import { parseFormulaLine, renderVariableChainDisplay } from './lib/formulaLine';
import { normalizeVariableNameInput, variableNameToLatex } from './lib/greek';
import {
  conclusionUsesVariableName,
  evaluateConclusions,
  evaluateSentenceTemplates,
  makeConclusionId,
  makeTemplateId,
  renameReferencesInConclusions,
  renameReferencesInSentenceTemplates,
  renderConclusionText,
  renderSentenceText,
  sentenceTemplateUsesVariableName,
  validateConclusionRule,
  validateSentenceTemplate,
  type ConclusionRule,
  type SentenceTemplate,
} from './lib/conclusions';
import {
  loadConclusions,
  loadConstants,
  loadFormulaTemplates,
  loadPreviewDocLinks,
  loadSentenceTemplates,
  loadSettings,
  loadVariables,
  saveConclusions,
  saveConstants,
  saveFormulaTemplates,
  savePreviewDocLinks,
  saveSentenceTemplates,
  saveSettings,
  saveVariables,
  type DocLinkKind,
  type PreviewDocLink,
} from './lib/storage';
import { toCalcOptions, type CalcSettings } from './lib/settings';
import {
  STARTER_CONSTANTS,
  STARTER_FORMULA_TEMPLATES,
  makeConstantId,
  makeFormulaTemplateId,
  validateConstantName,
  type ConstantDef,
  type FormulaTemplateDef,
} from './lib/library';
import { buildBackupFile, parseBackupFile, type BackupData } from './lib/backup';
import { loadDocumentSnapshot, saveDocumentSnapshot } from './lib/docStorage';
import {
  buildBlockHtml,
  buildVariableLinkContent,
  conclusionLinkTag,
  insertLinkedBlockToWord,
  insertLinkedVariableToWord,
  isWordHostAvailable,
  sentenceLinkTag,
  syncLinkedBlocksInWord,
  unbindLinkedBlockInWord,
  variableLinkTag,
  type VariableLinkPayload,
} from './lib/wordBridge';
import { DEMO_VARIABLE_SEEDS } from './lib/symbols';

type TabKey = 'calc' | 'vars' | 'conclusions' | 'refs' | 'library';
type NoticeKind = 'ok' | 'err' | 'idle';

interface Banner {
  kind: NoticeKind;
  text: string;
}

interface SyncBlock {
  kind: DocLinkKind;
  refId: string;
  tag: string;
  html: string;
  ooxml?: string;
}

function makePreviewLinkId(): string {
  return `d${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
}

function docTag(kind: DocLinkKind, id: string): string {
  if (kind === 'variable') return variableLinkTag(id);
  if (kind === 'conclusion') return conclusionLinkTag(id);
  return sentenceLinkTag(id);
}

export default function App() {
  const inWord = isWordHostAvailable();
  const [activeTab, setActiveTab] = useState<TabKey>('calc');
  const [settings, setSettings] = useState<CalcSettings>(() => loadSettings());
  const [variables, setVariables] = useState<VariableDef[]>(() => loadVariables());
  const [conclusions, setConclusions] = useState<ConclusionRule[]>(() => loadConclusions());
  const [sentenceTemplates, setSentenceTemplates] = useState<SentenceTemplate[]>(() =>
    loadSentenceTemplates()
  );
  const [constants, setConstants] = useState<ConstantDef[]>(() => loadConstants());
  const [formulaTemplates, setFormulaTemplates] = useState<FormulaTemplateDef[]>(() =>
    loadFormulaTemplates()
  );
  const [previewDocLinks, setPreviewDocLinks] = useState<PreviewDocLink[]>(() =>
    loadPreviewDocLinks()
  );
  const [docLoaded, setDocLoaded] = useState(!inWord);
  const [banner, setBanner] = useState<Banner | null>(null);
  const lastSyncedRef = useRef<Map<string, string>>(new Map());

  useEffect(() => {
    saveSettings(settings);
  }, [settings]);

  useEffect(() => {
    saveVariables(variables);
  }, [variables]);

  useEffect(() => {
    saveConclusions(conclusions);
  }, [conclusions]);

  useEffect(() => {
    saveSentenceTemplates(sentenceTemplates);
  }, [sentenceTemplates]);

  useEffect(() => {
    saveConstants(constants);
  }, [constants]);

  useEffect(() => {
    saveFormulaTemplates(formulaTemplates);
  }, [formulaTemplates]);

  useEffect(() => {
    savePreviewDocLinks(previewDocLinks);
  }, [previewDocLinks]);

  useEffect(() => {
    if (!banner) return;
    const timer = window.setTimeout(() => setBanner(null), 7000);
    return () => window.clearTimeout(timer);
  }, [banner]);

  const notify = useCallback((kind: NoticeKind, text: string) => {
    setBanner({ kind, text });
  }, []);

  useEffect(() => {
    if (!inWord) return;
    let cancelled = false;
    void (async () => {
      const snapshot = await loadDocumentSnapshot();
      if (cancelled) return;
      if (snapshot) {
        setVariables(snapshot.variables);
        setConclusions(snapshot.conclusions);
        setSentenceTemplates(snapshot.sentenceTemplates);
        setConstants(snapshot.constants);
        setFormulaTemplates(snapshot.formulaTemplates);
        setSettings(snapshot.settings);
        lastSyncedRef.current.clear();
        notify('ok', '已从当前 Word 文档读取上次保存的数据。');
      }
      setDocLoaded(true);
    })();
    return () => {
      cancelled = true;
    };
  }, [inWord, notify]);

  const calcOptions = useMemo(() => toCalcOptions(settings), [settings]);
  const evalOutput = useMemo(
    () => evaluateVariables(variables, calcOptions),
    [variables, calcOptions]
  );
  const resultsById = evalOutput.results;

  const conclusionResults = useMemo(
    () => evaluateConclusions(conclusions, variables, resultsById, calcOptions),
    [conclusions, variables, resultsById, calcOptions]
  );

  const sentenceResults = useMemo(
    () => evaluateSentenceTemplates(sentenceTemplates, variables, resultsById),
    [sentenceTemplates, variables, resultsById]
  );

  const backupData = useMemo<BackupData>(
    () => ({
      variables,
      conclusions,
      sentenceTemplates,
      constants,
      formulaTemplates,
      settings,
    }),
    [variables, conclusions, sentenceTemplates, constants, formulaTemplates, settings]
  );

  useEffect(() => {
    if (!inWord || !docLoaded) return;
    const timer = window.setTimeout(() => {
      void saveDocumentSnapshot(backupData).then((out) => {
        if (!out.ok) {
          console.warn('[工程计算] 保存到 Word 文档失败：', out.message);
        }
      });
    }, 700);
    return () => window.clearTimeout(timer);
  }, [inWord, docLoaded, backupData]);

  const refEdgeCount = useMemo(() => {
    let count = 0;
    for (const res of resultsById.values()) count += res.refs.length;
    return count;
  }, [resultsById]);

  const buildPayload = useCallback(
    (def: VariableDef, res: VariableResult): VariableLinkPayload => {
      const unit = res.unit ?? def.unit;
      const chain = renderVariableChainDisplay(def, res, variables, resultsById);
      if (chain) {
        return {
          id: def.id,
          name: def.name,
          displayLatex: chain.displayLatex,
          formattedValue: res.formattedValue ?? '',
          unit,
          mode: settings.insertMode,
          suffixText: chain.suffix,
        };
      }
      return {
        id: def.id,
        name: def.name,
        displayLatex: def.latex,
        formattedValue: res.formattedValue ?? '',
        unit,
        mode: settings.insertMode,
      };
    },
    [settings.insertMode, variables, resultsById]
  );

  const buildSyncBlocks = useCallback((): SyncBlock[] => {
    const blocks: SyncBlock[] = [];
    for (const def of variables) {
      const res = resultsById.get(def.id);
      if (!res?.ok || res.formattedValue === undefined) continue;
      const payload = buildPayload(def, res);
      const content = buildVariableLinkContent(payload);
      blocks.push({
        kind: 'variable',
        refId: def.id,
        tag: variableLinkTag(def.id),
        html: content.html,
        ooxml: content.ooxml,
      });
    }
    for (const rule of conclusions) {
      const res = conclusionResults.get(rule.id);
      if (!res) continue;
      blocks.push({
        kind: 'conclusion',
        refId: rule.id,
        tag: conclusionLinkTag(rule.id),
        html: buildBlockHtml(renderConclusionText(res), res.ok ? undefined : '#9b261c'),
      });
    }
    for (const tpl of sentenceTemplates) {
      const res = sentenceResults.get(tpl.id);
      if (!res) continue;
      blocks.push({
        kind: 'sentence',
        refId: tpl.id,
        tag: sentenceLinkTag(tpl.id),
        html: buildBlockHtml(renderSentenceText(res), res.ok ? undefined : '#9b261c'),
      });
    }
    return blocks;
  }, [
    variables,
    resultsById,
    conclusions,
    conclusionResults,
    sentenceTemplates,
    sentenceResults,
    buildPayload,
  ]);

  useEffect(() => {
    if (!inWord || !docLoaded || settings.linkMode !== 'auto') return;
    const timer = window.setTimeout(async () => {
      const blocks = buildSyncBlocks();
      const changed: SyncBlock[] = [];
      for (const block of blocks) {
        const key = `${block.html}|${block.ooxml ?? ''}`;
        if (lastSyncedRef.current.get(block.tag) === key) continue;
        lastSyncedRef.current.set(block.tag, key);
        changed.push(block);
      }
      if (changed.length === 0) return;
      const out = await syncLinkedBlocksInWord(
        changed.map((block) => ({ tag: block.tag, html: block.html, ooxml: block.ooxml }))
      );
      if (!out.ok) {
        console.warn('[工程计算] 自动刷新 Word 联动失败：', out.message);
      }
    }, 450);
    return () => window.clearTimeout(timer);
  }, [inWord, docLoaded, settings.linkMode, buildSyncBlocks]);

  const handleSaveVariable = useCallback(
    (input: {
      id?: string;
      name: string;
      description: string;
      unit: string;
      latex: string;
      decimals?: number | null;
    }): { ok: boolean; message: string } => {
      const parsed = parseFormulaLine(input.latex);
      const name = input.name.trim()
        ? normalizeVariableNameInput(input.name)
        : parsed.labelName ?? '';
      const nameError = validateVariableName(name, variables, input.id);
      if (nameError) return { ok: false, message: nameError };

      if (!parsed.exprLatex) return { ok: false, message: '请先输入要保存的公式。' };

      const description = input.description.trim();
      const rawUnit = input.unit.trim();
      const decimals =
        typeof input.decimals === 'number' &&
        Number.isFinite(input.decimals) &&
        input.decimals >= 0 &&
        input.decimals <= 6
          ? Math.round(input.decimals)
          : null;
      const now = Date.now();
      const targetId = input.id ?? makeVariableId();
      let nextDefs: VariableDef[];
      let nextConclusions = conclusions;
      let nextTemplates = sentenceTemplates;
      let renameCount = 0;
      let nameChanged = false;

      const existingOld = input.id ? variables.find((v) => v.id === input.id) : undefined;
      if (input.id && !existingOld) {
        return { ok: false, message: '要编辑的变量不存在，可能已被删除。' };
      }
      const preserveStructure = Boolean(input.id) && !parsed.comparison && !parsed.hasChain;

      const mainDefFields: Omit<VariableDef, 'id' | 'createdAt'> = {
        name,
        description,
        unit: parsed.unit ?? rawUnit,
        latex: parsed.exprLatex,
        decimals,
        showChain: parsed.hasChain || (preserveStructure ? Boolean(existingOld?.showChain) : false),
        labelLatex: variableNameToLatex(name),
        comparison: parsed.comparison
          ? {
              op: parsed.comparison.op,
              rightLatex: parsed.comparison.rightPiece.raw,
              rightUnit: parsed.comparison.rightPiece.unit,
            }
          : preserveStructure
            ? existingOld?.comparison ?? null
            : null,
        note: parsed.note ?? (preserveStructure ? existingOld?.note : undefined),
        updatedAt: now,
      };

      if (input.id) {
        const old = existingOld!;
        let working = variables;
        if (old.name !== name) {
          nameChanged = true;
          const renamed = renameReferencesInDefs(variables, old.name, name);
          working = renamed.defs;
          renameCount += renamed.count;
          const renamedConclusions = renameReferencesInConclusions(conclusions, old.name, name);
          nextConclusions = renamedConclusions.rules;
          renameCount += renamedConclusions.count;
          const renamedTemplates = renameReferencesInSentenceTemplates(
            sentenceTemplates,
            old.name,
            name
          );
          nextTemplates = renamedTemplates.templates;
          renameCount += renamedTemplates.count;
        }
        nextDefs = working.map((v) =>
          v.id === input.id ? { ...v, ...mainDefFields } : v
        );
      } else {
        nextDefs = [
          ...variables,
          { id: targetId, ...mainDefFields, createdAt: now },
        ];
      }

      // 识别比较右侧内联定义的允许值变量，如 [σ]=15 MPa
      const addedAllowed: VariableDef[] = [];
      for (const assignment of parsed.inlineAssignments) {
        if (assignment.name === name) continue;
        if (nextDefs.some((v) => v.name === assignment.name)) continue;
        if (validateVariableName(assignment.name, nextDefs)) continue;
        const allowedDef: VariableDef = {
          id: makeVariableId(),
          name: assignment.name,
          description: '允许值（公式自动识别）',
          unit: assignment.unit ?? '',
          latex: assignment.latex,
          decimals: null,
          showChain: false,
          labelLatex: variableNameToLatex(assignment.name),
          comparison: null,
          note: undefined,
          createdAt: now,
          updatedAt: now,
        };
        nextDefs = [...nextDefs, allowedDef];
        addedAllowed.push(allowedDef);
      }

      const evaluated = evaluateVariables(nextDefs, toCalcOptions(settings));
      if (evaluated.cycleNames.length > 0) {
        return {
          ok: false,
          message: `保存失败：检测到循环引用（${evaluated.cycleNames.join(' → ')}）。变量不能直接或间接引用自己，请修改公式。`,
        };
      }

      const targetResult = evaluated.results.get(targetId);
      if (!targetResult || (!targetResult.ok && !targetResult.pending)) {
        return {
          ok: false,
          message: `保存失败：${targetResult?.error ?? '公式暂时无法计算。'} 请修正后再保存。`,
        };
      }

      setVariables(nextDefs);
      if (nameChanged) {
        setConclusions(nextConclusions);
        setSentenceTemplates(nextTemplates);
      }

      const extraNotes: string[] = [];
      if (addedAllowed.length > 0) {
        extraNotes.push(
          `已自动创建允许值变量 ${addedAllowed.map((v) => displaySymbol(v.name)).join('、')}`
        );
      }
      if (targetResult.pending) {
        const missing = (targetResult.missingSymbols ?? targetResult.unknownSymbols)
          .map(displaySymbol)
          .join('、');
        extraNotes.push(`当前缺少符号 ${missing || '（未知）'}，补齐后会自动计算`);
      } else if (targetResult.warnings.length > 0) {
        extraNotes.push(targetResult.warnings[0]);
      }
      const suffix = extraNotes.length > 0 ? `（${extraNotes.join('；')}）` : '';

      if (input.id) {
        const base =
          renameCount > 0
            ? `已更新变量 ${name}，并自动同步了 ${renameCount} 处引用（含公式、结论和正文模板）。`
            : `已更新变量 ${name}。`;
        return { ok: true, message: `${base}${suffix}` };
      }
      const base = targetResult.pending
        ? `已保存变量 ${name}（待定义）。`
        : `已保存变量 ${name}，其他公式里可以直接用它计算。`;
      return { ok: true, message: `${base}${suffix}` };
    },
    [variables, conclusions, sentenceTemplates, settings]
  );

  const handleAssignVariables = useCallback(
    (
      inputs: { name: string; valueLatex: string; unit: string }[]
    ): { ok: boolean; message: string } => {
      if (inputs.length === 0) {
        return { ok: false, message: '没有需要赋值的变量。' };
      }
      let nextDefs = variables;
      const created: VariableDef[] = [];
      const now = Date.now();

      for (const input of inputs) {
        const name = normalizeVariableNameInput(input.name);
        const nameError = validateVariableName(name, nextDefs);
        if (nameError) return { ok: false, message: `赋值失败：${nameError}` };

        const rawValue = input.valueLatex.trim();
        if (!rawValue) {
          return { ok: false, message: `请填写变量 ${displaySymbol(name)} 的数值。` };
        }
        const parsedValue = parseFormulaLine(rawValue);
        if (!parsedValue.exprLatex) {
          return { ok: false, message: `变量 ${displaySymbol(name)} 的数值写法有误，请填写数字或算式。` };
        }
        const unit = parsedValue.unit ?? input.unit.trim();
        const def: VariableDef = {
          id: makeVariableId(),
          name,
          description: '未定义变量赋值',
          unit,
          latex: parsedValue.exprLatex,
          decimals: null,
          showChain: false,
          labelLatex: variableNameToLatex(name),
          comparison: null,
          note: undefined,
          createdAt: now,
          updatedAt: now,
        };
        nextDefs = [...nextDefs, def];
        created.push(def);
      }

      const evaluated = evaluateVariables(nextDefs, toCalcOptions(settings));
      if (evaluated.cycleNames.length > 0) {
        return {
          ok: false,
          message: `赋值失败：检测到循环引用（${evaluated.cycleNames.join(' → ')}）。`,
        };
      }
      const failed = created
        .map((d) => ({ def: d, result: evaluated.results.get(d.id) }))
        .find((item) => !item.result || !item.result.ok);
      if (failed) {
        return {
          ok: false,
          message: `赋值失败：${displaySymbol(failed.def.name)} ${
            failed.result?.error ?? '暂时无法计算'
          }`,
        };
      }

      setVariables(nextDefs);
      return {
        ok: true,
        message: `已赋值 ${created
          .map((d) => {
            const r = evaluated.results.get(d.id);
            return `${displaySymbol(d.name)} = ${r?.formattedValue ?? ''}${
              r?.unit ? ` ${r.unit}` : ''
            }`;
          })
          .join('、')}，并已存入变量库。`,
      };
    },
    [variables, settings]
  );

  const handleDeleteVariable = useCallback(
    (id: string): { ok: boolean; message: string } => {
      const target = variables.find((v) => v.id === id);
      if (!target) return { ok: false, message: '变量不存在，可能已被删除。' };
      const res = resultsById.get(id);
      const dependentIds = res?.dependentIds ?? [];
      const dependents = dependentIds
        .map((did) => variables.find((v) => v.id === did))
        .filter((v): v is VariableDef => Boolean(v));

      let nextDefs = variables.filter((v) => v.id !== id);
      let message = `已删除变量 ${target.name}。`;

      if (dependents.length > 0) {
        if (!res?.ok || res.value === undefined) {
          return {
            ok: false,
            message: `变量 ${target.name} 正被 ${dependents.map((d) => d.name).join('、')} 引用，但它当前计算有误，无法自动替换为数值。请先修正计算，或到“引用管理”手动取消引用后再删除。`,
          };
        }
        const replacement = formatStaticValue(res.value);
        const depNames = dependents.map((d) => d.name).join('、');
        nextDefs = nextDefs.map((v) => {
          if (!dependentIds.includes(v.id)) return v;
          const replaced = replaceReferenceInLatex(v.latex, target.name, replacement);
          let next: VariableDef = v;
          let changed = false;
          if (replaced.count > 0) {
            next = { ...next, latex: replaced.latex };
            changed = true;
          }
          if (v.comparison) {
            const compReplaced = replaceReferenceInLatex(
              v.comparison.rightLatex,
              target.name,
              replacement
            );
            if (compReplaced.count > 0) {
              next = { ...next, comparison: { ...v.comparison, rightLatex: compReplaced.latex } };
              changed = true;
            }
          }
          return changed ? { ...next, updatedAt: Date.now() } : v;
        });
        message = `已删除变量 ${target.name}，并把 ${depNames} 中的引用替换为当前数值 ${replacement}（已断开联动）。`;
      }

      const affectedConclusions = conclusions.filter((r) =>
        conclusionUsesVariableName(r, target.name)
      ).length;
      const affectedTemplates = sentenceTemplates.filter((t) =>
        sentenceTemplateUsesVariableName(t, target.name)
      ).length;
      if (affectedConclusions + affectedTemplates > 0) {
        message += ` 注意：有 ${affectedConclusions} 条结论、${affectedTemplates} 条正文模板引用了 ${target.name}，请到“结论正文”中修改。`;
      }

      setVariables(nextDefs);
      setPreviewDocLinks((prev) =>
        prev.filter((l) => !(l.kind === 'variable' && l.refId === id))
      );
      lastSyncedRef.current.delete(variableLinkTag(id));
      if (inWord) {
        void unbindLinkedBlockInWord(variableLinkTag(id));
      }
      return { ok: true, message };
    },
    [variables, resultsById, conclusions, sentenceTemplates, inWord]
  );

  const handleCancelReference = useCallback(
    (fromId: string, ref: VarRef): { ok: boolean; message: string } => {
      const from = variables.find((v) => v.id === fromId);
      const target = variables.find((v) => v.id === ref.variableId);
      const targetRes = resultsById.get(ref.variableId);
      if (!from || !target) {
        return { ok: false, message: '引用关系已失效，请刷新后重试。' };
      }
      if (!targetRes?.ok || targetRes.value === undefined) {
        return {
          ok: false,
          message: `变量 ${target.name} 当前无法计算，不能替换为数值。请先修正它。`,
        };
      }

      const replacement = formatStaticValue(targetRes.value);
      const replaced = replaceReferenceInLatex(from.latex, target.name, replacement);
      if (replaced.count === 0) {
        return {
          ok: false,
          message: `没有在 ${from.name} 的公式中找到 ${target.name} 的引用。`,
        };
      }

      const nextDefs = variables.map((v) =>
        v.id === fromId ? { ...v, latex: replaced.latex, updatedAt: Date.now() } : v
      );

      const beforeOk = resultsById.get(fromId)?.ok ?? false;
      if (beforeOk) {
        const after = evaluateVariables(nextDefs, toCalcOptions(settings)).results.get(fromId);
        if (!after?.ok) {
          return {
            ok: false,
            message: `取消引用失败：替换后 ${from.name} 的公式暂时无法计算（${after?.error ?? '未知错误'}），请手动编辑公式。`,
          };
        }
      }

      setVariables(nextDefs);
      return {
        ok: true,
        message: `已取消引用：把 ${from.name} 公式中的 ${target.name} 替换为当前数值 ${replacement}。以后 ${target.name} 再变化，${from.name} 不会跟着变。`,
      };
    },
    [variables, resultsById, settings]
  );

  const handleLoadDemo = useCallback((): { ok: boolean; message: string } => {
    const conflicts = DEMO_VARIABLE_SEEDS.filter((seed) =>
      variables.some((v) => v.name.toLowerCase() === seed.name.toLowerCase())
    );
    if (conflicts.length > 0) {
      return {
        ok: false,
        message: `已存在同名变量（${conflicts.map((c) => c.name).join('、')}），未重复载入示例。`,
      };
    }
    const now = Date.now();
    const added: VariableDef[] = DEMO_VARIABLE_SEEDS.map((seed) => ({
      id: makeVariableId(),
      ...seed,
      createdAt: now,
      updatedAt: now,
    }));
    setVariables((prev) => [...prev, ...added]);
    return {
      ok: true,
      message:
        '已载入示例变量 A1 和 B1，其中 B1 引用了 A1。试着编辑 A1 的公式并保存，B1 会自动跟着变。',
    };
  }, [variables]);

  const handleInsertLinked = useCallback(
    async (variableId: string) => {
      const def = variables.find((v) => v.id === variableId);
      const res = resultsById.get(variableId);
      if (!def || !res?.ok) {
        notify('err', '该变量当前无法计算，不能插入联动结果。');
        return;
      }
      const out = await insertLinkedVariableToWord(buildPayload(def, res));
      if (!out.ok) {
        notify('err', out.message);
        return;
      }
      if (out.preview) {
        setPreviewDocLinks((prev) => [
          {
            id: makePreviewLinkId(),
            kind: 'variable',
            refId: variableId,
            createdAt: Date.now(),
          },
          ...prev,
        ]);
      }
      notify('ok', out.message);
    },
    [variables, resultsById, buildPayload, notify]
  );

  const handleSaveConclusion = useCallback(
    (input: {
      id?: string;
      name: string;
      conditionLatex: string;
      trueText: string;
      falseText: string;
    }): { ok: boolean; message: string } => {
      const name = input.name.trim();
      if (!name) return { ok: false, message: '请填写结论名称（例如 承载力验算结论）。' };
      const duplicate = conclusions.find(
        (c) => c.id !== input.id && c.name.toLowerCase() === name.toLowerCase()
      );
      if (duplicate) return { ok: false, message: `结论名称“${name}”已存在，请换一个。` };

      const conditionLatex = input.conditionLatex.trim();
      if (!conditionLatex) {
        return { ok: false, message: '请填写判断条件（例如 P < A1）。' };
      }
      const trueText = input.trueText.trim();
      const falseText = input.falseText.trim();
      if (!trueText || !falseText) {
        return { ok: false, message: '请填写“满足时显示文字”和“不满足时显示文字”。' };
      }

      const now = Date.now();
      const existing = input.id ? conclusions.find((c) => c.id === input.id) : undefined;
      const rule: ConclusionRule = {
        id: existing?.id ?? makeConclusionId(),
        name,
        conditionLatex,
        trueText,
        falseText,
        createdAt: existing?.createdAt ?? now,
        updatedAt: now,
      };

      const error = validateConclusionRule(rule, variables, resultsById, calcOptions);
      if (error) return { ok: false, message: `保存失败：${error}` };

      setConclusions(
        existing ? conclusions.map((c) => (c.id === rule.id ? rule : c)) : [...conclusions, rule]
      );
      return {
        ok: true,
        message: existing
          ? `已更新结论 ${name}。`
          : `已保存结论 ${name}，可以点击“插入 Word（联动）”。`,
      };
    },
    [conclusions, variables, resultsById, calcOptions]
  );

  const handleDeleteConclusion = useCallback(
    (id: string): { ok: boolean; message: string } => {
      const rule = conclusions.find((c) => c.id === id);
      if (!rule) return { ok: false, message: '结论规则不存在，可能已被删除。' };
      setConclusions((prev) => prev.filter((c) => c.id !== id));
      setPreviewDocLinks((prev) =>
        prev.filter((l) => !(l.kind === 'conclusion' && l.refId === id))
      );
      lastSyncedRef.current.delete(conclusionLinkTag(id));
      if (inWord) {
        void unbindLinkedBlockInWord(conclusionLinkTag(id));
      }
      return { ok: true, message: `已删除结论规则 ${rule.name}。` };
    },
    [conclusions, inWord]
  );

  const handleInsertConclusion = useCallback(
    async (id: string) => {
      const rule = conclusions.find((c) => c.id === id);
      const res = conclusionResults.get(id);
      if (!rule || !res) {
        notify('err', '结论规则不存在。');
        return;
      }
      if (!res.ok) {
        notify('err', `当前结论无法生成：${res.error ?? '请先修正变量或条件'}。`);
        return;
      }
      const text = renderConclusionText(res);
      const out = await insertLinkedBlockToWord({
        tag: conclusionLinkTag(rule.id),
        title: rule.name,
        text,
        html: buildBlockHtml(text),
        label: '结论',
      });
      if (!out.ok) {
        notify('err', out.message);
        return;
      }
      if (out.preview) {
        setPreviewDocLinks((prev) => [
          {
            id: makePreviewLinkId(),
            kind: 'conclusion',
            refId: rule.id,
            createdAt: Date.now(),
          },
          ...prev,
        ]);
      }
      notify('ok', out.message);
    },
    [conclusions, conclusionResults, notify]
  );

  const handleSaveSentenceTemplate = useCallback(
    (input: { id?: string; name: string; template: string }): { ok: boolean; message: string } => {
      const name = input.name.trim();
      if (!name) return { ok: false, message: '请填写模板名称（例如 弯矩计算结果说明）。' };
      const duplicate = sentenceTemplates.find(
        (t) => t.id !== input.id && t.name.toLowerCase() === name.toLowerCase()
      );
      if (duplicate) return { ok: false, message: `模板名称“${name}”已存在，请换一个。` };

      const templateText = input.template.trim();
      if (!templateText) return { ok: false, message: '请填写句子内容。' };

      const now = Date.now();
      const existing = input.id
        ? sentenceTemplates.find((t) => t.id === input.id)
        : undefined;
      const tpl: SentenceTemplate = {
        id: existing?.id ?? makeTemplateId(),
        name,
        template: templateText,
        createdAt: existing?.createdAt ?? now,
        updatedAt: now,
      };

      const error = validateSentenceTemplate(tpl, variables, resultsById);
      if (error) return { ok: false, message: `保存失败：${error}` };

      setSentenceTemplates(
        existing
          ? sentenceTemplates.map((t) => (t.id === tpl.id ? tpl : t))
          : [...sentenceTemplates, tpl]
      );
      return {
        ok: true,
        message: existing
          ? `已更新正文模板 ${name}。`
          : `已保存正文模板 ${name}，可以点击“插入 Word（联动）”。`,
      };
    },
    [sentenceTemplates, variables, resultsById]
  );

  const handleDeleteSentenceTemplate = useCallback(
    (id: string): { ok: boolean; message: string } => {
      const tpl = sentenceTemplates.find((t) => t.id === id);
      if (!tpl) return { ok: false, message: '正文模板不存在，可能已被删除。' };
      setSentenceTemplates((prev) => prev.filter((t) => t.id !== id));
      setPreviewDocLinks((prev) =>
        prev.filter((l) => !(l.kind === 'sentence' && l.refId === id))
      );
      lastSyncedRef.current.delete(sentenceLinkTag(id));
      if (inWord) {
        void unbindLinkedBlockInWord(sentenceLinkTag(id));
      }
      return { ok: true, message: `已删除正文模板 ${tpl.name}。` };
    },
    [sentenceTemplates, inWord]
  );

  const handleInsertSentenceTemplate = useCallback(
    async (id: string) => {
      const tpl = sentenceTemplates.find((t) => t.id === id);
      const res = sentenceResults.get(id);
      if (!tpl || !res) {
        notify('err', '正文模板不存在。');
        return;
      }
      if (!res.ok) {
        notify('err', `当前正文模板无法生成：${res.error ?? '请先修正变量或模板'}。`);
        return;
      }
      const text = renderSentenceText(res);
      const out = await insertLinkedBlockToWord({
        tag: sentenceLinkTag(tpl.id),
        title: tpl.name,
        text,
        html: buildBlockHtml(text),
        label: '正文模板',
      });
      if (!out.ok) {
        notify('err', out.message);
        return;
      }
      if (out.preview) {
        setPreviewDocLinks((prev) => [
          {
            id: makePreviewLinkId(),
            kind: 'sentence',
            refId: tpl.id,
            createdAt: Date.now(),
          },
          ...prev,
        ]);
      }
      notify('ok', out.message);
    },
    [sentenceTemplates, sentenceResults, notify]
  );

  const handleRefreshDocLinks = useCallback(
    async (filter?: { kind: DocLinkKind; id: string }): Promise<{ ok: boolean; message: string }> => {
      const blocks = buildSyncBlocks();
      const targets = filter
        ? blocks.filter((b) => b.kind === filter.kind && b.refId === filter.id)
        : blocks;
      if (targets.length === 0) {
        return { ok: false, message: '没有可刷新的联动内容。' };
      }
      const out = await syncLinkedBlocksInWord(
        targets.map((block) => ({ tag: block.tag, html: block.html, ooxml: block.ooxml }))
      );
      if (out.ok && out.updatedCount === 0) {
        return {
          ok: true,
          message: 'Word 里还没有选中的联动引用，请先在对应标签页点击“插入 Word（联动）”。',
        };
      }
      return { ok: out.ok, message: out.message };
    },
    [buildSyncBlocks]
  );

  const handleUnbindDocLinks = useCallback(
    async (kind: DocLinkKind, id: string): Promise<{ ok: boolean; message: string }> => {
      const out = await unbindLinkedBlockInWord(docTag(kind, id));
      return { ok: out.ok, message: out.message };
    },
    []
  );

  const handleCancelPreviewDocLink = useCallback((linkId: string) => {
    setPreviewDocLinks((prev) => prev.filter((l) => l.id !== linkId));
  }, []);

  const handleLoadLibrarySeeds = useCallback((): { ok: boolean; message: string } => {
    const now = Date.now();
    const existingConstNames = new Set(constants.map((c) => c.name.toLowerCase()));
    const newConstants: ConstantDef[] = STARTER_CONSTANTS.filter(
      (seed) => !existingConstNames.has(seed.name.toLowerCase())
    ).map((seed) => ({ id: makeConstantId(), ...seed, createdAt: now, updatedAt: now }));

    const existingTplNames = new Set(formulaTemplates.map((t) => t.name.toLowerCase()));
    const newTemplates: FormulaTemplateDef[] = STARTER_FORMULA_TEMPLATES.filter(
      (seed) => !existingTplNames.has(seed.name.toLowerCase())
    ).map((seed) => ({ id: makeFormulaTemplateId(), ...seed, createdAt: now, updatedAt: now }));

    if (newConstants.length === 0 && newTemplates.length === 0) {
      return { ok: false, message: '内置工程常数和公式模板已经存在，无需重复载入。' };
    }
    if (newConstants.length > 0) setConstants((prev) => [...prev, ...newConstants]);
    if (newTemplates.length > 0) setFormulaTemplates((prev) => [...prev, ...newTemplates]);
    return {
      ok: true,
      message: `已载入 ${newConstants.length} 个工程常数、${newTemplates.length} 个公式模板。`,
    };
  }, [constants, formulaTemplates]);

  const handleSaveConstant = useCallback(
    (input: {
      id?: string;
      name: string;
      value: number;
      unit: string;
      description: string;
    }): { ok: boolean; message: string } => {
      const name = input.name.trim();
      const nameError = validateConstantName(name, constants, input.id);
      if (nameError) return { ok: false, message: nameError };
      if (!Number.isFinite(input.value)) {
        return { ok: false, message: '请填写有效的数值（例如 14.3）。' };
      }
      const now = Date.now();
      const existing = input.id ? constants.find((c) => c.id === input.id) : undefined;
      const def: ConstantDef = {
        id: existing?.id ?? makeConstantId(),
        name,
        value: input.value,
        unit: input.unit.trim(),
        description: input.description.trim(),
        createdAt: existing?.createdAt ?? now,
        updatedAt: now,
      };
      setConstants(
        existing
          ? constants.map((c) => (c.id === def.id ? def : c))
          : [...constants, def]
      );
      return {
        ok: true,
        message: existing ? `已更新工程常数 ${name}。` : `已保存工程常数 ${name}。`,
      };
    },
    [constants]
  );

  const handleDeleteConstant = useCallback(
    (id: string): { ok: boolean; message: string } => {
      const target = constants.find((c) => c.id === id);
      if (!target) return { ok: false, message: '工程常数不存在，可能已被删除。' };
      setConstants((prev) => prev.filter((c) => c.id !== id));
      return { ok: true, message: `已删除工程常数 ${target.name}。` };
    },
    [constants]
  );

  const handleAddConstantToVariables = useCallback(
    (id: string): { ok: boolean; message: string } => {
      const target = constants.find((item) => item.id === id);
      if (!target) return { ok: false, message: '工程常数不存在。' };
      const res = handleSaveVariable({
        name: target.name,
        description: target.description,
        unit: target.unit,
        latex: formatStaticValue(target.value),
        decimals: null,
      });
      if (!res.ok) return res;
      return {
        ok: true,
        message: `已把工程常数 ${target.name} 加入变量库（数值 ${target.value}${target.unit.trim() ? ` ${target.unit.trim()}` : ''}）。`,
      };
    },
    [constants, handleSaveVariable]
  );

  const handleSaveFormulaTemplate = useCallback(
    (input: {
      id?: string;
      name: string;
      latex: string;
      unit: string;
      description: string;
      defaultName: string;
    }): { ok: boolean; message: string } => {
      const name = input.name.trim();
      if (!name) return { ok: false, message: '请填写模板名称。' };
      const duplicate = formulaTemplates.find(
        (t) => t.id !== input.id && t.name.toLowerCase() === name.toLowerCase()
      );
      if (duplicate) return { ok: false, message: `模板名称“${name}”已存在，请换一个。` };

      const latex = stripLeadingLabel(input.latex);
      if (!latex) return { ok: false, message: '请填写模板公式。' };

      const defaultName = input.defaultName.trim();
      if (defaultName) {
        const defaultError = validateVariableName(defaultName, [], undefined);
        if (defaultError) return { ok: false, message: `默认变量名有误：${defaultError}` };
      }

      const now = Date.now();
      const existing = input.id
        ? formulaTemplates.find((t) => t.id === input.id)
        : undefined;
      const def: FormulaTemplateDef = {
        id: existing?.id ?? makeFormulaTemplateId(),
        name,
        latex,
        unit: input.unit.trim(),
        description: input.description.trim(),
        defaultName,
        createdAt: existing?.createdAt ?? now,
        updatedAt: now,
      };
      setFormulaTemplates(
        existing
          ? formulaTemplates.map((t) => (t.id === def.id ? def : t))
          : [...formulaTemplates, def]
      );
      return {
        ok: true,
        message: existing ? `已更新公式模板 ${name}。` : `已保存公式模板 ${name}。`,
      };
    },
    [formulaTemplates]
  );

  const handleDeleteFormulaTemplate = useCallback(
    (id: string): { ok: boolean; message: string } => {
      const target = formulaTemplates.find((t) => t.id === id);
      if (!target) return { ok: false, message: '公式模板不存在，可能已被删除。' };
      setFormulaTemplates((prev) => prev.filter((t) => t.id !== id));
      return { ok: true, message: `已删除公式模板 ${target.name}。` };
    },
    [formulaTemplates]
  );

  const handleApplyFormulaTemplate = useCallback(
    (id: string): { ok: boolean; message: string } => {
      const tpl = formulaTemplates.find((t) => t.id === id);
      if (!tpl) return { ok: false, message: '公式模板不存在。' };

      let targetName = tpl.defaultName.trim();
      if (targetName) {
        const nameError = validateVariableName(targetName, [], undefined);
        if (nameError) return { ok: false, message: `模板的默认变量名有误：${nameError}` };
        if (variables.some((v) => v.name.toLowerCase() === targetName.toLowerCase())) {
          return {
            ok: false,
            message: `变量 ${targetName} 已存在，请在模板里修改“默认变量名”或先删除已有变量。`,
          };
        }
      } else {
        let idx = 1;
        while (variables.some((v) => v.name.toLowerCase() === `t${idx}`)) idx++;
        targetName = `T${idx}`;
      }

      const res = handleSaveVariable({
        name: targetName,
        description: tpl.description,
        unit: tpl.unit,
        latex: tpl.latex,
        decimals: null,
      });
      if (!res.ok) return { ok: false, message: `按模板新建变量失败：${res.message}` };
      return { ok: true, message: `已按模板“${tpl.name}”新建变量 ${targetName}。` };
    },
    [formulaTemplates, variables, handleSaveVariable]
  );

  const handleExportBackup = useCallback((): { ok: boolean; message: string } => {
    try {
      const text = buildBackupFile(backupData);
      const blob = new Blob([text], { type: 'application/json;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      const datePart = new Date().toISOString().slice(0, 10);
      link.href = url;
      link.download = `工程计算书公式助手备份-${datePart}.json`;
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 2000);
      return { ok: true, message: '已导出全部数据备份（JSON 文件）。' };
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      return { ok: false, message: `导出失败：${msg}` };
    }
  }, [backupData]);

  const handleImportBackup = useCallback((text: string): { ok: boolean; message: string } => {
    const parsed = parseBackupFile(text);
    if (!parsed.ok) return parsed;
    if (
      typeof window !== 'undefined' &&
      typeof window.confirm === 'function' &&
      !window.confirm(
        '导入会覆盖当前所有变量、结论、正文模板、工程常数、公式模板和设置，是否继续？'
      )
    ) {
      return { ok: false, message: '已取消导入。' };
    }
    setVariables(parsed.data.variables);
    setConclusions(parsed.data.conclusions);
    setSentenceTemplates(parsed.data.sentenceTemplates);
    setConstants(parsed.data.constants);
    setFormulaTemplates(parsed.data.formulaTemplates);
    setSettings(parsed.data.settings);
    setPreviewDocLinks([]);
    lastSyncedRef.current.clear();
    return { ok: true, message: '已导入备份数据。' };
  }, []);

  const handleSaveToWordDoc = useCallback(async (): Promise<{ ok: boolean; message: string }> => {
    return saveDocumentSnapshot(backupData);
  }, [backupData]);

  const refBadgeCount = refEdgeCount + (inWord ? 0 : previewDocLinks.length);
  const conclusionBadgeCount = conclusions.length + sentenceTemplates.length;

  return (
    <div className="app-shell">
      <header className="app-header">
        <div className="title-row">
          <Calculator size={18} />
          <h1>工程计算书公式助手</h1>
        </div>
        <span className={`env-badge ${inWord ? 'env-word' : 'env-browser'}`}>
          {inWord ? 'Word 插件模式' : '浏览器预览'}
        </span>
      </header>

      <nav className="tabs tabs-5">
        <button
          type="button"
          className={`tab-btn ${activeTab === 'calc' ? 'active' : ''}`}
          onClick={() => setActiveTab('calc')}
        >
          公式计算
        </button>
        <button
          type="button"
          className={`tab-btn ${activeTab === 'vars' ? 'active' : ''}`}
          onClick={() => setActiveTab('vars')}
        >
          变量库
          <span className="tab-badge">{variables.length}</span>
        </button>
        <button
          type="button"
          className={`tab-btn ${activeTab === 'conclusions' ? 'active' : ''}`}
          onClick={() => setActiveTab('conclusions')}
        >
          结论正文
          <span className="tab-badge">{conclusionBadgeCount}</span>
        </button>
        <button
          type="button"
          className={`tab-btn ${activeTab === 'refs' ? 'active' : ''}`}
          onClick={() => setActiveTab('refs')}
        >
          引用管理
          <span className="tab-badge">{refBadgeCount}</span>
        </button>
        <button
          type="button"
          className={`tab-btn ${activeTab === 'library' ? 'active' : ''}`}
          onClick={() => setActiveTab('library')}
        >
          设置
        </button>
      </nav>

      {banner && <div className={`banner ${banner.kind}`}>{banner.text}</div>}

      {activeTab === 'calc' && (
        <QuickCalc
          settings={settings}
          onSettingsChange={setSettings}
          variables={variables}
          resultsById={resultsById}
          onSaveVariable={handleSaveVariable}
          onAssignVariables={handleAssignVariables}
          onNotify={notify}
        />
      )}

      {activeTab === 'vars' && (
        <VariableLibrary
          variables={variables}
          resultsById={resultsById}
          settings={settings}
          onSettingsChange={setSettings}
          onSaveVariable={handleSaveVariable}
          onDeleteVariable={handleDeleteVariable}
          onInsertLinked={handleInsertLinked}
          onLoadDemo={handleLoadDemo}
          onNotify={notify}
        />
      )}

      {activeTab === 'conclusions' && (
        <ConclusionsPanel
          variables={variables}
          resultsById={resultsById}
          settings={settings}
          conclusions={conclusions}
          conclusionResults={conclusionResults}
          sentenceTemplates={sentenceTemplates}
          sentenceResults={sentenceResults}
          onSaveConclusion={handleSaveConclusion}
          onDeleteConclusion={handleDeleteConclusion}
          onInsertConclusion={handleInsertConclusion}
          onSaveSentenceTemplate={handleSaveSentenceTemplate}
          onDeleteSentenceTemplate={handleDeleteSentenceTemplate}
          onInsertSentenceTemplate={handleInsertSentenceTemplate}
          onNotify={notify}
        />
      )}

      {activeTab === 'refs' && (
        <ReferenceManager
          variables={variables}
          resultsById={resultsById}
          settings={settings}
          inWord={inWord}
          conclusions={conclusions}
          conclusionResults={conclusionResults}
          sentenceTemplates={sentenceTemplates}
          sentenceResults={sentenceResults}
          previewDocLinks={previewDocLinks}
          onCancelPreviewDocLink={handleCancelPreviewDocLink}
          onCancelReference={handleCancelReference}
          onRefreshDocLinks={handleRefreshDocLinks}
          onUnbindDocLinks={handleUnbindDocLinks}
          onNotify={notify}
        />
      )}

      {activeTab === 'library' && (
        <LibraryPanel
          settings={settings}
          onSettingsChange={setSettings}
          variables={variables}
          constants={constants}
          formulaTemplates={formulaTemplates}
          inWord={inWord}
          onSaveConstant={handleSaveConstant}
          onDeleteConstant={handleDeleteConstant}
          onAddConstantToVariables={handleAddConstantToVariables}
          onSaveFormulaTemplate={handleSaveFormulaTemplate}
          onDeleteFormulaTemplate={handleDeleteFormulaTemplate}
          onApplyFormulaTemplate={handleApplyFormulaTemplate}
          onLoadLibrarySeeds={handleLoadLibrarySeeds}
          onExportBackup={handleExportBackup}
          onImportBackup={handleImportBackup}
          onSaveToWord={handleSaveToWordDoc}
          onNotify={notify}
        />
      )}

      <footer className="app-footer">
        数据会自动随 Word 文档保存；浏览器预览时保存在本机，可随时导出备份。
      </footer>
    </div>
  );
}
