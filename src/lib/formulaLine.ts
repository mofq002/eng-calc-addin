import { formatNumber, type CalcOptions } from './calculator';
import {
  findTopLevelComparison,
  normalizeLatexForScan,
  parseVariableLabel,
  splitTopLevelEquals,
  splitTrailingUnit,
  stripTrailingNote,
  type ComparisonOp,
} from './formulaScan';
import { canonicalVariableLabel, variableNameToLatex } from './greek';
import { convertUnitValue, normalizeUnitDisplay, unitsCompatible } from './units';
import {
  displaySymbol,
  evaluateSegmentLatex,
  formatStaticValue,
  replaceReferenceInLatex,
  type VariableDef,
  type VariableResult,
} from './variables';

export interface LinePiece {
  raw: string;
  exprLatex: string;
  unit?: string;
  unitCanonical?: string;
}

export interface ParsedLineComparison {
  op: ComparisonOp;
  opSymbol: string;
  leftPiece: LinePiece;
  rightPiece: LinePiece;
  rightSymbol?: string;
  rightTailPieces: LinePiece[];
}

export interface ParsedInlineAssignment {
  name: string;
  latex: string;
  unit?: string;
}

export interface ParsedFormulaLine {
  raw: string;
  note?: string;
  fullLatex: string;
  labelName?: string;
  labelRaw?: string;
  labelLatex?: string;
  mainPieces: LinePiece[];
  comparison?: ParsedLineComparison;
  exprLatex: string;
  unit?: string;
  unitCanonical?: string;
  inlineAssignments: ParsedInlineAssignment[];
  hasChain: boolean;
}

function toLinePiece(raw: string): LinePiece {
  const split = splitTrailingUnit(raw);
  return {
    raw: raw.trim(),
    exprLatex: split.exprLatex,
    unit: split.unit,
    unitCanonical: split.unitCanonical,
  };
}

export function parseFormulaLine(rawLatex: string): ParsedFormulaLine {
  const original = rawLatex.trim();
  if (!original) {
    return {
      raw: '',
      fullLatex: '',
      mainPieces: [],
      exprLatex: '',
      inlineAssignments: [],
      hasChain: false,
    };
  }

  const { main, note } = stripTrailingNote(original);
  const scan = normalizeLatexForScan(main);
  const segmentsRaw = splitTopLevelEquals(scan);

  let labelName: string | undefined;
  let labelRaw: string | undefined;
  let working = segmentsRaw.map((s) => s.trim()).filter(Boolean);

  if (segmentsRaw.length >= 2) {
    const label = parseVariableLabel(segmentsRaw[0]);
    if (label) {
      labelName = label.name;
      labelRaw = label.raw;
      working = segmentsRaw
        .slice(1)
        .map((s) => s.trim())
        .filter(Boolean);
    }
  }

  let compIndex = -1;
  let compMatch: ReturnType<typeof findTopLevelComparison> = null;
  for (let i = 0; i < working.length; i++) {
    const found = findTopLevelComparison(working[i]);
    if (found) {
      compIndex = i;
      compMatch = found;
      break;
    }
  }

  let mainRawPieces: string[] = [];
  let comparison: ParsedLineComparison | undefined;
  let inlineAssignments: ParsedInlineAssignment[] = [];

  if (compMatch && compIndex >= 0) {
    mainRawPieces = [...working.slice(0, compIndex), compMatch.left];
    const leftPiece = toLinePiece(compMatch.left);
    const rightPiece = toLinePiece(compMatch.right);
    const rightTailPieces = working.slice(compIndex + 1).map(toLinePiece).filter((p) => p.exprLatex);
    const rightSymbol = canonicalVariableLabel(rightPiece.exprLatex) ?? undefined;

    comparison = {
      op: compMatch.op,
      opSymbol: compMatch.opSymbol,
      leftPiece,
      rightPiece,
      rightSymbol,
      rightTailPieces,
    };

    if (rightSymbol && rightSymbol.endsWith('_allow') && rightTailPieces.length > 0) {
      const valuePiece = rightTailPieces[0];
      inlineAssignments = [
        {
          name: rightSymbol,
          latex: valuePiece.exprLatex,
          unit: valuePiece.unit ?? rightPiece.unit,
        },
      ];
    }
  } else {
    mainRawPieces = working;
  }

  const mainPieces = mainRawPieces.map(toLinePiece).filter((p) => p.exprLatex);

  let chosenUnit: LinePiece | undefined;
  for (const piece of mainPieces) {
    if (piece.unit) chosenUnit = piece;
  }
  if (!chosenUnit && comparison?.rightPiece.unit) {
    chosenUnit = comparison.rightPiece;
  }

  const exprLatex = mainPieces[0]?.exprLatex ?? '';

  return {
    raw: original,
    note,
    fullLatex: main.replace(/=\s*$/, '').trim(),
    labelName,
    labelRaw,
    labelLatex: labelName ? variableNameToLatex(labelName) : undefined,
    mainPieces,
    comparison,
    exprLatex,
    unit: chosenUnit?.unit,
    unitCanonical: chosenUnit?.unitCanonical,
    inlineAssignments,
    hasChain: mainPieces.length > 1 || Boolean(comparison),
  };
}

