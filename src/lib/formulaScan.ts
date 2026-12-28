import { canonicalVariableLabel } from './greek';
import { parseUnitText, type ParsedUnit } from './units';

export type ComparisonOp = '<' | '<=' | '>' | '>=' | '==' | '!=';

export interface ComparisonMatch {
  left: string;
  op: ComparisonOp;
  opSymbol: string;
  right: string;
}

export function comparisonSymbol(op: ComparisonOp): string {
  switch (op) {
    case '<=':
      return '≤';
    case '>=':
      return '≥';
    case '!=':
      return '≠';
    case '==':
      return '=';
    default:
      return op;
  }
}

const SUPERSCRIPT_MAP: Record<string, string> = {
  '⁰': '0',
  '¹': '1',
  '²': '2',
  '³': '3',
  '⁴': '4',
  '⁵': '5',
  '⁶': '6',
  '⁷': '7',
  '⁸': '8',
  '⁹': '9',
};

export function normalizeLatexForScan(raw: string): string {
  let s = raw;
  s = s.replace(/\\left(?![A-Za-z])|\\right(?![A-Za-z])/g, '');
  s = s.replace(/\\bigl(?![A-Za-z])|\\bigr(?![A-Za-z])|\\Bigl(?![A-Za-z])|\\Bigr(?![A-Za-z])/g, '');
  s = s.replace(/\\,/g, ' ').replace(/\\;/g, ' ').replace(/\\:/g, ' ').replace(/\\!/g, ' ');
  s = s.replace(/\\quad|\\qquad/g, ' ');
  s = s.replace(/\\ /g, ' ');
  s = s.replace(/[⁰¹²³⁴⁵⁶⁷⁸⁹]+/g, (m) => `^{${m.split('').map((c) => SUPERSCRIPT_MAP[c] ?? c).join('')}}`);
  s = s.replace(/\s+/g, ' ').trim();
  return s;
}

export function stripTextWrappers(input: string): string {
  let s = input;
  for (let k = 0; k < 4; k++) {
    const next = s.replace(
      /\\(?:text|textrm|mathrm|operatorname|mathbf|textbf|mathit|mathsf)\{([^{}]*)\}/g,
      '$1'
    );
    if (next === s) break;
    s = next;
  }
  return s;
}

interface ScanCharState {
  brace: number;
  bracket: number;
  paren: number;
}

function atTopLevel(state: ScanCharState): boolean {
  return state.brace === 0 && state.bracket === 0 && state.paren === 0;
}

function skipCommand(text: string, index: number): number {
  const m = text.slice(index).match(/^\\([A-Za-z]+)/);
  if (m) return index + 1 + m[1].length;
  if (text[index] === '\\' && index + 1 < text.length) return index + 2;
  return index + 1;
}

function updateDepth(ch: string, state: ScanCharState): void {
  if (ch === '{') state.brace++;
  else if (ch === '}') state.brace = Math.max(0, state.brace - 1);
  else if (ch === '[') state.bracket++;
  else if (ch === ']') state.bracket = Math.max(0, state.bracket - 1);
  else if (ch === '(') state.paren++;
  else if (ch === ')') state.paren = Math.max(0, state.paren - 1);
}

/** 按顶层等号拆分（不拆 <=、>=、!=、==，不拆括号/花括号内部） */
export function splitTopLevelEquals(input: string): string[] {
  const segments: string[] = [];
  const state: ScanCharState = { brace: 0, bracket: 0, paren: 0 };
  let start = 0;
  let i = 0;
  while (i < input.length) {
    const ch = input[i];
    if (ch === '\\') {
      i = skipCommand(input, i);
      continue;
    }
    updateDepth(ch, state);
    if (
      ch === '=' &&
      atTopLevel(state) &&
      input[i - 1] !== '<' &&
      input[i - 1] !== '>' &&
      input[i - 1] !== '!' &&
      input[i - 1] !== '=' &&
      input[i + 1] !== '='
    ) {
      segments.push(input.slice(start, i).trim());
      start = i + 1;
    }
    i++;
  }
  segments.push(input.slice(start).trim());
  return segments;
}

const COMPARISON_COMMANDS: Record<string, ComparisonOp> = {
  le: '<=',
  leq: '<=',
  leqslant: '<=',
  ge: '>=',
  geq: '>=',
  geqslant: '>=',
  lt: '<',
  gt: '>',
  ne: '!=',
  neq: '!=',
};

