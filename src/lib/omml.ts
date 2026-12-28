import { convertLatexToMathMl } from 'mathlive/ssr';
import { mml2omml } from 'mathml2omml';

export type OmmlBuildResult = { ok: true; ooxml: string } | { ok: false; message: string };

function escapeXmlText(text: string): string {
  return text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

function escapeXmlAttr(text: string): string {
  return escapeXmlText(text).replace(/"/g, '&quot;').replace(/'/g, '&apos;');
}

function escapeXmlTextPreservingEntities(text: string): string {
  return text
    .replace(/&(?!(?:amp|lt|gt|quot|apos|#\d+|#x[0-9a-fA-F]+);)/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

function sanitizeOmmlTextNodes(omml: string): string {
  // mathml2omml 会把 \text{}（如单位 kN·m）转成 m:nor 普通文本，Word 里字体/间距不一致且会出现拼写红线。
  // 统一改为数学字号内的直立样式 m:sty p。
  const normalized = omml.replace(/<m:nor\s*\/>/g, '<m:sty m:val="p"/>');
  return normalized.replace(
    /(<m:t\b[^>]*>)([\s\S]*?)(<\/m:t>)/g,
    (_match, open: string, text: string, close: string) =>
      `${open}${escapeXmlTextPreservingEntities(text)}${close}`
  );
}

export function latexToOmml(
  latex: string
): { ok: true; omml: string } | { ok: false; message: string } {
  try {
    const inner = convertLatexToMathMl(latex);
    if (!inner || !inner.trim()) {
      return { ok: false, message: '公式为空，无法转换为 Word 公式。' };
    }
    const mathml = `<math xmlns="http://www.w3.org/1998/Math/MathML"><semantics>${inner}</semantics></math>`;
    const omml = mml2omml(mathml);
    if (!omml || !omml.includes('oMath')) {
      return { ok: false, message: '公式转换结果为空。' };
    }
    return { ok: true, omml: sanitizeOmmlTextNodes(omml) };
  } catch (err) {
    return { ok: false, message: err instanceof Error ? err.message : String(err) };
  }
}

function buildFlatOoxmlBody(bodyInnerXml: string): string {
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<pkg:package xmlns:pkg="http://schemas.microsoft.com/office/2006/xmlPackage">
  <pkg:part pkg:name="/_rels/.rels" pkg:contentType="application/vnd.openxmlformats-package.relationships+xml">
    <pkg:xmlData>
      <Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
        <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/>
      </Relationships>
    </pkg:xmlData>
  </pkg:part>
  <pkg:part pkg:name="/word/document.xml" pkg:contentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml">
    <pkg:xmlData>
      <w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:m="http://schemas.openxmlformats.org/officeDocument/2006/math">
        <w:body>${bodyInnerXml}</w:body>
      </w:document>
    </pkg:xmlData>
  </pkg:part>
</pkg:package>`;
}

export function buildFlatOoxmlParagraph(innerXml: string): string {
  return buildFlatOoxmlBody(`<w:p>${innerXml}</w:p>`);
}

export function buildSdtParagraphOoxml(
  tag: string,
  title: string,
  paragraphInnerXml: string
): string {
  return buildFlatOoxmlBody(
    `<w:p><w:sdt><w:sdtPr><w:alias w:val="${escapeXmlAttr(title)}"/><w:tag w:val="${escapeXmlAttr(tag)}"/></w:sdtPr><w:sdtContent>${paragraphInnerXml}</w:sdtContent></w:sdt></w:p>`
  );
}

export function extractParagraphInner(flatOoxml: string): string | null {
  const match = flatOoxml.match(/<w:p>([\s\S]*?)<\/w:p>/);
  return match ? match[1] : null;
}

export function buildEquationParagraphOoxml(latex: string, suffixText: string): OmmlBuildResult {
  const converted = latexToOmml(latex);
  if (!converted.ok) return converted;

  let omml = converted.omml;
  if (suffixText) {
    // 结果、单位、结论放在同一个公式框内，使用数学字体直立样式（m:sty p），
    // 避免 m:nor 普通文本导致的字体/间距不统一与拼写红线
    const suffixRun = `<m:r><m:rPr><m:sty m:val="p"/></m:rPr><m:t xml:space="preserve">${escapeXmlTextPreservingEntities(
      suffixText
    )}</m:t></m:r>`;
    if (/<\/m:oMath>\s*$/.test(omml)) {
      omml = omml.replace(/<\/m:oMath>\s*$/, `${suffixRun}</m:oMath>`);
    } else {
      omml += suffixRun;
    }
  }

  return {
    ok: true,
    ooxml: buildFlatOoxmlParagraph(omml),
  };
}