export interface LineEvaluationContext {
  defs: VariableDef[];
  results: Map<string, VariableResult>;
  options: CalcOptions;
  unit?: string;
}

export interface LineComparisonEval {
  op: ComparisonOp;
  opSymbol: string;
  satisfied: boolean;
  leftValue: number;
  rightValue: number;
  rightUnit?: string;
}

export interface LinePieceEval {
  raw: string;
  ok: boolean;
  pending?: boolean;
  value?: number;
  unit?: string;
  missingSymbols?: string[];
  message?: string;
}

export interface LineEvalResult {
  ok: boolean;
  pending: boolean;
  missingSymbols: string[];
  warnings: string[];
  error?: string;
  parsed: ParsedFormulaLine;
  value?: number;
  formattedValue?: string;
  unit?: string;
  comparison?: LineComparisonEval;
  conclusion?: string;
  pieces: LinePieceEval[];
}

function opSatisfied(op: ComparisonOp, left: number, right: number): boolean {
  switch (op) {
    case '<':
      return left < right;
    case '<=':
      return left <= right;
    case '>':
      return left > right;
    case '>=':
      return left >= right;
    case '==':
      return Math.abs(left - right) <= 1e-9 * Math.max(1, Math.abs(left), Math.abs(right));
    case '!=':
      return Math.abs(left - right) > 1e-9 * Math.max(1, Math.abs(left), Math.abs(right));
  }
}

function relativeDiff(a: number, b: number): number {
  const scale = Math.max(Math.abs(a), Math.abs(b), 1e-12);
  return Math.abs(a - b) / scale;
}

