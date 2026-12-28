import { create, all } from 'mathjs';
import { parseLatexFormula } from './latexToMathjs';

export const math = create(all, {
  number: 'number',
});

export type NumberFormatMode = 'fixed' | 'auto' | 'scientific';
export type CalcPrecisionMode = 'full' | 'displayed';

export interface CalcOptions {
  decimals: number;
  useThousands: boolean;
  angleMode: 'deg' | 'rad';
  numberFormat?: NumberFormatMode;
  calcPrecision?: CalcPrecisionMode;
}

export interface CalcSuccess {
  ok: true;
  displayLatex: string;
  mathExpr: string;
  numericValue: number;
  formattedValue: string;
}

export interface CalcFailure {
  ok: false;
  message: string;
  mathExpr?: string;
}

export type CalcResult = CalcSuccess | CalcFailure;

export interface MathEvalSuccess {
  ok: true;
  numericValue: number;
  formattedValue: string;
}

export interface MathEvalFailure {
  ok: false;
  message: string;
}

export type MathEvalResult = MathEvalSuccess | MathEvalFailure;

export function friendlyMathError(err: unknown): string {
  const raw = err instanceof Error ? err.message : String(err);

  const undefMatch = raw.match(/Undefined symbol\s+([^\s]+)/i);
  if (undefMatch) {
    return `公式里出现了未定义的符号“${undefMatch[1]}”。如果它是变量，请先在“变量库”中创建；否则请检查拼写。`;
  }
  if (/Unexpected end of expression/i.test(raw)) {
    return '公式还没有输入完整，请检查末尾是否少了数字、括号或除数。';
  }
  if (/Parenthesis .* expected/i.test(raw)) {
    return '括号没有成对匹配，请检查左括号和右括号数量是否一致。';
  }
  if (/Unexpected type of argument/i.test(raw) || /Unexpected operator/i.test(raw)) {
    return '运算符号位置不对，请检查是否连续输入了两个符号或少了乘号。';
  }
  if (/Value expected/i.test(raw)) {
    return '某个位置缺少数值，请把空框填满后再计算。';
  }
  if (/Cannot convert/i.test(raw)) {
    return '公式中存在无法计算的字符，请检查是否混入了中文说明文字。';
  }
  if (/Syntax error/i.test(raw)) {
    return '公式写法有误，请检查括号、运算符和数字是否完整（变量名请用英文字母、数字和下划线）。';
  }
  return `计算出错：${raw}`;
}

const SUPERSCRIPT_DIGITS: Record<string, string> = {
  '0': '⁰',
  '1': '¹',
  '2': '²',
  '3': '³',
  '4': '⁴',
  '5': '⁵',
  '6': '⁶',
  '7': '⁷',
  '8': '⁸',
  '9': '⁹',
  '-': '⁻',
};

function formatScientific(value: number, decimals: number): string {
  const exp = value.toExponential(decimals);
  const [mantissa, expPart] = exp.split('e');
  const expNum = Number(expPart);
  const sup = String(expNum)
    .split('')
    .map((ch) => SUPERSCRIPT_DIGITS[ch] ?? ch)
    .join('');
  return `${mantissa}×10${sup}`;
}

export function formatNumber(
  value: number,
  options: Pick<CalcOptions, 'decimals' | 'useThousands' | 'numberFormat'>
): string {
  if (!Number.isFinite(value)) {
    return Number.isNaN(value) ? '无效数值' : value > 0 ? '+∞' : '-∞';
  }

  const mode = options.numberFormat ?? 'fixed';
  const useScientific =
    mode === 'scientific' ||
    (mode === 'auto' && value !== 0 && (Math.abs(value) < 1e-4 || Math.abs(value) >= 1e7));
  if (useScientific) {
    return formatScientific(value, options.decimals);
  }

  const fixed = value.toFixed(options.decimals);
  const normalized = Object.is(Number(fixed), -0) ? (0).toFixed(options.decimals) : fixed;
  if (!options.useThousands) {
    return normalized;
  }
  const [intPart, decPart] = normalized.split('.');
  const withCommas = intPart.replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  return decPart !== undefined ? `${withCommas}.${decPart}` : withCommas;
}

