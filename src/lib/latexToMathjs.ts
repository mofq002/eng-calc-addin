import {
  GREEK_LATEX_TO_NAME,
  GREEK_UNICODE_TO_NAME,
  canonicalizeGreekText,
  isGreekName,
} from './greek';

export interface ParsedFormula {
  displayLatex: string;
  mathExpr: string;
  hasTrailingEquals: boolean;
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

function readGroup(input: string, start: number): { content: string; end: number } | null {
  while (start < input.length && input[start] === ' ') start++;
  if (start >= input.length) return null;

  if (input[start] !== '{') {
    if (input[start] === '\\') {
      const m = input.slice(start).match(/^\\[a-zA-Z]+/);
      if (m) {
        return { content: m[0], end: start + m[0].length };
      }
    }
    return { content: input[start], end: start + 1 };
  }

  let depth = 0;
  let i = start;
  while (i < input.length) {
    if (input[i] === '{') depth++;
    else if (input[i] === '}') {
      depth--;
      if (depth === 0) {
        return { content: input.slice(start + 1, i), end: i + 1 };
      }
    }
    i++;
  }
  return null;
}

function replaceCommandWithArgs(
  input: string,
  command: string,
  argCount: number,
  builder: (args: string[]) => string
): string {
  let result = '';
  let i = 0;
  while (i < input.length) {
    if (input.startsWith(command, i)) {
      const nextChar = input[i + command.length];
      if (!nextChar || !/[a-zA-Z]/.test(nextChar)) {
        let cursor = i + command.length;
        const args: string[] = [];
        let ok = true;
        for (let a = 0; a < argCount; a++) {
          const group = readGroup(input, cursor);
          if (!group) {
            ok = false;
            break;
          }
          args.push(group.content);
          cursor = group.end;
        }
        if (ok) {
          result += builder(args);
          i = cursor;
          continue;
        }
      }
    }
    result += input[i];
    i++;
  }
  return result;
}

function replaceSqrt(input: string): string {
  let result = '';
  let i = 0;
  while (i < input.length) {
    if (input.startsWith('\\sqrt', i) && !/[a-zA-Z]/.test(input[i + 5] ?? '')) {
      let cursor = i + 5;
      while (cursor < input.length && input[cursor] === ' ') cursor++;
      let degree: string | null = null;
      if (input[cursor] === '[') {
        const close = input.indexOf(']', cursor + 1);
        if (close !== -1) {
          degree = input.slice(cursor + 1, close);
          cursor = close + 1;
        }
      }
      const radicand = readGroup(input, cursor);
      if (radicand) {
        const inner = convertLatexFragment(radicand.content);
        if (degree) {
          result += `nthRoot(${inner}, ${convertLatexFragment(degree)})`;
        } else {
          result += `sqrt(${inner})`;
        }
        i = radicand.end;
        continue;
      }
    }
    result += input[i];
    i++;
  }
  return result;
}

function replacePowers(input: string): string {
  let result = '';
  let i = 0;
  while (i < input.length) {
    if (input[i] === '^') {
      let cursor = i + 1;
      while (cursor < input.length && input[cursor] === ' ') cursor++;
      if (input[cursor] === '(') {
        result += '^';
        i = cursor;
        continue;
      }
      const group = readGroup(input, cursor);
      if (group) {
        const exp = convertLatexFragment(group.content);
        result += `^(${exp})`;
        i = group.end;
        continue;
      }
    }
    result += input[i];
    i++;
  }
  return result;
}

function stripTextWrappersLoop(input: string): string {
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

function replaceAllowedSymbols(input: string): string {
  return input.replace(
    /\[\s*(\\[A-Za-z]+|[α-ωΑ-Ωϕϵϑϖϱς]|[A-Za-z][A-Za-z0-9_]*)\s*\]/g,
    (match, inner: string) => {
      const greekName = canonicalizeGreekText(inner, false).trim();
      if (greekName && isGreekName(greekName)) {
        return `${greekName}_allow `;
      }
      const ascii = inner.trim();
      if (/^[A-Za-z][A-Za-z0-9_]*$/.test(ascii)) {
        return `${ascii}_allow `;
      }
      return match;
    }
  );
}

function convertLatexFragment(raw: string): string {
  let s = raw;

  s = s.replace(/\\left(?![A-Za-z])|\\right(?![A-Za-z])/g, '');
  s = s.replace(/\\bigl(?![A-Za-z])|\\bigr(?![A-Za-z])|\\Bigl(?![A-Za-z])|\\Bigr(?![A-Za-z])/g, '');
  s = s.replace(/\\,/g, ' ').replace(/\\;/g, ' ').replace(/\\:/g, ' ').replace(/\\!/g, ' ');
  s = s.replace(/\\quad|\\qquad/g, ' ');
  s = s.replace(/\\ /g, ' ');
  s = s.replace(/\\placeholder\{\}/g, '');
  s = stripTextWrappersLoop(s);

  // 求和（当前按符号求和处理，数值展开式可直接计算）
  s = s.replace(
    /\\sum(?:\\limits)?(?![A-Za-z])\s*(?:_\{(?:[^{}]|\{[^{}]*\})*\})?\s*(?:\^\{(?:[^{}]|\{[^{}]*\})*\})?/g,
    ' SUM_SERIES_ '
  );
  // 允许值 [σ] / [\sigma]
  s = replaceAllowedSymbols(s);

  s = s.replace(/\\leqslant(?![A-Za-z])|\\leq(?![A-Za-z])|\\le(?![A-Za-z])/g, '<=');
  s = s.replace(/\\geqslant(?![A-Za-z])|\\geq(?![A-Za-z])|\\ge(?![A-Za-z])/g, '>=');
  s = s.replace(/\\neq(?![A-Za-z])|\\ne(?![A-Za-z])/g, '!=');
  s = s.replace(/\\lt(?![A-Za-z])/g, '<');
  s = s.replace(/\\gt(?![A-Za-z])/g, '>');
  s = s.replace(/[≤]/g, '<=').replace(/[≥]/g, '>=').replace(/[≠]/g, '!=');

  s = s.replace(/[⁰¹²³⁴⁵⁶⁷⁸⁹]+/g, (m) => `^{${m.split('').map((c) => SUPERSCRIPT_MAP[c] ?? c).join('')}}`);

  s = s.replace(/\\degree|\^\{\\circ\}|\^\\circ|°/g, '');
  s = s.replace(/\\%/g, '/100');

  s = s.replace(/\\times|\\cdot|\\ast/g, '*');
  s = s.replace(/\\div/g, '/');
  s = s.replace(/\\pm|\\mp/g, '+');
  s = s.replace(/[×·∙⋅•]/g, '*');
  s = s.replace(/÷/g, '/');
  s = s.replace(/−/g, '-');
  s = s.replace(/（/g, '(').replace(/）/g, ')');
  s = s.replace(/\\\{|\\lbrace/g, '(').replace(/\\\}|\\rbrace/g, ')');
  s = s.replace(/\\\[|\\\]/g, '');

  s = s.replace(/\\ln\b/g, 'log');
  s = s.replace(/\\lg\b/g, 'log10');
  s = s.replace(/\\log_\{?10\}?/g, 'log10');
  s = s.replace(/\\log\b/g, 'log10');
  s = s.replace(/\\arcsin\b/g, 'asin');
  s = s.replace(/\\arccos\b/g, 'acos');
  s = s.replace(/\\arctan\b/g, 'atan');
  s = s.replace(/\\sinh\b/g, 'sinh');
  s = s.replace(/\\cosh\b/g, 'cosh');
  s = s.replace(/\\tanh\b/g, 'tanh');
  s = s.replace(/\\sin\b/g, 'sin');
  s = s.replace(/\\cos\b/g, 'cos');
  s = s.replace(/\\tan\b/g, 'tan');
  s = s.replace(/\\exp\b/g, 'exp');
  s = s.replace(/\\abs\b/g, 'abs');
  s = s.replace(/\\min\b/g, 'min');
  s = s.replace(/\\max\b/g, 'max');

  s = replaceCommandWithArgs(s, '\\frac', 2, ([num, den]) => {
    return `((${convertLatexFragment(num)})/(${convertLatexFragment(den)}))`;
  });
  s = replaceCommandWithArgs(s, '\\dfrac', 2, ([num, den]) => {
    return `((${convertLatexFragment(num)})/(${convertLatexFragment(den)}))`;
  });
  s = replaceCommandWithArgs(s, '\\tfrac', 2, ([num, den]) => {
    return `((${convertLatexFragment(num)})/(${convertLatexFragment(den)}))`;
  });

  s = replaceSqrt(s);
  s = replacePowers(s);

  // 剩余希腊字母命令 / Unicode 希腊字符 → ASCII 名称
  s = canonicalizeGreekText(s, true);

  // 下标：支持 \lambda_{p} / \lambda _{p} 等写法，转换后补空格避免变量粘连
  s = s.replace(/\s*_\s*\{\s*([^{}]+?)\s*\}/g, (_m, sub: string) => `_${sub.trim()} `);
  s = s.replace(/\s+_/g, '_');

  // 分组方括号 → 圆括号（允许值已在上方处理；\sqrt[n] 已在上方处理）
  s = s.replace(/\[/g, '(').replace(/\]/g, ')');

  s = s.replace(/\{([^{}]+)\}/g, '($1)');
  s = s.replace(/\s+/g, ' ').trim();

  return s;
}

export function parseLatexFormula(rawLatex: string): ParsedFormula {
  const cleaned = rawLatex.trim();
  const hasTrailingEquals = /=\s*$/.test(cleaned);
  const displayLatex = cleaned.replace(/=\s*$/, '').trim();
  const mathExpr = convertLatexFragment(displayLatex);

  return {
    displayLatex,
    mathExpr,
    hasTrailingEquals,
  };
}

export function latexToPlainText(rawLatex: string): string {
  let s = rawLatex.trim().replace(/=\s*$/, '').trim();
  s = s.replace(/\\left(?![A-Za-z])|\\right(?![A-Za-z])/g, '');
  s = s.replace(/\\,/g, ' ').replace(/\\;/g, ' ').replace(/\\:/g, ' ').replace(/\\!/g, ' ');
  s = s.replace(/\\quad|\\qquad/g, ' ');
  s = s.replace(/\\ /g, ' ');
  s = s.replace(/\\placeholder\{\}/g, '');
  s = stripTextWrappersLoop(s);
  s = s.replace(/\\sum(?:\\limits)?(?![A-Za-z])/g, '∑ ');
  s = s.replace(/\\times/g, '×');
  s = s.replace(/\\cdot/g, '·');
  s = s.replace(/\\div/g, '÷');
  s = s.replace(/\\leqslant(?![a-zA-Z])|\\leq(?![a-zA-Z])|\\le(?![a-zA-Z])|≤/g, '≤');
  s = s.replace(/\\geqslant(?![a-zA-Z])|\\geq(?![a-zA-Z])|\\ge(?![a-zA-Z])|≥/g, '≥');
  s = s.replace(/\\neq(?![a-zA-Z])|\\ne(?![a-zA-Z])|≠/g, '≠');
  s = s.replace(/\\lt(?![a-zA-Z])/g, '<');
  s = s.replace(/\\gt(?![a-zA-Z])/g, '>');
  s = s.replace(/\\pm/g, '±');
  s = s.replace(/\\degree|\^\{\\circ\}|\^\\circ|°/g, '°');
  s = s.replace(/\\%/g, '%');

  // 希腊字母命令 → 希腊字符
  s = s.replace(/\\([A-Za-z]+)/g, (match, name: string) => {
    const canonical = GREEK_LATEX_TO_NAME[name];
    if (canonical) return canonical;
    return match;
  });
  // Unicode 希腊字符保持不变；ASCII 规范名显示为希腊符号
  const greekNames = Object.keys(GREEK_UNICODE_TO_NAME)
    .map((ch) => ({ ch, name: GREEK_UNICODE_TO_NAME[ch] }))
    .filter((x) => x.name);
  const canonicalToSymbol: Record<string, string> = {};
  for (const { ch, name } of greekNames) {
    if (!canonicalToSymbol[name]) canonicalToSymbol[name] = ch;
  }
  const greekKeys = Object.keys(canonicalToSymbol).sort((a, b) => b.length - a.length);
  for (const name of greekKeys) {
    const re = new RegExp(`(?<![A-Za-z])${name}(?![A-Za-z])`, 'g');
    s = s.replace(re, canonicalToSymbol[name]);
  }

  s = replaceCommandWithArgs(s, '\\frac', 2, ([num, den]) => {
    return `(${latexToPlainText(num)})/(${latexToPlainText(den)})`;
  });
  s = replaceCommandWithArgs(s, '\\dfrac', 2, ([num, den]) => {
    return `(${latexToPlainText(num)})/(${latexToPlainText(den)})`;
  });
  s = replaceCommandWithArgs(s, '\\tfrac', 2, ([num, den]) => {
    return `(${latexToPlainText(num)})/(${latexToPlainText(den)})`;
  });

  s = replaceCommandWithArgs(s, '\\sqrt', 1, ([inner]) => `√(${latexToPlainText(inner)})`);
  s = s.replace(/\\([a-zA-Z]+)/g, '$1');
  s = s.replace(/\^\{([^}]+)\}/g, '^($1)');
  s = s.replace(/_\{([^}]+)\}/g, '_$1');
  s = s.replace(/\s+/g, ' ').trim();
  return s;
}