export function evaluateFormulaLine(rawLatex: string, ctx: LineEvaluationContext): LineEvalResult {
  const parsed = parseFormulaLine(rawLatex);
  const warnings: string[] = [];
  const pieces: LinePieceEval[] = [];

  if (!parsed.exprLatex) {
    return {
      ok: false,
      pending: false,
      missingSymbols: [],
      warnings,
      error: '请先输入要计算的公式，再点击“计算”。',
      parsed,
      pieces,
    };
  }

  const localValues: Record<string, number> = {};

  // 处理比较右侧的允许值定义，如 [σ]=15 MPa
  for (const assignment of parsed.inlineAssignments) {
    const existing = ctx.defs.find((d) => d.name === assignment.name);
    if (existing) {
      const existingRes = ctx.results.get(existing.id);
      if (existingRes?.ok && existingRes.value !== undefined) {
        localValues[assignment.name] = existingRes.value;
        continue;
      }
    }
    const evaluated = evaluateSegmentLatex(
      assignment.latex,
      ctx.defs,
      ctx.results,
      ctx.options,
      localValues
    );
    if (evaluated.ok && evaluated.value !== undefined) {
      localValues[assignment.name] = evaluated.value;
    } else {
      warnings.push(
        `允许值 ${displaySymbol(assignment.name)} 暂时无法计算${evaluated.message ? `：${evaluated.message}` : ''}`
      );
    }
  }

  // 逐段求值主链
  const missingAll: string[] = [];
  let hasHardError = false;
  let firstHardError = '';
  let lastOk: { value: number; unit?: string; raw: string } | null = null;
  const okValues: { value: number; unit?: string; raw: string }[] = [];

  for (const piece of parsed.mainPieces) {
    if (!piece.exprLatex) {
      pieces.push({ raw: piece.raw, ok: false, message: '空片段' });
      continue;
    }
    const ev = evaluateSegmentLatex(
      piece.exprLatex,
      ctx.defs,
      ctx.results,
      ctx.options,
      localValues
    );
    if (ev.ok && ev.value !== undefined) {
      const rec = { value: ev.value, unit: piece.unit, raw: piece.raw };
      pieces.push({ raw: piece.raw, ok: true, value: ev.value, unit: piece.unit });
      okValues.push(rec);
      lastOk = rec;
    } else {
      pieces.push({
        raw: piece.raw,
        ok: false,
        pending: ev.pending,
        missingSymbols: ev.missingSymbols,
        message: ev.message,
      });
      if (ev.pending) {
        for (const sym of ev.missingSymbols ?? []) {
          if (!missingAll.includes(sym)) missingAll.push(sym);
        }
      } else {
        hasHardError = true;
        if (!firstHardError) firstHardError = ev.message ?? '计算错误';
      }
    }
  }

  if (!lastOk) {
    if (hasHardError) {
      return {
        ok: false,
        pending: false,
        missingSymbols: missingAll,
        warnings,
        error: firstHardError || '公式无法计算。',
        parsed,
        pieces,
      };
    }
    if (parsed.comparison) {
      const rightPre = evaluateSegmentLatex(
        parsed.comparison.rightPiece.exprLatex,
        ctx.defs,
        ctx.results,
        ctx.options,
        localValues
      );
      if (!rightPre.ok && rightPre.pending) {
        for (const sym of rightPre.missingSymbols ?? []) {
          if (!missingAll.includes(sym)) missingAll.push(sym);
        }
      }
    }
    if (missingAll.length > 0) {
      const names = missingAll.map(displaySymbol).join('、');
      return {
        ok: false,
        pending: true,
        missingSymbols: missingAll,
        warnings,
        error: `待定义：缺少符号 ${names}。补齐后会自动计算。`,
        parsed,
        pieces,
      };
    }
    return {
      ok: false,
      pending: false,
      missingSymbols: [],
      warnings,
      error: '没有可计算的数值段。',
      parsed,
      pieces,
    };
  }

  // 符号式缺符号但有数值段时，给出提示但仍使用数值段结果
  if (missingAll.length > 0) {
    warnings.push(
      `符号式中的 ${missingAll.map(displaySymbol).join('、')} 尚未定义，已采用后段数值结果。`
    );
  }

  // 等式链一致性检查
  if (okValues.length > 1) {
    const reference = lastOk;
    for (let i = 0; i < okValues.length - 1; i++) {
      const cur = okValues[i];
      let cmpValue = cur.value;
      if (cur.unit && reference.unit && cur.unit !== reference.unit) {
        const converted = convertUnitValue(cur.value, cur.unit, reference.unit);
        if (converted !== null) cmpValue = converted;
      }
      if (relativeDiff(cmpValue, reference.value) > 0.015) {
        const ratio =
          Math.max(Math.abs(cmpValue), Math.abs(reference.value)) /
          Math.max(1e-12, Math.min(Math.abs(cmpValue), Math.abs(reference.value)));
        const unitHint =
          ratio > 500 && ratio < 2000 ? '（相差约 1000 倍，请检查 N 与 kN 等单位换算）' : '';
        warnings.push(
          `等式链中前段数值 ${cmpValue} 与末段结果 ${reference.value} 不一致${unitHint}，已采用末段结果。`
        );
        break;
      }
    }
  }

  let finalValue = lastOk.value;
  let finalUnit = lastOk.unit ?? parsed.unit ?? (parsed.comparison ? undefined : ctx.unit);
  let comparisonEval: LineComparisonEval | undefined;
  const assignmentMissing = [...missingAll];

  if (parsed.comparison) {
    const comp = parsed.comparison;
    const leftValue = lastOk.value;
    const leftUnit = lastOk.unit ?? parsed.unit;
    let rightValue: number | undefined;
    let rightUnit = comp.rightPiece.unit;
    let rightPending = false;
    const addMissing = (symbols?: string[]) => {
      for (const sym of symbols ?? []) {
        if (!assignmentMissing.includes(sym)) assignmentMissing.push(sym);
      }
    };

    const rightEval = evaluateSegmentLatex(
      comp.rightPiece.exprLatex,
      ctx.defs,
      ctx.results,
      ctx.options,
      localValues
    );
    if (rightEval.ok && rightEval.value !== undefined) {
      rightValue = rightEval.value;
      if (!rightUnit && comp.rightSymbol) {
        const refDef = ctx.defs.find((d) => d.name === comp.rightSymbol);
        const refRes = refDef ? ctx.results.get(refDef.id) : undefined;
        if (refRes?.unit) rightUnit = refRes.unit;
        else if (refDef?.unit.trim()) rightUnit = normalizeUnitDisplay(refDef.unit);
      }
    } else if (rightEval.pending) {
      rightPending = true;
      addMissing(rightEval.missingSymbols);
    }

    // 右侧表达式缺符号时，尝试用后续等式段（如 100εk=100、1.1[σ]=236）的数值判断
    let tailPieceUsed: LinePiece | undefined;
    if (rightValue === undefined && comp.rightTailPieces.length > 0) {
      for (const tail of comp.rightTailPieces) {
        const tailEval = evaluateSegmentLatex(
          tail.exprLatex,
          ctx.defs,
          ctx.results,
          ctx.options,
          localValues
        );
        if (tailEval.ok && tailEval.value !== undefined) {
          rightValue = tailEval.value;
          tailPieceUsed = tail;
          if (!rightUnit && tail.unit) rightUnit = tail.unit;
          warnings.push(
            `比较右值 ${comp.rightPiece.raw} 中的符号暂未定义，已采用后续等式结果 ${tail.raw} 判断。`
          );
          break;
        }
      }
    } else if (rightValue !== undefined && comp.rightTailPieces.length > 0) {
      const tail = comp.rightTailPieces[0];
      const tailEval = evaluateSegmentLatex(
        tail.exprLatex,
        ctx.defs,
        ctx.results,
        ctx.options,
        localValues
      );
      if (tailEval.ok && tailEval.value !== undefined) {
        let tailValue = tailEval.value;
        if (tail.unit && rightUnit && tail.unit !== rightUnit) {
          const converted = convertUnitValue(tailValue, tail.unit, rightUnit);
          if (converted !== null) tailValue = converted;
        }
        if (relativeDiff(tailValue, rightValue) > 0.015) {
          warnings.push(
            `比较右值 ${rightValue} 与后续等式值 ${tailValue} 略有差异，已采用右侧表达式结果。`
          );
        }
        if (!rightUnit && tail.unit) rightUnit = tail.unit;
      }
    }

    if (rightValue === undefined) {
      warnings.push(
        rightPending
          ? `比较右值 ${comp.rightPiece.raw} 缺少符号，暂无法判断。`
          : `比较右值 ${comp.rightPiece.raw} 无法计算，暂无法判断。`
      );
    } else {
      let compareRight = rightValue;
      if (leftUnit && rightUnit && leftUnit !== rightUnit) {
        if (unitsCompatible(leftUnit, rightUnit)) {
          const converted = convertUnitValue(compareRight, rightUnit, leftUnit);
          if (converted !== null) compareRight = converted;
        } else {
          warnings.push(`比较两边的单位可能不一致（${leftUnit} 与 ${rightUnit}），已按数值直接比较。`);
        }
      }
      if (tailPieceUsed && !finalUnit && tailPieceUsed.unit) finalUnit = tailPieceUsed.unit;
      comparisonEval = {
        op: comp.op,
        opSymbol: comp.opSymbol,
        satisfied: opSatisfied(comp.op, leftValue, compareRight),
        leftValue,
        rightValue: compareRight,
        rightUnit: leftUnit ?? rightUnit,
      };
      if (!finalUnit) finalUnit = leftUnit ?? rightUnit;
    }
  }

  const unitDisplay = finalUnit ? normalizeUnitDisplay(finalUnit) : undefined;
  const decimals = ctx.options.decimals;
  const formattedValue = formatNumber(finalValue, {
    decimals,
    useThousands: ctx.options.useThousands,
    numberFormat: ctx.options.numberFormat,
  });
  const conclusion =
    parsed.note ??
    (comparisonEval ? (comparisonEval.satisfied ? '满足要求' : '不满足要求') : undefined);

  return {
    ok: true,
    pending: false,
    missingSymbols: assignmentMissing,
    warnings,
    parsed,
    value: finalValue,
    formattedValue,
    unit: unitDisplay,
    comparison: comparisonEval,
    conclusion,
    pieces,
  };
}

