import {
  math,
  evaluateMathExpression,
  formatNumber,
  friendlyMathError,
  type CalcOptions,
  type CalcResult,
} from './calculator';
import { parseLatexFormula } from './latexToMathjs';
import {
  isGreekName,
  normalizeVariableNameInput,
  variableDisplayParts,
  variableDisplayText,
} from './greek';
import {
  splitTopLevelEquals,
  splitTrailingUnit,
  parseVariableLabel,
  comparisonSymbol,
  type ComparisonOp,
} from './formulaScan';
import { convertUnitValue, normalizeUnitDisplay, unitsCompatible } from './units';

export interface StoredComparison {
  op: ComparisonOp;
  rightLatex: string;
  rightUnit?: string;
}

export interface VariableDef {
  id: string;
  name: string;
  description: string;
  unit: string;
  latex: string;
  decimals?: number | null;
  showChain?: boolean;
  labelLatex?: string;
  comparison?: StoredComparison | null;
  note?: string;
  createdAt: number;
  updatedAt: number;
}

export interface VarRef {
  variableId: string;
  symbol: string;
}

export interface VariableComparisonResult {
  op: ComparisonOp;
  opSymbol: string;
  satisfied: boolean;
  leftValue: number;
  rightValue: number;
  rightUnit?: string;
}

export interface VariableResult {
  variable: VariableDef;
  ok: boolean;
  pending?: boolean;
  value?: number;
  formattedValue?: string;
  unit?: string;
  mathExpr?: string;
  error?: string;
  refs: VarRef[];
  dependentIds: string[];
  unknownSymbols: string[];
  missingSymbols?: string[];
  comparison?: VariableComparisonResult;
  conclusion?: string;
  note?: string;
  warnings: string[];
}

export interface DependencyEdge {
  from: VariableDef;
  to: VariableDef;
  symbol: string;
}

export interface EvaluateVariablesResult {
  results: Map<string, VariableResult>;
  edges: DependencyEdge[];
  orderedIds: string[];
  cycleNames: string[];
  cycleIds: Set<string>;
}

export const VARIABLE_NAME_PATTERN = /^[A-Za-z_][A-Za-z0-9_]*$/;

// 只保留真正会破坏表达式语法的关键字/运算符，不再禁用 mathjs 的工程常用名（如 E、i、phi 等）
const RESERVED_NAMES = new Set<string>([
  'true',
  'false',
  'null',
  'undefined',
  'Infinity',
  'NaN',
  'and',
  'or',
  'xor',
  'not',
  'mod',
  'in',
  'to',
  'if',
  'else',
  'for',
  'while',
  'function',
  'return',
  'end',
  'block',
  'with',
]);

const FUNCTION_NAMES = new Set<string>([
  'sin',
  'cos',
  'tan',
  'asin',
  'acos',
  'atan',
  'sinh',
  'cosh',
  'tanh',
  'asinh',
  'acosh',
  'atanh',
  'sec',
  'csc',
  'cot',
  'asec',
  'acsc',
  'acot',
  'sqrt',
  'nthRoot',
  'abs',
  'log',
  'log10',
  'log2',
  'exp',
  'pow',
  'min',
  'max',
  'round',
  'floor',
  'ceil',
  'sign',
  'mod',
  'sum',
  'mean',
  'median',
  'prod',
  'factorial',
  'combinations',
  'permutations',
  'gcd',
  'lcm',
  'hypot',
  'cbrt',
  'deg',
  'rad',
  're',
  'im',
  'arg',
  'conj',
  'number',
  'format',
  'matrix',
  'det',
  'inv',
  'transpose',
  'trace',
  'cross',
  'dot',
  'range',
  'size',
  'resize',
  'reshape',
  'squeeze',
  'flatten',
  'zeros',
  'ones',
  'identity',
  'diag',
  'concat',
  'kron',
]);

// 仅当没有同名变量时，才作为 mathjs 内置常数使用
const CONSTANT_FALLBACKS = new Set<string>(['pi']);

export function makeVariableId(): string {
  return `v${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`;
}

export function displaySymbol(symbol: string): string {
  if (symbol === 'SUM_SERIES_') return '∑';
  return variableDisplayText(symbol);
}

