import { evaluateBooleanExpression, type CalcOptions } from './calculator';
import { parseLatexFormula } from './latexToMathjs';
import {
  buildVariableScope,
  replaceReferenceInLatex,
  type VarRef,
  type VariableDef,
  type VariableResult,
} from './variables';

export interface ConclusionRule {
  id: string;
  name: string;
  conditionLatex: string;
  trueText: string;
  falseText: string;
  createdAt: number;
  updatedAt: number;
}

export interface ConclusionResult {
  rule: ConclusionRule;
  ok: boolean;
  passed?: boolean;
  text?: string;
  error?: string;
  refs: VarRef[];
}

export interface SentenceTemplate {
  id: string;
  name: string;
  template: string;
  createdAt: number;
  updatedAt: number;
}

export interface SentenceResult {
  template: SentenceTemplate;
  ok: boolean;
  text?: string;
  error?: string;
  refs: VarRef[];
}

export function makeConclusionId(): string {
  return `c${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`;
}

export function makeTemplateId(): string {
  return `t${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`;
}

const PLACEHOLDER_SOURCE = /(?:\{([A-Za-z_][A-Za-z0-9_]*)\}|【([A-Za-z_][A-Za-z0-9_]*)】)/g;

export function findPlaceholders(text: string): string[] {
  const names: string[] = [];
  const re = new RegExp(PLACEHOLDER_SOURCE.source, 'g');
  let match: RegExpExecArray | null;
  while ((match = re.exec(text)) !== null) {
    const name = match[1] ?? match[2];
    if (name && !names.includes(name)) names.push(name);
  }
  return names;
}

export interface PlaceholderResolution {
  ok: boolean;
  text: string;
  refs: VarRef[];
  message?: string;
}

export function resolvePlaceholders(
  template: string,
  defs: VariableDef[],
  results: Map<string, VariableResult>
): PlaceholderResolution {
  const refs: VarRef[] = [];
  let error: string | undefined;
  const re = new RegExp(PLACEHOLDER_SOURCE.source, 'g');

  const text = template.replace(re, (whole, n1: string | undefined, n2: string | undefined) => {
    if (error) return whole;
    const name = n1 ?? n2 ?? '';
    const def = defs.find((v) => v.name === name);
    if (!def) {
      error = `文字里的 ${whole} 找不到对应变量“${name}”，请先在“变量库”中创建它，或改成正确的变量名。`;
      return whole;
    }
    const res = results.get(def.id);
    if (!res || !res.ok || res.formattedValue === undefined) {
      error = `文字里引用的变量 ${name} 当前无法计算（${res?.error ?? '未定义'}），请先修正它。`;
      return whole;
    }
    if (!refs.some((r) => r.variableId === def.id && r.symbol === name)) {
      refs.push({ variableId: def.id, symbol: name });
    }
    return res.formattedValue;
  });

  if (error) {
    return { ok: false, text: template, refs, message: error };
  }
  return { ok: true, text, refs };
}

export function conditionLatexToMathExpr(rawCondition: string): {
  expr: string;
  displayLatex: string;
} {
  const raw = rawCondition.trim();
  if (!raw) return { expr: '', displayLatex: '' };

  const normalized = raw
    .replace(/\\leqslant(?![a-zA-Z])|\\leq(?![a-zA-Z])|\\le(?![a-zA-Z])|≤/g, '<=')
    .replace(/\\geqslant(?![a-zA-Z])|\\geq(?![a-zA-Z])|\\ge(?![a-zA-Z])|≥/g, '>=')
    .replace(/\\neq(?![a-zA-Z])|\\ne(?![a-zA-Z])|≠/g, '!=')
    .replace(/\\lt(?![a-zA-Z])/g, '<')
    .replace(/\\gt(?![a-zA-Z])/g, '>');

  const parsed = parseLatexFormula(normalized);
  const expr = parsed.mathExpr.replace(/(?<![<>=!])=(?!=)/g, '==');
  return { expr, displayLatex: parsed.displayLatex };
}

function mergeRefs(a: VarRef[], b: VarRef[]): VarRef[] {
  const merged = [...a];
  for (const ref of b) {
    if (!merged.some((r) => r.variableId === ref.variableId && r.symbol === ref.symbol)) {
      merged.push(ref);
    }
  }
  return merged;
}

export function evaluateConclusionRule(
  rule: ConclusionRule,
  defs: VariableDef[],
  results: Map<string, VariableResult>,
  options: CalcOptions
): ConclusionResult {
  const { expr } = conditionLatexToMathExpr(rule.conditionLatex);
  if (!expr) {
    return { rule, ok: false, error: '还没有填写判断条件（例如 P < A1）。', refs: [] };
  }

  const scopeInfo = buildVariableScope(expr, defs, results);
  if (!scopeInfo.ok) {
    return {
      rule,
      ok: false,
      error: scopeInfo.message ?? '判断条件无法计算。',
      refs: scopeInfo.refs,
    };
  }

  const cond = evaluateBooleanExpression(scopeInfo.mathExpr, options, scopeInfo.scope);
  if (!cond.ok) {
    return { rule, ok: false, error: cond.message, refs: scopeInfo.refs };
  }

  const chosenTemplate = cond.value ? rule.trueText : rule.falseText;
  const resolved = resolvePlaceholders(chosenTemplate, defs, results);
  const refs = mergeRefs(scopeInfo.refs, resolved.refs);

  if (!resolved.ok) {
    return {
      rule,
      ok: false,
      passed: cond.value,
      error: resolved.message,
      refs,
    };
  }

  return {
    rule,
    ok: true,
    passed: cond.value,
    text: resolved.text,
    refs,
  };
}