export interface ChainDisplay {
  displayLatex: string;
  suffix: string;
}

function substituteKnownVariables(
  expr: string,
  defs: VariableDef[],
  results: Map<string, VariableResult>
): string | null {
  let out = expr;
  let replacedAny = false;
  for (const def of defs) {
    const res = results.get(def.id);
    if (!res?.ok || res.value === undefined) continue;
    const r = replaceReferenceInLatex(out, def.name, formatStaticValue(res.value));
    if (r.count > 0) {
      out = r.latex;
      replacedAny = true;
    }
  }
  if (!replacedAny) return null;
  // 如果仍有变量名残留（如连写 EI 未拆分），则不展示不完整的代入式
  if (defs.some((d) => out.includes(d.name))) return null;
  return out;
}

/** 为等式链/比较变量生成 Word 展示：符号式 = 代入式 = 结果 单位 [关系符号 允许值] 结论 */
export function renderVariableChainDisplay(
  def: VariableDef,
  res: VariableResult,
  defs: VariableDef[],
  results: Map<string, VariableResult>
): ChainDisplay | null {
  if (!def.showChain && !def.comparison && !def.note) return null;
  if (!res.ok || res.formattedValue === undefined) return null;

  const label = def.labelLatex || variableNameToLatex(def.name);
  const parts: string[] = [`${label} = ${def.latex}`];
  const substituted = substituteKnownVariables(def.latex, defs, results);
  if (substituted && substituted !== def.latex) parts.push(substituted);
  const unitSuffix = res.unit ? unitTextLatex(res.unit) : '';
  parts.push(`${res.formattedValue}${unitSuffix}`);
  let displayLatex = parts.join(' = ');

  if (def.comparison && res.comparison) {
    const rightRaw = def.comparison.rightLatex.trim();
    displayLatex += ` ${res.comparison.opSymbol} ${rightRaw}`;
    const rightSplit = splitTrailingUnit(rightRaw);
    const rightSymbol = canonicalVariableLabel(rightSplit.exprLatex);
    if (rightSymbol) {
      const target = defs.find((d) => d.name === rightSymbol);
      const targetRes = target ? results.get(target.id) : undefined;
      if (targetRes?.ok && targetRes.formattedValue !== undefined) {
        displayLatex += ` = ${targetRes.formattedValue}${
          targetRes.unit ? unitTextLatex(targetRes.unit) : ''
        }`;
      }
    }
  }

  const conclusion = res.conclusion ?? def.note;
  const suffix = conclusion ? `  ${conclusion}` : '';
  return { displayLatex, suffix };
}