export function validateVariableName(
  rawName: string,
  existing: VariableDef[],
  selfId?: string
): string | null {
  const name = normalizeVariableNameInput(rawName);
  if (!name) {
    return '请填写变量名（例如 A1、x_1、σ 或 M_max）。';
  }
  if (!VARIABLE_NAME_PATTERN.test(name)) {
    return '变量名只能使用英文字母、希腊字母、数字和下划线，并且不能以数字开头（例如 A1、x_1、M_max、σ）。中文请填写在“说明”里。';
  }
  if (RESERVED_NAMES.has(name)) {
    return `“${name}”是计算系统保留的名称（关键字或运算符），请换一个变量名。`;
  }
  const duplicate = existing.find((v) => v.id !== selfId && v.name === name);
  if (duplicate) {
    return `变量名“${name}”已存在（不能与 ${duplicate.name} 重名），请换一个。`;
  }
  return null;
}

export interface ParsedVariableDefinition {
  name: string;
  latex: string;
}

export function parseVariableDefinition(rawLatex: string): ParsedVariableDefinition | null {
  const text = rawLatex.trim();
  if (!text) return null;
  const segments = splitTopLevelEquals(text);
  if (segments.length < 2) return null;
  const label = parseVariableLabel(segments[0]);
  if (!label) return null;
  const latex = segments.slice(1).join('=').trim();
  if (!latex) return null;
  return { name: label.name, latex };
}

export function stripLeadingLabel(rawLatex: string): string {
  const text = rawLatex.trim();
  const definition = parseVariableDefinition(text);
  if (definition) {
    return definition.latex.replace(/=\s*$/, '').trim();
  }
  let s = text.replace(/=\s*$/, '').trim();
  s = s.replace(/^[A-Za-z_][A-Za-z0-9_]*\s*=\s*/, '');
  return s.trim();
}

/** 将连续标识符拆成已知变量名（如 bh → b*h、lambda_pq_pa → lambda_p*q_pa） */
function segmentIdentifier(token: string, knownNames: Set<string>): string[] | null {
  const memo = new Map<number, string[] | null>();
  const solve = (pos: number): string[] | null => {
    if (pos === token.length) return [];
    if (memo.has(pos)) return memo.get(pos) ?? null;
    for (let end = token.length; end > pos; end--) {
      const part = token.slice(pos, end);
      if (!knownNames.has(part)) continue;
      const rest = solve(end);
      if (rest !== null) {
        const result = [part, ...rest];
        memo.set(pos, result);
        return result;
      }
    }
    memo.set(pos, null);
    return null;
  };
  const parts = solve(0);
  return parts && parts.length > 1 ? parts : null;
}

interface ExprToken {
  text: string;
  kind: 'num' | 'id' | 'func' | 'op' | 'punct';
}

/**
 * 归一化 mathjs 表达式：
 * - 把相邻的操作数用显式 * 连接（如 100 epsilon_k、b h、)( 等）
 * - 对已知变量的多字母连写做受控拆分（bh → b*h、EI → E*I）
 * - 多字母但无法拆分的符号保留，交给上层给出明确提示
 */