/** 在单个等号段内查找顶层比较运算符 */
export function findTopLevelComparison(input: string): ComparisonMatch | null {
  const state: ScanCharState = { brace: 0, bracket: 0, paren: 0 };
  let i = 0;
  while (i < input.length) {
    const ch = input[i];
    if (ch === '\\') {
      const m = input.slice(i).match(/^\\([A-Za-z]+)/);
      if (m) {
        const op = COMPARISON_COMMANDS[m[1]];
        if (op && atTopLevel(state)) {
          const nextChar = input[i + 1 + m[1].length] ?? '';
          if (!/[A-Za-z]/.test(nextChar)) {
            return {
              left: input.slice(0, i).trim(),
              op,
              opSymbol: comparisonSymbol(op),
              right: input.slice(i + 1 + m[1].length).trim(),
            };
          }
        }
        i = skipCommand(input, i);
        continue;
      }
      i += Math.min(2, input.length - i);
      continue;
    }
    updateDepth(ch, state);
    if (atTopLevel(state)) {
      if (input.startsWith('<=', i)) {
        return { left: input.slice(0, i).trim(), op: '<=', opSymbol: '≤', right: input.slice(i + 2).trim() };
      }
      if (input.startsWith('>=', i)) {
        return { left: input.slice(0, i).trim(), op: '>=', opSymbol: '≥', right: input.slice(i + 2).trim() };
      }
      if (input.startsWith('!=', i)) {
        return { left: input.slice(0, i).trim(), op: '!=', opSymbol: '≠', right: input.slice(i + 2).trim() };
      }
      if (input.startsWith('==', i)) {
        return { left: input.slice(0, i).trim(), op: '==', opSymbol: '=', right: input.slice(i + 2).trim() };
      }
      if (ch === '≤') {
        return { left: input.slice(0, i).trim(), op: '<=', opSymbol: '≤', right: input.slice(i + 1).trim() };
      }
      if (ch === '≥') {
        return { left: input.slice(0, i).trim(), op: '>=', opSymbol: '≥', right: input.slice(i + 1).trim() };
      }
      if (ch === '≠') {
        return { left: input.slice(0, i).trim(), op: '!=', opSymbol: '≠', right: input.slice(i + 1).trim() };
      }
      if (ch === '<') {
        return { left: input.slice(0, i).trim(), op: '<', opSymbol: '<', right: input.slice(i + 1).trim() };
      }
      if (ch === '>') {
        return { left: input.slice(0, i).trim(), op: '>', opSymbol: '>', right: input.slice(i + 1).trim() };
      }
    }
    i++;
  }
  return null;
}

export function stripTrailingNote(raw: string): { main: string; note?: string } {
  const text = raw.trim();
  const state: ScanCharState = { brace: 0, bracket: 0, paren: 0 };
  let i = 0;
  while (i < text.length) {
    const ch = text[i];
    if (ch === '\\') {
      i = skipCommand(text, i);
      continue;
    }
    updateDepth(ch, state);
    if ((ch === ';' || ch === '；') && atTopLevel(state)) {
      const main = text.slice(0, i).trim();
      const note = text.slice(i + 1).trim();
      return note ? { main, note } : { main };
    }
    i++;
  }
  const cjkTail = text.match(/([\u4e00-\u9fff][\u4e00-\u9fff\s，,。.]*)$/);
  if (cjkTail && cjkTail.index !== undefined && cjkTail.index > 0) {
    const before = text.slice(0, cjkTail.index);
    const note = cjkTail[1].trim();
    if (/[0-9A-Za-z)}\]]/.test(before.slice(-1))) {
      return { main: before.trim(), note };
    }
  }
  return { main: text };
}

export interface UnitSplitResult {
  exprLatex: string;
  unit?: string;
  unitCanonical?: string;
  unitInfo?: ParsedUnit;
}

/** 分离表达式末尾的工程单位，例如 "9.12 \text{kN/m}" → expr "9.12", unit "kN/m" */
export function splitTrailingUnit(raw: string): UnitSplitResult {
  const clean = stripTextWrappers(normalizeLatexForScan(raw)).trim();
  if (!clean) return { exprLatex: '' };

  for (let pos = 1; pos < clean.length; pos++) {
    const prev = clean[pos - 1];
    let boundaryOk = false;
    if (/[0-9.)}]/.test(prev)) {
      boundaryOk = true;
    } else if (prev === ' ') {
      let k = pos - 2;
      while (k >= 0 && clean[k] === ' ') k--;
      if (k >= 0 && /[0-9.)}]/.test(clean[k])) boundaryOk = true;
    }
    if (!boundaryOk) continue;

    const candidate = clean.slice(pos).trim();
    if (!candidate || /[\\(),=<>]/.test(candidate)) continue;
    const unitInfo = parseUnitText(candidate);
    if (!unitInfo) continue;

    const exprPart = clean.slice(0, pos).trim();
    if (!exprPart) continue;
    if (/[+\-*/=<>(\[,]$/.test(exprPart)) continue;

    return {
      exprLatex: exprPart,
      unit: unitInfo.display,
      unitCanonical: unitInfo.canonical,
      unitInfo,
    };
  }

  return { exprLatex: clean };
}

export interface ParsedLabel {
  name: string;
  raw: string;
}

export function parseVariableLabel(rawSegment: string): ParsedLabel | null {
  const trimmed = rawSegment.trim();
  if (!trimmed) return null;
  const name = canonicalVariableLabel(trimmed);
  if (!name) return null;
  return { name, raw: trimmed };
}