export interface LineDisplayPayload {
  displayLatex: string;
  suffix: string;
  summary: string;
}

function isLiteralResultPiece(piece: LinePiece | undefined, result: LineEvalResult): boolean {
  if (!piece || result.value === undefined) return false;
  const raw = piece.exprLatex.trim();
  if (!/^[+-]?(?:\d+(?:\.\d+)?|\.\d+)(?:[eE][+-]?\d+)?$/.test(raw)) return false;
  const literal = Number(raw);
  if (!Number.isFinite(literal)) return false;
  const scale = Math.max(1, Math.abs(literal), Math.abs(result.value));
  return Math.abs(literal - result.value) / scale <= 0.015;
}

function unitTextLatex(unit: string): string {
  return unit ? ` \\text{${unit}}` : '';
}

function resultTextOf(result: LineEvalResult): string {
  const val = result.formattedValue ?? (result.value !== undefined ? String(result.value) : '');
  return `${val}${unitTextLatex(result.unit ?? '')}`;
}

/** 生成用于界面预览 / 插入 Word 的整行展示（等式链保留完整形式，并确保结果可见） */
export function buildLineDisplay(parsed: ParsedFormulaLine, result: LineEvalResult): LineDisplayPayload {
  if (!result.ok || result.value === undefined) {
    return { displayLatex: parsed.exprLatex, suffix: '', summary: '' };
  }
  const unitSuffix = result.unit ? ` ${result.unit}` : '';
  const resultText = resultTextOf(result);

  if (parsed.hasChain || parsed.comparison) {
    const conclusionSuffix = result.conclusion ? `  ${result.conclusion}` : '';
    const label =
      parsed.labelLatex ?? (parsed.labelName ? variableNameToLatex(parsed.labelName) : undefined);
    const chainParts: string[] = [];
    if (label) chainParts.push(label);
    for (const piece of parsed.mainPieces) {
      const raw = piece.raw.trim();
      if (raw) chainParts.push(raw);
    }
    const lastMain = parsed.mainPieces[parsed.mainPieces.length - 1];
    const hasLiteralResult = isLiteralResultPiece(lastMain, result);
    if (!hasLiteralResult) {
      // 例：R_a=1/KQ_uk=1/2×1147.6（后段仍是算式 / 前段缺变量）→ 自动补上计算结果
      chainParts.push(resultText);
    }

    let displayLatex = chainParts.join(' = ');
    if (parsed.comparison) {
      const rightRaw = parsed.comparison.rightPiece.raw.trim() || parsed.comparison.rightPiece.exprLatex;
      let rightText = rightRaw;
      for (const tail of parsed.comparison.rightTailPieces) {
        if (tail.raw.trim()) rightText += ` = ${tail.raw.trim()}`;
      }
      displayLatex += ` ${parsed.comparison.opSymbol} ${rightText}`;
    }

    const summary = `${displayLatex}${conclusionSuffix}`;
    return { displayLatex, suffix: conclusionSuffix, summary };
  }

  const labelPart = parsed.labelLatex ? `${parsed.labelLatex} = ` : '';
  const suffix = ` = ${result.formattedValue ?? result.value}${unitSuffix}`;
  const displayLatex = parsed.labelName ? labelPart + parsed.exprLatex : parsed.exprLatex;
  return {
    displayLatex,
    suffix,
    summary: `${displayLatex}${suffix}`,
  };
}