export function prepareMathExpression(rawExpr: string, knownNames: Set<string>): string {
  const tokens: ExprToken[] = [];
  let i = 0;
  const s = rawExpr;
  while (i < s.length) {
    const ch = s[i];
    if (/\s/.test(ch)) {
      i++;
      continue;
    }
    const rest = s.slice(i);
    const numMatch = rest.match(/^(?:\d+(?:\.\d+)?|\.\d+)(?:[eE][+-]?\d+)?/);
    if (numMatch) {
      tokens.push({ text: numMatch[0], kind: 'num' });
      i += numMatch[0].length;
      continue;
    }
    const idMatch = rest.match(/^[A-Za-z_][A-Za-z0-9_]*/);
    if (idMatch) {
      const token = idMatch[0];
      i += token.length;
      if (token === 'SUM_SERIES_' || CONSTANT_FALLBACKS.has(token)) {
        tokens.push({ text: token, kind: 'id' });
        continue;
      }
      if (knownNames.has(token)) {
        tokens.push({ text: token, kind: 'id' });
        continue;
      }
      if (FUNCTION_NAMES.has(token)) {
        tokens.push({ text: token, kind: 'func' });
        continue;
      }
      const parts = segmentIdentifier(token, knownNames);
      if (parts) {
        parts.forEach((part, idx) => {
          if (idx > 0) tokens.push({ text: '*', kind: 'op' });
          tokens.push({ text: part, kind: 'id' });
        });
        continue;
      }
      tokens.push({ text: token, kind: 'id' });
      continue;
    }
    const opMatch = rest.match(/^(?:<=|>=|==|!=|\*\*)/);
    if (opMatch) {
      tokens.push({ text: opMatch[0], kind: 'op' });
      i += opMatch[0].length;
      continue;
    }
    if ('+-*/^=<>!%,;'.includes(ch)) {
      tokens.push({ text: ch, kind: 'op' });
      i++;
      continue;
    }
    tokens.push({ text: ch, kind: 'punct' });
    i++;
  }

  const out: string[] = [];
  let prev: ExprToken | null = null;
  for (const token of tokens) {
    if (prev) {
      const prevIsOperand = prev.kind === 'num' || prev.kind === 'id' || prev.text === ')';
      const currentStartsOperand = token.kind === 'num' || token.kind === 'id' || token.text === '(';
      const isFunctionCall = prev.kind === 'func' && token.text === '(';
      if (prevIsOperand && currentStartsOperand && !isFunctionCall) {
        out.push('*');
      }
    }
    out.push(token.text);
    prev = token;
  }
  return out.join(' ');
}

interface ComparisonAnalysis {
  mathExpr: string;
  refs: VarRef[];
  unknownSymbols: string[];
  parseError?: string;
  unitDisplay?: string;
  unitCanonical?: string;
}

interface Analysis {
  mathExpr: string;
  displayLatex: string;
  refs: VarRef[];
  allRefs: VarRef[];
  unknownSymbols: string[];
  parseError?: string;
  comparison?: ComparisonAnalysis;
}

function resolveSymbolToVariable(symbol: string, defs: VariableDef[]): VariableDef | undefined {
  const exact = defs.find((v) => v.name === symbol);
  if (exact) return exact;

  const subscriptAlias = symbol.match(/^([A-Za-z_]+?)_(\d+)$/);
  if (subscriptAlias) {
    const candidateName = `${subscriptAlias[1]}${subscriptAlias[2]}`;
    return defs.find((v) => v.name === candidateName);
  }
  return undefined;
}

function analyzeMathExpr(
  rawMathExpr: string,
  defs: VariableDef[],
  extraNames: string[] = []
): Omit<Analysis, 'displayLatex' | 'allRefs' | 'comparison'> {
  if (!rawMathExpr.trim()) {
    return { mathExpr: rawMathExpr, refs: [], unknownSymbols: [], parseError: '还没有填写公式，请先输入公式。' };
  }

  if (/[\u4e00-\u9fff]/.test(rawMathExpr)) {
    return {
      mathExpr: rawMathExpr,
      refs: [],
      unknownSymbols: [],
      parseError: '公式里不能直接输入中文文字。中文请填写在“说明”里，变量名请使用英文字母、希腊字母、数字或下划线。',
    };
  }

  const knownNames = new Set<string>([...defs.map((d) => d.name), ...extraNames]);
  const mathExpr = prepareMathExpression(rawMathExpr, knownNames);

  const symbols: string[] = [];
  try {
    const node = math.parse(mathExpr) as unknown as {
      traverse: (
        cb: (
          n: { type: string; name?: string },
          path: string,
          parent: { type: string; fn?: unknown } | null
        ) => void
      ) => void;
    };
    node.traverse((n, _path, parent) => {
      if (n.type !== 'SymbolNode' || !n.name) return;
      if (parent && parent.type === 'FunctionNode' && parent.fn === n) return;
      if (!symbols.includes(n.name)) symbols.push(n.name);
    });
  } catch (err) {
    return {
      mathExpr,
      refs: [],
      unknownSymbols: [],
      parseError: friendlyMathError(err),
    };
  }

  const refs: VarRef[] = [];
  const unknownSymbols: string[] = [];
  for (const symbol of symbols) {
    const target = resolveSymbolToVariable(symbol, defs);
    if (target) {
      if (!refs.some((r) => r.variableId === target.id && r.symbol === symbol)) {
        refs.push({ variableId: target.id, symbol });
      }
      continue;
    }
    if (CONSTANT_FALLBACKS.has(symbol)) continue;
    if (extraNames.includes(symbol)) continue;
    unknownSymbols.push(symbol);
  }

  return { mathExpr, refs, unknownSymbols };
}