function buildScope(options: CalcOptions, extraScope?: Record<string, number>): Record<string, unknown> {
  const scope: Record<string, unknown> = { ...(extraScope ?? {}) };
  if (options.angleMode === 'deg') {
    scope.sin = (x: number) => Math.sin((x * Math.PI) / 180);
    scope.cos = (x: number) => Math.cos((x * Math.PI) / 180);
    scope.tan = (x: number) => Math.tan((x * Math.PI) / 180);
    scope.asin = (x: number) => (Math.asin(x) * 180) / Math.PI;
    scope.acos = (x: number) => (Math.acos(x) * 180) / Math.PI;
    scope.atan = (x: number) => (Math.atan(x) * 180) / Math.PI;
  }
  return scope;
}

export function evaluateMathExpression(
  mathExpr: string,
  options: CalcOptions,
  extraScope?: Record<string, number>
): MathEvalResult {
  if (!mathExpr) {
    return { ok: false, message: '请先输入要计算的公式，再点击“计算”。' };
  }

  if (/[\u4e00-\u9fff]/.test(mathExpr)) {
    return {
      ok: false,
      message: '公式里不能直接输入中文文字。中文请填写在“说明”里，变量名请使用英文字母、数字或下划线（如 A1、M_max）。',
    };
  }

  try {
    const rawValue = math.evaluate(mathExpr, buildScope(options, extraScope));

    if (typeof rawValue !== 'number') {
      return {
        ok: false,
        message: '计算结果不是单一数值，请检查公式是否为完整算式。',
      };
    }

    if (!Number.isFinite(rawValue)) {
      return {
        ok: false,
        message: Number.isNaN(rawValue)
          ? '计算结果无效（例如对负数开平方或 0/0），请检查公式。'
          : '计算出现除以零或数值溢出，请检查分母是否为 0。',
      };
    }

    return {
      ok: true,
      numericValue: rawValue,
      formattedValue: formatNumber(rawValue, options),
    };
  } catch (err) {
    return { ok: false, message: friendlyMathError(err) };
  }
}

export function evaluateBooleanExpression(
  mathExpr: string,
  options: CalcOptions,
  extraScope?: Record<string, number>
): { ok: true; value: boolean } | { ok: false; message: string } {
  if (!mathExpr) {
    return { ok: false, message: '还没有填写判断条件。' };
  }

  if (/[\u4e00-\u9fff]/.test(mathExpr)) {
    return {
      ok: false,
      message: '判断条件里不能直接输入中文文字。变量名请使用英文字母、数字或下划线（如 A1、P）。',
    };
  }

  try {
    const rawValue = math.evaluate(mathExpr, buildScope(options, extraScope));
    if (typeof rawValue !== 'boolean') {
      return {
        ok: false,
        message: '判断条件需要用比较符号（如 <、≤、>、≥、=）连接左右两边，例如 P < A1。',
      };
    }
    return { ok: true, value: rawValue };
  } catch (err) {
    return { ok: false, message: friendlyMathError(err) };
  }
}

export function evaluateLatex(rawLatex: string, options: CalcOptions): CalcResult {
  const parsed = parseLatexFormula(rawLatex);
  if (!parsed.mathExpr) {
    return { ok: false, message: '请先输入要计算的公式，再点击“计算”。' };
  }

  const evaluated = evaluateMathExpression(parsed.mathExpr, options);
  if (!evaluated.ok) {
    return { ok: false, message: evaluated.message, mathExpr: parsed.mathExpr };
  }

  return {
    ok: true,
    displayLatex: parsed.displayLatex,
    mathExpr: parsed.mathExpr,
    numericValue: evaluated.numericValue,
    formattedValue: evaluated.formattedValue,
  };
}