export function evaluateConclusions(
  rules: ConclusionRule[],
  defs: VariableDef[],
  results: Map<string, VariableResult>,
  options: CalcOptions
): Map<string, ConclusionResult> {
  const map = new Map<string, ConclusionResult>();
  for (const rule of rules) {
    map.set(rule.id, evaluateConclusionRule(rule, defs, results, options));
  }
  return map;
}

export function validateConclusionRule(
  rule: ConclusionRule,
  defs: VariableDef[],
  results: Map<string, VariableResult>,
  options: CalcOptions
): string | null {
  const { expr } = conditionLatexToMathExpr(rule.conditionLatex);
  if (!expr) return '请填写判断条件（例如 P < A1）。';

  const scopeInfo = buildVariableScope(expr, defs, results);
  if (!scopeInfo.ok) return scopeInfo.message ?? '判断条件无法计算。';

  const cond = evaluateBooleanExpression(scopeInfo.mathExpr, options, scopeInfo.scope);
  if (!cond.ok) return cond.message;

  if (!rule.trueText.trim()) return '请填写“满足时显示文字”。';
  if (!rule.falseText.trim()) return '请填写“不满足时显示文字”。';

  const trueCheck = resolvePlaceholders(rule.trueText, defs, results);
  if (!trueCheck.ok) return `“满足时显示文字”有误：${trueCheck.message}`;

  const falseCheck = resolvePlaceholders(rule.falseText, defs, results);
  if (!falseCheck.ok) return `“不满足时显示文字”有误：${falseCheck.message}`;

  return null;
}

export function evaluateSentenceTemplate(
  template: SentenceTemplate,
  defs: VariableDef[],
  results: Map<string, VariableResult>
): SentenceResult {
  if (!template.template.trim()) {
    return { template, ok: false, error: '还没有填写句子内容。', refs: [] };
  }
  const resolved = resolvePlaceholders(template.template, defs, results);
  if (!resolved.ok) {
    return { template, ok: false, error: resolved.message, refs: resolved.refs };
  }
  return { template, ok: true, text: resolved.text, refs: resolved.refs };
}

export function evaluateSentenceTemplates(
  templates: SentenceTemplate[],
  defs: VariableDef[],
  results: Map<string, VariableResult>
): Map<string, SentenceResult> {
  const map = new Map<string, SentenceResult>();
  for (const template of templates) {
    map.set(template.id, evaluateSentenceTemplate(template, defs, results));
  }
  return map;
}

export function validateSentenceTemplate(
  template: SentenceTemplate,
  defs: VariableDef[],
  results: Map<string, VariableResult>
): string | null {
  if (!template.template.trim()) return '请填写句子内容。';
  const resolved = resolvePlaceholders(template.template, defs, results);
  if (!resolved.ok) return resolved.message ?? '句子内容有误。';
  return null;
}

export function renderConclusionText(result: ConclusionResult): string {
  if (result.ok) return result.text ?? '';
  return `【${result.rule.name}：${result.error ?? '无法计算'}】`;
}

export function renderSentenceText(result: SentenceResult): string {
  if (result.ok) return result.text ?? '';
  return `【${result.template.name}：${result.error ?? '无法计算'}】`;
}

export function replacePlaceholderName(
  text: string,
  oldName: string,
  newName: string
): { text: string; count: number } {
  let out = text;
  let count = 0;
  const replacements: [string, string][] = [
    [`{${oldName}}`, `{${newName}}`],
    [`【${oldName}】`, `【${newName}】`],
  ];
  for (const [from, to] of replacements) {
    const parts = out.split(from);
    count += parts.length - 1;
    out = parts.join(to);
  }
  return { text: out, count };
}

export function renameReferencesInConclusions(
  rules: ConclusionRule[],
  oldName: string,
  newName: string
): { rules: ConclusionRule[]; count: number } {
  let count = 0;
  const updated = rules.map((rule) => {
    const cond = replaceReferenceInLatex(rule.conditionLatex, oldName, newName);
    const t = replacePlaceholderName(rule.trueText, oldName, newName);
    const f = replacePlaceholderName(rule.falseText, oldName, newName);
    count += cond.count + t.count + f.count;
    if (cond.count + t.count + f.count === 0) return rule;
    return {
      ...rule,
      conditionLatex: cond.latex,
      trueText: t.text,
      falseText: f.text,
      updatedAt: Date.now(),
    };
  });
  return { rules: updated, count };
}

export function renameReferencesInSentenceTemplates(
  templates: SentenceTemplate[],
  oldName: string,
  newName: string
): { templates: SentenceTemplate[]; count: number } {
  let count = 0;
  const updated = templates.map((tpl) => {
    const replaced = replacePlaceholderName(tpl.template, oldName, newName);
    count += replaced.count;
    if (replaced.count === 0) return tpl;
    return { ...tpl, template: replaced.text, updatedAt: Date.now() };
  });
  return { templates: updated, count };
}

export function conclusionUsesVariableName(rule: ConclusionRule, name: string): boolean {
  return (
    replaceReferenceInLatex(rule.conditionLatex, name, name).count > 0 ||
    findPlaceholders(rule.trueText).includes(name) ||
    findPlaceholders(rule.falseText).includes(name)
  );
}

export function sentenceTemplateUsesVariableName(template: SentenceTemplate, name: string): boolean {
  return findPlaceholders(template.template).includes(name);
}