function analyzeComparison(def: VariableDef, defs: VariableDef[]): ComparisonAnalysis | undefined {
  if (!def.comparison) return undefined;
  const unitSplit = splitTrailingUnit(def.comparison.rightLatex);
  const parsed = parseLatexFormula(unitSplit.exprLatex);
  if (!parsed.mathExpr) {
    return {
      mathExpr: '',
      refs: [],
      unknownSymbols: [],
      parseError: '比较右值为空。',
      unitDisplay: unitSplit.unit ?? def.comparison.rightUnit,
      unitCanonical: unitSplit.unitCanonical,
    };
  }
  const analyzed = analyzeMathExpr(parsed.mathExpr, defs);
  return {
    mathExpr: analyzed.mathExpr,
    refs: analyzed.refs,
    unknownSymbols: analyzed.unknownSymbols,
    parseError: analyzed.parseError,
    unitDisplay: unitSplit.unit ?? def.comparison.rightUnit,
    unitCanonical: unitSplit.unitCanonical,
  };
}

function analyzeDef(def: VariableDef, defs: VariableDef[]): Analysis {
  const parsed = parseLatexFormula(def.latex);
  const analyzed = analyzeMathExpr(parsed.mathExpr, defs);
  const comparison = analyzeComparison(def, defs);
  const allRefs = [...analyzed.refs];
  if (comparison) {
    for (const ref of comparison.refs) {
      if (!allRefs.some((r) => r.variableId === ref.variableId && r.symbol === ref.symbol)) {
        allRefs.push(ref);
      }
    }
  }
  return { ...analyzed, displayLatex: parsed.displayLatex, allRefs, comparison };
}

function escapeRegExp(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

export function latexTokenVariants(name: string): string[] {
  const variants = new Set<string>([name]);
  const parts = variableDisplayParts(name);
  const baseLatex = isGreekName(parts.baseName) ? `\\${parts.baseName}` : parts.baseName;

  if (parts.sub) {
    variants.add(`${parts.baseName}_{${parts.sub}}`);
    variants.add(`${baseLatex}_{${parts.sub}}`);
    if (isGreekName(parts.baseName)) {
      variants.add(`${parts.baseSymbol}_${parts.sub}`);
      variants.add(`${baseLatex}_${parts.sub}`);
    }
  } else if (isGreekName(parts.baseName)) {
    variants.add(baseLatex);
    variants.add(parts.baseSymbol);
  }

  if (parts.bracket) {
    const coreLatex = parts.sub ? `${baseLatex}_{${parts.sub}}` : baseLatex;
    const coreSymbol = parts.sub ? `${parts.baseSymbol}_${parts.sub}` : parts.baseSymbol;
    variants.add(`[${coreLatex}]`);
    variants.add(`[${coreSymbol}]`);
    variants.add(`\\left[${coreLatex}\\right]`);
    variants.add(`\\left[${coreSymbol}\\right]`);
  }

  if (name.includes('_')) {
    const idx = name.indexOf('_');
    const base = name.slice(0, idx);
    const sub = name.slice(idx + 1);
    if (base && sub) variants.add(`${base}_{${sub}}`);
  }

  const trailingDigits = name.match(/^([A-Za-z]+)(\d+)$/);
  if (trailingDigits) {
    variants.add(`${trailingDigits[1]}_${trailingDigits[2]}`);
    variants.add(`${trailingDigits[1]}_{${trailingDigits[2]}}`);
  }

  return [...variants];
}

function needsMultiplyBefore(char: string): boolean {
  return /[0-9A-Za-z_)\}\]\u0370-\u03ff]/.test(char);
}

function needsMultiplyAfter(char: string): boolean {
  return /[0-9A-Za-z_(\[\\\u0370-\u03ff]/.test(char);
}

export function replaceReferenceInLatex(
  latex: string,
  variableName: string,
  replacement: string
): { latex: string; count: number } {
  let out = latex;
  let count = 0;

  for (const variant of latexTokenVariants(variableName)) {
    const pattern = new RegExp(`(?<![A-Za-z_\\\\])${escapeRegExp(variant)}(?![A-Za-z0-9_])`, 'g');
    out = out.replace(pattern, (match, offset: number, whole: string) => {
      count++;
      const prevChar = offset > 0 ? whole[offset - 1] : '';
      let nextIndex = offset + match.length;
      while (nextIndex < whole.length && whole[nextIndex] === ' ') nextIndex++;
      const nextChar = whole[nextIndex] ?? '';

      const prefix = prevChar && needsMultiplyBefore(prevChar) ? '\\times ' : '';
      const suffix = nextChar && needsMultiplyAfter(nextChar) ? '\\times ' : '';
      return `${prefix}${replacement}${suffix}`;
    });
  }

  return { latex: out, count };
}

export function formatStaticValue(value: number): string {
  if (!Number.isFinite(value)) return '0';
  const rounded = Number(value.toPrecision(12));
  let text = String(rounded);
  if (text.includes('e')) {
    text = rounded.toFixed(12).replace(/\.?0+$/, '');
  }
  if (rounded < 0) {
    return `\\left(${text}\\right)`;
  }
  return text;
}

export function renameReferencesInDefs(
  defs: VariableDef[],
  oldName: string,
  newName: string
): { defs: VariableDef[]; count: number } {
  let count = 0;
  const updated = defs.map((def) => {
    const replaced = replaceReferenceInLatex(def.latex, oldName, newName);
    let next: VariableDef = def;
    if (replaced.count > 0) {
      next = { ...next, latex: replaced.latex };
      count += replaced.count;
    }
    if (def.comparison) {
      const rightReplaced = replaceReferenceInLatex(def.comparison.rightLatex, oldName, newName);
      if (rightReplaced.count > 0) {
        next = {
          ...next,
          comparison: { ...def.comparison, rightLatex: rightReplaced.latex },
        };
        count += rightReplaced.count;
      }
    }
    return next;
  });
  return { defs: updated, count };
}

function unknownSymbolsMessage(unknown: string[]): string {
  const display = unknown.map(displaySymbol).join('、');
  const concatenated = unknown.find(
    (s) => s.length > 1 && !s.includes('_') && s !== 'SUM_SERIES_'
  );
  let message = `待定义：缺少符号 ${display}。补齐后会自动计算。`;
  if (concatenated) {
    message += ` 如果 ${displaySymbol(concatenated)} 是多个变量连写，请确认各变量已定义，或在公式中用 × 分隔。`;
  }
  return message;
}

export function evaluateVariables(defs: VariableDef[], options: CalcOptions): EvaluateVariablesResult {
  const defById = new Map(defs.map((d) => [d.id, d]));
  const analyses = new Map<string, Analysis>();
  const deps = new Map<string, string[]>();
  const dependents = new Map<string, string[]>();
  const edges: DependencyEdge[] = [];

  for (const def of defs) dependents.set(def.id, []);

  for (const def of defs) {
    const analysis = analyzeDef(def, defs);
    analyses.set(def.id, analysis);
    const depIds: string[] = [];
    for (const ref of analysis.allRefs) {
      if (!depIds.includes(ref.variableId)) depIds.push(ref.variableId);
      const target = defById.get(ref.variableId);
      if (target) {
        const list = dependents.get(target.id);
        if (list && !list.includes(def.id)) list.push(def.id);
      }
    }
    for (const ref of analysis.refs) {
      const target = defById.get(ref.variableId);
      if (target) edges.push({ from: def, to: target, symbol: ref.symbol });
    }
    deps.set(def.id, depIds);
  }

  const visitState = new Map<string, 0 | 1 | 2>();
  const order: string[] = [];
  const stack: string[] = [];
  const cycleIds = new Set<string>();
  const cycleState: { path: string[] | null } = { path: null };

  const dfs = (id: string) => {
    visitState.set(id, 1);
    stack.push(id);
    for (const depId of deps.get(id) ?? []) {
      if (!defById.has(depId)) continue;
      const state = visitState.get(depId) ?? 0;
      if (state === 0) dfs(depId);
      else if (state === 1) {
        const startIdx = stack.indexOf(depId);
        if (startIdx >= 0) {
          for (let i = startIdx; i < stack.length; i++) cycleIds.add(stack[i]);
          if (!cycleState.path) cycleState.path = [...stack.slice(startIdx), depId];
        }
      }
    }
    stack.pop();
    visitState.set(id, 2);
    order.push(id);
  };

  for (const def of defs) {
    if ((visitState.get(def.id) ?? 0) === 0) dfs(def.id);
  }

  const cycleNames: string[] = cycleState.path
    ? cycleState.path.map((id) => defById.get(id)?.name ?? '?')
    : [];

  const results = new Map<string, VariableResult>();
  const valueById = new Map<string, number>();

  for (const id of order) {
    const def = defById.get(id);
    if (!def) continue;
    const analysis = analyses.get(id) ?? {
      mathExpr: '',
      displayLatex: def.latex,
      refs: [],
      allRefs: [],
      unknownSymbols: [],
      parseError: '还没有填写公式，请先输入公式。',
    };
    const dependentIds = dependents.get(id) ?? [];
    const base: VariableResult = {
      variable: def,
      ok: false,
      refs: analysis.refs,
      dependentIds,
      unknownSymbols: analysis.unknownSymbols,
      mathExpr: analysis.mathExpr,
      warnings: [],
    };

    if (cycleIds.has(id)) {
      results.set(id, {
        ...base,
        error: `循环引用：${cycleNames.join(' → ')}。请修改其中至少一个公式，避免互相引用。`,
      });
      continue;
    }

    if (analysis.parseError) {
      results.set(id, { ...base, error: analysis.parseError });
      continue;
    }

    if (analysis.unknownSymbols.length > 0) {
      results.set(id, {
        ...base,
        pending: true,
        missingSymbols: analysis.unknownSymbols,
        error: unknownSymbolsMessage(analysis.unknownSymbols),
      });
      continue;
    }

    const scope: Record<string, number> = {};
    let depFailure: { message: string; pending: boolean } | null = null;
    for (const ref of analysis.refs) {
      const depDef = defById.get(ref.variableId);
      const depResult = results.get(ref.variableId);
      if (!depDef || !depResult || !depResult.ok || depResult.value === undefined) {
        const depName = depDef?.name ?? ref.symbol;
        depFailure = {
          pending: Boolean(depResult?.pending),
          message: depResult?.pending
            ? `依赖的变量 ${depName} 待定义（${depResult.error ?? '缺少符号'}），补齐后会自动计算。`
            : `依赖的变量 ${depName} 计算失败，请先修正它。`,
        };
        break;
      }
      let depValue = depResult.value;
      if (options.calcPrecision === 'displayed') {
        const depDecimals = typeof depDef.decimals === 'number' ? depDef.decimals : options.decimals;
        depValue = Number(depValue.toFixed(depDecimals));
      }
      scope[ref.symbol] = depValue;
      scope[depDef.name] = depValue;
    }
    if (depFailure) {
      results.set(id, {
        ...base,
        pending: depFailure.pending,
        error: depFailure.message,
      });
      continue;
    }

    const evaluated = evaluateMathExpression(analysis.mathExpr, options, scope);
    if (!evaluated.ok) {
      results.set(id, { ...base, error: evaluated.message });
      continue;
    }

    const value = evaluated.numericValue;
    const unitDisplay = def.unit.trim() ? normalizeUnitDisplay(def.unit) : undefined;
    const warnings: string[] = [];
    let comparisonResult: VariableComparisonResult | undefined;

    if (def.comparison && analysis.comparison) {
      const ca = analysis.comparison;
      if (ca.parseError) {
        warnings.push(`比较条件有误：${ca.parseError}`);
      } else if (ca.unknownSymbols.length > 0) {
        warnings.push(`比较右值缺少符号 ${ca.unknownSymbols.map(displaySymbol).join('、')}，暂无法判断。`);
      } else {
        const compScope: Record<string, number> = {};
        let compScopeError = false;
        for (const ref of ca.refs) {
          const depDef = defById.get(ref.variableId);
          const depResult = results.get(ref.variableId);
          if (!depDef || !depResult || !depResult.ok || depResult.value === undefined) {
            compScopeError = true;
            break;
          }
          let depValue = depResult.value;
          if (options.calcPrecision === 'displayed') {
            const depDecimals = typeof depDef.decimals === 'number' ? depDef.decimals : options.decimals;
            depValue = Number(depValue.toFixed(depDecimals));
          }
          compScope[ref.symbol] = depValue;
          compScope[depDef.name] = depValue;
        }
        if (compScopeError) {
          warnings.push('比较右值所引用的变量当前无法计算，暂无法判断。');
        } else {
          const rightEval = evaluateMathExpression(ca.mathExpr, options, compScope);
          if (!rightEval.ok) {
            warnings.push(`比较右值无法计算：${rightEval.message}`);
          } else {
            let rightValue = rightEval.numericValue;
            let rightUnit = ca.unitDisplay;
            if (!rightUnit && ca.refs.length === 1 && ca.mathExpr.trim() === ca.refs[0].symbol) {
              const refDef = defById.get(ca.refs[0].variableId);
              if (refDef?.unit.trim()) rightUnit = normalizeUnitDisplay(refDef.unit);
            }
            const leftUnit = unitDisplay;
            if (leftUnit && rightUnit && leftUnit !== rightUnit) {
              if (unitsCompatible(leftUnit, rightUnit)) {
                const converted = convertUnitValue(rightValue, rightUnit, leftUnit);
                if (converted !== null) rightValue = converted;
              } else {
                warnings.push(`比较两边的单位可能不一致（${leftUnit} 与 ${rightUnit}），已按数值直接比较。`);
              }
            }
            const leftValue = value;
            let satisfied = false;
            switch (def.comparison.op) {
              case '<':
                satisfied = leftValue < rightValue;
                break;
              case '<=':
                satisfied = leftValue <= rightValue;
                break;
              case '>':
                satisfied = leftValue > rightValue;
                break;
              case '>=':
                satisfied = leftValue >= rightValue;
                break;
              case '==':
                satisfied =
                  Math.abs(leftValue - rightValue) <=
                  1e-9 * Math.max(1, Math.abs(leftValue), Math.abs(rightValue));
                break;
              case '!=':
                satisfied =
                  Math.abs(leftValue - rightValue) >
                  1e-9 * Math.max(1, Math.abs(leftValue), Math.abs(rightValue));
                break;
            }
            comparisonResult = {
              op: def.comparison.op,
              opSymbol: comparisonSymbol(def.comparison.op),
              satisfied,
              leftValue,
              rightValue,
              rightUnit: leftUnit ?? rightUnit,
            };
          }
        }
      }
    }

    const decimals = typeof def.decimals === 'number' ? def.decimals : options.decimals;
    const formattedValue = formatNumber(value, {
      decimals,
      useThousands: options.useThousands,
      numberFormat: options.numberFormat,
    });
    valueById.set(id, value);
    results.set(id, {
      ...base,
      ok: true,
      value,
      formattedValue,
      unit: unitDisplay,
      comparison: comparisonResult,
      conclusion:
        def.note ??
        (comparisonResult ? (comparisonResult.satisfied ? '满足要求' : '不满足要求') : undefined),
      note: def.note,
      warnings,
    });
  }

  return { results, edges, orderedIds: order, cycleNames, cycleIds };
}

export interface VariableScopeResult {
  ok: boolean;
  scope: Record<string, number>;
  refs: VarRef[];
  mathExpr: string;
  missingSymbols: string[];
  pending: boolean;
  message?: string;
}

export function buildVariableScope(
  rawMathExpr: string,
  defs: VariableDef[],
  results: Map<string, VariableResult>,
  extraNames: string[] = [],
  localValues?: Record<string, number>
): VariableScopeResult {
  const analyzed = analyzeMathExpr(rawMathExpr, defs, extraNames);
  if (analyzed.parseError) {
    return {
      ok: false,
      scope: {},
      refs: analyzed.refs,
      mathExpr: analyzed.mathExpr,
      missingSymbols: [],
      pending: false,
      message: analyzed.parseError,
    };
  }
  if (analyzed.unknownSymbols.length > 0) {
    return {
      ok: false,
      scope: {},
      refs: analyzed.refs,
      mathExpr: analyzed.mathExpr,
      missingSymbols: analyzed.unknownSymbols,
      pending: false,
      message: `引用了未定义的变量“${analyzed.unknownSymbols.map(displaySymbol).join('、')}”。请先在“变量库”中创建它，或检查拼写。`,
    };
  }

  const scope: Record<string, number> = {};
  for (const ref of analyzed.refs) {
    const depResult = results.get(ref.variableId);
    if (!depResult || !depResult.ok || depResult.value === undefined) {
      const depName = depResult?.variable.name ?? ref.symbol;
      return {
        ok: false,
        scope: {},
        refs: analyzed.refs,
        mathExpr: analyzed.mathExpr,
        missingSymbols: analyzed.unknownSymbols,
        pending: Boolean(depResult?.pending),
        message: depResult?.pending
          ? `变量 ${depName} 待定义（${depResult.error ?? '缺少符号'}），补齐后会自动计算。`
          : `变量 ${depName} 当前无法计算（${depResult?.error ?? '未定义'}），请先修正它。`,
      };
    }
    scope[ref.symbol] = depResult.value;
    scope[depResult.variable.name] = depResult.value;
  }
  if (localValues) {
    for (const [key, val] of Object.entries(localValues)) {
      scope[key] = val;
    }
  }
  return {
    ok: true,
    scope,
    refs: analyzed.refs,
    mathExpr: analyzed.mathExpr,
    missingSymbols: [],
    pending: false,
  };
}

export interface SegmentEvalResult {
  ok: boolean;
  pending?: boolean;
  value?: number;
  normalizedExpr?: string;
  missingSymbols?: string[];
  message?: string;
}

/** 求值单个 LaTeX 表达式片段（供整行公式解析使用，可带临时局部允许值） */
export function evaluateSegmentLatex(
  latex: string,
  defs: VariableDef[],
  results: Map<string, VariableResult>,
  options: CalcOptions,
  localValues?: Record<string, number>
): SegmentEvalResult {
  const parsed = parseLatexFormula(latex);
  if (!parsed.mathExpr) {
    return { ok: false, message: '空公式' };
  }
  const extraNames = Object.keys(localValues ?? {});
  const scopeInfo = buildVariableScope(parsed.mathExpr, defs, results, extraNames, localValues);
  if (!scopeInfo.ok) {
    return {
      ok: false,
      pending: scopeInfo.pending || scopeInfo.missingSymbols.length > 0,
      missingSymbols: scopeInfo.missingSymbols,
      normalizedExpr: scopeInfo.mathExpr,
      message: scopeInfo.message ?? '无法计算',
    };
  }
  const evaluated = evaluateMathExpression(scopeInfo.mathExpr, options, scopeInfo.scope);
  if (!evaluated.ok) {
    return { ok: false, message: evaluated.message, normalizedExpr: scopeInfo.mathExpr };
  }
  return { ok: true, value: evaluated.numericValue, normalizedExpr: scopeInfo.mathExpr };
}

export function evaluateLatexWithVariables(
  rawLatex: string,
  defs: VariableDef[],
  results: Map<string, VariableResult>,
  options: CalcOptions
): CalcResult {
  const stripped = stripLeadingLabel(rawLatex);
  const parsed = parseLatexFormula(stripped);
  if (!parsed.mathExpr) {
    return { ok: false, message: '请先输入要计算的公式，再点击“计算”。' };
  }

  const scopeInfo = buildVariableScope(parsed.mathExpr, defs, results);
  if (!scopeInfo.ok) {
    return { ok: false, message: scopeInfo.message ?? '无法计算', mathExpr: scopeInfo.mathExpr };
  }

  const evaluated = evaluateMathExpression(scopeInfo.mathExpr, options, scopeInfo.scope);
  if (!evaluated.ok) {
    return { ok: false, message: evaluated.message, mathExpr: scopeInfo.mathExpr };
  }

  return {
    ok: true,
    displayLatex: parsed.displayLatex,
    mathExpr: scopeInfo.mathExpr,
    numericValue: evaluated.numericValue,
    formattedValue: evaluated.formattedValue,
  };
}
