import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Check, Copy, CornerDownLeft, Delete, FilePlus2, History, Save } from 'lucide-react';
import { MathEditor } from './MathEditor';
import { SettingsPanel } from './SettingsPanel';
import { UnitSelect } from './UnitSelect';
import { VarLabel } from './VarLabel';
import { latexToPlainText } from '../lib/latexToMathjs';
import {
  buildLineDisplay,
  evaluateFormulaLine,
  parseFormulaLine,
  type LineEvalResult,
} from '../lib/formulaLine';
import { displaySymbol, type VariableDef, type VariableResult } from '../lib/variables';
import { toCalcOptions, type CalcSettings } from '../lib/settings';
import { buildOutputText, insertIntoWord } from '../lib/wordBridge';
import { QUICK_EXAMPLES, QUICK_SYMBOLS, type SymbolButton } from '../lib/symbols';
import {
  COMMON_FORMULAS,
  COMMON_FORMULA_CATEGORIES,
  filterCommonFormulas,
  type CommonFormula,
} from '../lib/commonFormulas';
import type { MathfieldLike } from '../types/mathlive';

interface QuickCalcProps {
  settings: CalcSettings;
  onSettingsChange: (next: CalcSettings) => void;
  variables: VariableDef[];
  resultsById: Map<string, VariableResult>;
  onSaveVariable: (input: {
    id?: string;
    name: string;
    description: string;
    latex: string;
    unit: string;
    decimals?: number | null;
  }) => { ok: boolean; message: string };
  onAssignVariables: (
    inputs: { name: string; valueLatex: string; unit: string }[]
  ) => { ok: boolean; message: string };
  onNotify: (kind: 'ok' | 'err' | 'idle', text: string) => void;
}

interface HistoryItem {
  id: string;
  sourceLatex: string;
  outputText: string;
}

function shortNumber(value: number): string {
  if (!Number.isFinite(value)) return String(value);
  return String(Number(value.toPrecision(6)));
}

export function QuickCalc({
  settings,
  onSettingsChange,
  variables,
  resultsById,
  onSaveVariable,
  onAssignVariables,
  onNotify,
}: QuickCalcProps) {
  const editorRef = useRef<MathfieldLike | null>(null);
  const [latex, setLatex] = useState<string>('\\frac{1.2\\times 25\\times 6^{2}}{8}');
  const [unit, setUnit] = useState<string>('kN·m');
  const [result, setResult] = useState<LineEvalResult | null>(null);
  const [status, setStatus] = useState<{ kind: 'idle' | 'ok' | 'err'; text: string }>({
    kind: 'idle',
    text: '输入公式后点击“计算”，或在末尾输入 = 号。',
  });
  const [history, setHistory] = useState<HistoryItem[]>([]);
  const [copied, setCopied] = useState(false);
  const [saveName, setSaveName] = useState('');
  const [saveDesc, setSaveDesc] = useState('');
  const [assignments, setAssignments] = useState<
    Record<string, { value: string; unit: string }>
  >({});
  const [assignError, setAssignError] = useState('');
  const recalcAfterAssignRef = useRef(false);
  const [formulaCategory, setFormulaCategory] = useState('');
  const [formulaQuery, setFormulaQuery] = useState('');
  const [selectedCommonId, setSelectedCommonId] = useState('');

  const filteredCommonFormulas = useMemo(
    () => filterCommonFormulas(formulaCategory, formulaQuery),
    [formulaCategory, formulaQuery]
  );
  const selectedCommonFormula = useMemo(
    () => COMMON_FORMULAS.find((f) => f.id === selectedCommonId) ?? null,
    [selectedCommonId]
  );
  const formulaCategoryCounts = useMemo(() => {
    const counts: Record<string, number> = {};
    for (const f of COMMON_FORMULAS) {
      counts[f.category] = (counts[f.category] ?? 0) + 1;
    }
    return counts;
  }, []);

  const missingSymbols = useMemo(() => {
    const raw = result?.missingSymbols ?? [];
    const seen = new Set<string>();
    const out: string[] = [];
    for (const sym of raw) {
      if (sym === 'SUM_SERIES_') continue;
      if (variables.some((v) => v.name === sym)) continue;
      if (seen.has(sym)) continue;
      seen.add(sym);
      out.push(sym);
    }
    return out;
  }, [result, variables]);
  const missingKey = missingSymbols.join('|');

  useEffect(() => {
    setAssignments((prev) => {
      let changed = false;
      const next = { ...prev };
      for (const sym of missingSymbols) {
        if (!next[sym]) {
          next[sym] = { value: '', unit: '' };
          changed = true;
        }
      }
      return changed ? next : prev;
    });
    setAssignError('');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [missingKey]);

  useEffect(() => {
    if (!recalcAfterAssignRef.current) return;
    recalcAfterAssignRef.current = false;
    const updated = evaluateFormulaLine(latex, {
      defs: variables,
      results: resultsById,
      options: toCalcOptions(settings),
      unit,
    });
    setResult(updated);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [variables, resultsById]);

  const runCalculate = useCallback(() => {
    const parsed = parseFormulaLine(latex);
    const evaluation = evaluateFormulaLine(latex, {
      defs: variables,
      results: resultsById,
      options: toCalcOptions(settings),
      unit,
    });
    setResult(evaluation);

    let saveFailedMessage: string | null = null;
    let savedNote = '';
    let savedMessage = '';
    if (!evaluation.ok && !(evaluation.pending && parsed.labelName)) {
      setStatus({ kind: 'err', text: evaluation.error ?? '无法计算' });
      return;
    }

    if (parsed.labelName) {
      const existing = variables.find((v) => v.name === parsed.labelName);
      const effectiveUnit =
        evaluation.unit ?? (parsed.comparison ? '' : unit);
      const saveRes = onSaveVariable({
        id: existing?.id,
        name: parsed.labelName,
        description: existing?.description ?? '',
        unit: effectiveUnit,
        latex,
        decimals: existing?.decimals ?? null,
      });
      if (saveRes.ok) {
        savedNote = `已识别变量 ${parsed.labelName} 并${existing ? '更新' : '保存'}到变量库；`;
        savedMessage = saveRes.message;
        onNotify('ok', saveRes.message);
      } else {
        saveFailedMessage = saveRes.message;
        onNotify('err', saveRes.message);
      }
    }

    if (!evaluation.ok) {
      const text = saveFailedMessage ?? (savedMessage || savedNote) ?? evaluation.error ?? '无法计算';
      setStatus({ kind: saveFailedMessage ? 'err' : 'idle', text });
      return;
    }

    const valueText = `${evaluation.formattedValue}${
      evaluation.unit ? ` ${evaluation.unit}` : ''
    }${
      evaluation.comparison
        ? `，${evaluation.conclusion ?? (evaluation.comparison.satisfied ? '满足要求' : '不满足要求')}`
        : ''
    }`;
    const warnNote = evaluation.warnings.length > 0 ? `（提示：${evaluation.warnings[0]}）` : '';
    setStatus({
      kind: saveFailedMessage ? 'err' : 'ok',
      text: saveFailedMessage
        ? `计算结果：${valueText}，但变量保存失败：${saveFailedMessage}`
        : `${savedNote}计算结果：${valueText}${warnNote}`,
    });

    const display = buildLineDisplay(evaluation.parsed, evaluation);
    setHistory((prev) => [
      {
        id: `${Date.now()}-${Math.random().toString(16).slice(2, 6)}`,
        sourceLatex: latex,
        outputText: display.summary,
      },
      ...prev.slice(0, 14),
    ]);
  }, [latex, variables, resultsById, settings, unit, onSaveVariable, onNotify]);

  useEffect(() => {
    if (result) {
      const source = result.parsed.raw;
      if (!source) return;
      const updated = evaluateFormulaLine(source, {
        defs: variables,
        results: resultsById,
        options: toCalcOptions(settings),
        unit,
      });
      setResult(updated);
    }
    // 仅在显示/计算设置变化时重算
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    settings.decimals,
    settings.useThousands,
    settings.angleMode,
    settings.numberFormat,
    settings.calcPrecision,
  ]);

  const handleInsertSymbol = (item: SymbolButton) => {
    const mf = editorRef.current;
    if (mf) {
      mf.insert(item.latex, { focus: true, feedback: true });
      setLatex(mf.value);
    } else {
      setLatex((prev) => `${prev}${item.latex}`);
    }
  };

  const handleInsertVariableRef = (name: string) => {
    const mf = editorRef.current;
    if (mf) {
      mf.insert(name, { focus: true, feedback: true });
      setLatex(mf.value);
    } else {
      setLatex((prev) => `${prev}${name}`);
    }
  };

  const handleSelectCommonFormula = (formula: CommonFormula) => {
    setSelectedCommonId(formula.id);
    setLatex(formula.latex);
    setUnit(formula.unit);
    setResult(null);
    setAssignError('');
    setStatus({
      kind: 'idle',
      text: `已插入常用公式「${formula.name}」，点击“= 计算”查看结果或按提示补充变量。`,
    });
    editorRef.current?.focus();
  };

  const handleClear = () => {
    setLatex('');
    setResult(null);
    setAssignError('');
    setStatus({ kind: 'idle', text: '已清空，请输入新的公式。' });
    editorRef.current?.focus();
  };

  const handleApplyAssignments = () => {
    if (missingSymbols.length === 0) return;
    const inputs = missingSymbols.map((sym) => ({
      name: sym,
      valueLatex: assignments[sym]?.value ?? '',
      unit: assignments[sym]?.unit ?? '',
    }));
    const empty = inputs.find((item) => !item.valueLatex.trim());
    if (empty) {
      const msg = `请填写变量 ${displaySymbol(empty.name)} 的数值。`;
      setAssignError(msg);
      setStatus({ kind: 'err', text: msg });
      return;
    }
    const res = onAssignVariables(inputs);
    if (!res.ok) {
      setAssignError(res.message);
      setStatus({ kind: 'err', text: res.message });
      onNotify('err', res.message);
      return;
    }
    setAssignError('');
    setStatus({ kind: 'ok', text: res.message });
    onNotify('ok', res.message);
    recalcAfterAssignRef.current = true;
  };

  const evaluateCurrent = (): LineEvalResult => {
    return evaluateFormulaLine(latex, {
      defs: variables,
      results: resultsById,
      options: toCalcOptions(settings),
      unit,
    });
  };

  const handleInsertToWord = async () => {
    const active = evaluateCurrent();
    setResult(active);
    if (!active.ok) {
      setStatus({ kind: 'err', text: active.error ?? '无法计算' });
      return;
    }
    const display = buildLineDisplay(active.parsed, active);
    const res = await insertIntoWord({
      displayLatex: display.displayLatex,
      formattedValue: active.formattedValue ?? '',
      unit: active.unit ?? '',
      mode: settings.insertMode,
      suffixText: display.suffix,
    });
    setStatus({ kind: res.ok ? 'ok' : 'err', text: res.message });
  };

  const handleCopyPlain = async () => {
    if (!result?.ok) return;
    const display = buildLineDisplay(result.parsed, result);
    const text = buildOutputText({
      displayLatex: display.displayLatex,
      formattedValue: result.formattedValue ?? '',
      unit: result.unit ?? '',
      mode: settings.insertMode,
      suffixText: display.suffix,
    });
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      setStatus({ kind: 'err', text: '复制失败，请手动选中结果复制。' });
    }
  };

  const handleSaveAsVariable = () => {
    const parsed = parseFormulaLine(latex);
    const effectiveName = saveName.trim() ? saveName : parsed.labelName ?? '';
    const effectiveUnit =
      result?.unit ?? (parsed.comparison ? '' : unit);
    const res = onSaveVariable({
      name: effectiveName,
      description: saveDesc,
      latex,
      unit: effectiveUnit,
    });
    setStatus({ kind: res.ok ? 'ok' : 'err', text: res.message });
    onNotify(res.ok ? 'ok' : 'err', res.message);
    if (res.ok) {
      setSaveName('');
      setSaveDesc('');
    }
  };

  const previewPayload = result?.ok ? buildLineDisplay(result.parsed, result) : null;
  const previewText = previewPayload
    ? `${latexToPlainText(previewPayload.displayLatex)}${previewPayload.suffix}`
    : '';

  const assignmentPanel =
    missingSymbols.length > 0 ? (
      <section className="panel assign-panel">
        <div className="panel-title-row">
          <span className="panel-title">未定义变量赋值</span>
          <span className="assign-count">{missingSymbols.length} 个</span>
        </div>
        <div className="assign-list">
          {missingSymbols.map((sym) => {
            const entry = assignments[sym] ?? { value: '', unit: '' };
            return (
              <div className="assign-item" key={sym}>
                <span className="assign-name">
                  <VarLabel name={sym} /> =
                </span>
                <input
                  className="assign-value-input"
                  type="text"
                  inputMode="decimal"
                  value={entry.value}
                  placeholder="数值"
                  onChange={(e) => {
                    setAssignError('');
                    setAssignments((prev) => ({
                      ...prev,
                      [sym]: {
                        ...(prev[sym] ?? { value: '', unit: '' }),
                        value: e.target.value,
                      },
                    }));
                  }}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      handleApplyAssignments();
                    }
                  }}
                />
                <div className="assign-unit">
                  <UnitSelect
                    value={entry.unit}
                    onChange={(nextUnit) => {
                      setAssignError('');
                      setAssignments((prev) => ({
                        ...prev,
                        [sym]: {
                          ...(prev[sym] ?? { value: '', unit: '' }),
                          unit: nextUnit,
                        },
                      }));
                    }}
                  />
                </div>
              </div>
            );
          })}
        </div>
        {assignError && <div className="assign-error">{assignError}</div>}
        <button
          type="button"
          className="primary-btn full-width assign-apply-btn"
          onClick={handleApplyAssignments}
        >
          <Check size={14} />
          赋值并计算
        </button>
        <p className="assign-hint-text">赋值后自动存入变量库，并立即按新值重新计算本公式。</p>
      </section>
    ) : null;

  const resultPanel = (
    <section className={`panel result-panel${missingSymbols.length > 0 ? ' compact' : ''}`}>
      <div className="panel-title-row">
        <span className="panel-title">计算结果</span>
        {result?.ok && (
          <button type="button" className="ghost-btn" onClick={handleCopyPlain}>
            {copied ? <Check size={13} /> : <Copy size={13} />}
            {copied ? '已复制' : '复制'}
          </button>
        )}
      </div>

      {result?.ok ? (
        <div className="result-box ok">
          <div className="result-value">
            {result.formattedValue}
            {result.unit && <span className="result-unit">{result.unit}</span>}
            {result.comparison && (
              <span
                className={`status-badge ${result.comparison.satisfied ? 'pass' : 'fail'}`}
                style={{ marginLeft: 8, verticalAlign: 4 }}
              >
                {result.comparison.satisfied ? '满足要求' : '不满足要求'}
              </span>
            )}
          </div>
          {result.comparison && (
            <div className="result-compare">
              判定：{shortNumber(result.comparison.leftValue)} {result.comparison.opSymbol}{' '}
              {shortNumber(result.comparison.rightValue)}
              {result.comparison.rightUnit ? ` ${result.comparison.rightUnit}` : ''} →{' '}
              {result.comparison.satisfied ? '满足' : '不满足'}
            </div>
          )}
          <div className="result-preview">{previewText}</div>
          {result.warnings.length > 0 && (
            <div className="result-warnings">
              {result.warnings.map((w, i) => (
                <div key={i}>提示：{w}</div>
              ))}
            </div>
          )}
        </div>
      ) : (
        <div className={`result-box ${status.kind === 'err' ? 'err' : 'empty'}`}>
          {status.text}
        </div>
      )}
    </section>
  );

  return (
    <>
      <section className="panel">
        <div className="panel-title-row">
          <span className="panel-title">常用符号</span>
          <div className="example-row">
            {QUICK_EXAMPLES.map((ex) => (
              <button
                key={ex.name}
                type="button"
                className="chip-btn"
                onClick={() => {
                  setLatex(ex.latex);
                  setUnit(ex.unit);
                  setResult(null);
                  setStatus({ kind: 'idle', text: `已载入示例：${ex.name}，点击“计算”查看结果。` });
                }}
              >
                {ex.name}
              </button>
            ))}
          </div>
        </div>
        <div className="symbol-grid">
          {QUICK_SYMBOLS.map((item) => (
            <button
              key={item.label}
              type="button"
              className="symbol-btn"
              title={item.title}
              onClick={() => handleInsertSymbol(item)}
            >
              {item.label}
            </button>
          ))}
        </div>
      </section>

      <section className="panel common-formula-panel">
        <div className="panel-title-row">
          <span className="panel-title">常用工程公式（Top 40）</span>
          <span className="common-formula-total">
            {filteredCommonFormulas.length} / {COMMON_FORMULAS.length} 条
          </span>
        </div>
        <div className="common-formula-filters">
          <select
            aria-label="公式分类"
            value={formulaCategory}
            onChange={(e) => setFormulaCategory(e.target.value)}
          >
            <option value="">全部类别</option>
            {COMMON_FORMULA_CATEGORIES.map((cat) => (
              <option key={cat} value={cat}>
                {cat}（{formulaCategoryCounts[cat] ?? 0}）
              </option>
            ))}
          </select>
          <input
            type="search"
            value={formulaQuery}
            placeholder="搜索公式 / 变量 / 规范"
            aria-label="搜索常用公式"
            onChange={(e) => setFormulaQuery(e.target.value)}
          />
        </div>
        <div className="common-formula-list" role="listbox" aria-label="常用公式列表">
          {filteredCommonFormulas.length === 0 ? (
            <div className="common-formula-empty">没有匹配的公式，请换个关键词或类别。</div>
          ) : (
            filteredCommonFormulas.map((formula) => (
              <button
                key={formula.id}
                type="button"
                role="option"
                aria-selected={selectedCommonId === formula.id}
                className={`common-formula-item${selectedCommonId === formula.id ? ' active' : ''}`}
                title={formula.formulaText}
                onClick={() => handleSelectCommonFormula(formula)}
              >
                <span className="common-formula-rank">{formula.rank}</span>
                <span className="common-formula-main">
                  <span className="common-formula-name">{formula.name}</span>
                  <span className="common-formula-cat">{formula.category}</span>
                </span>
              </button>
            ))
          )}
        </div>
        {selectedCommonFormula && (
          <div className="common-formula-detail">
            <div className="common-formula-detail-head">
              <strong>{selectedCommonFormula.name}</strong>
              <span className="common-formula-freq">
                约 {selectedCommonFormula.frequencyDocs} 份计算书使用
              </span>
            </div>
            <div className="common-formula-formula">{selectedCommonFormula.formulaText}</div>
            <div className="common-formula-meta">
              <b>规范：</b>
              {selectedCommonFormula.standard} {selectedCommonFormula.clause}
            </div>
            <div className="common-formula-meta">
              <b>变量：</b>
              {selectedCommonFormula.variables}
            </div>
            {selectedCommonFormula.notes && (
              <div className="common-formula-meta">
                <b>说明：</b>
                {selectedCommonFormula.notes}
              </div>
            )}
            <div className="common-formula-detail-actions">
              <button
                type="button"
                className="mini-btn primary"
                onClick={() => handleSelectCommonFormula(selectedCommonFormula)}
              >
                再次插入公式
              </button>
              <span className="common-formula-unit-hint">
                默认单位：{selectedCommonFormula.unit || '无量纲 / 不填'}
              </span>
            </div>
          </div>
        )}
        <p className="hint-text">
          点选公式会直接填入下方输入框并设置默认单位；点“= 计算”后，缺少的变量会出现在“未定义变量赋值”窗口里。
        </p>
      </section>

      <section className="panel">
        <div className="panel-title-row">
          <span className="panel-title">公式输入（类似 MathType）</span>
          <button type="button" className="ghost-btn" onClick={handleClear}>
            <Delete size={13} />
            清空
          </button>
        </div>

        <div className="editor-wrap">
          <MathEditor
            value={latex}
            onChange={setLatex}
            onEqualsEntered={runCalculate}
            onSubmit={runCalculate}
            editorRef={editorRef}
          />
        </div>

        {variables.length > 0 && (
          <div className="var-chips-row">
            <span className="var-chips-label">可用变量（点一下插入）：</span>
            {variables.map((v) => {
              const r = resultsById.get(v.id);
              return (
                <button
                  key={v.id}
                  type="button"
                  className={`var-chip ${r?.ok ? '' : 'var-chip-error'}`}
                  title={r?.ok ? `${v.name} = ${r.formattedValue}` : r?.error}
                  onClick={() => handleInsertVariableRef(v.name)}
                >
                  <VarLabel name={v.name} />
                  {r?.ok ? ` = ${r.formattedValue}` : r?.pending ? ' (待定义)' : ' (有误)'}
                </button>
              );
            })}
          </div>
        )}

        <p className="hint-text">
          支持整行写法：<code>I = bh³/12 = … = 48.6 cm⁴</code>、<code>σ = … &lt; [σ] = 15 MPa</code>；
          公式前写变量名会自动存入变量库。输入 <code>=</code> 或按 <kbd>Enter</kbd> 计算。
        </p>

        <div className="action-row">
          <button type="button" className="primary-btn" onClick={runCalculate}>
            <CornerDownLeft size={15} />
            = 计算
          </button>
          <button type="button" className="secondary-btn" onClick={handleInsertToWord}>
            <FilePlus2 size={15} />
            插入 Word
          </button>
        </div>
      </section>

      {missingSymbols.length > 0 ? (
        <div className="calc-bottom-grid">
          {assignmentPanel}
          {resultPanel}
        </div>
      ) : (
        resultPanel
      )}

      <section className="panel">
        <span className="panel-title">保存为变量（后续可联动）</span>
        <div className="save-var-grid">
          <input
            type="text"
            value={saveName}
            placeholder="变量名，如 A1 / M_max / x_1"
            onChange={(e) => setSaveName(e.target.value)}
          />
          <input
            type="text"
            value={saveDesc}
            placeholder="中文说明（可选）"
            onChange={(e) => setSaveDesc(e.target.value)}
          />
        </div>
        <button type="button" className="secondary-btn full-width" onClick={handleSaveAsVariable}>
          <Save size={15} />
          存为变量
        </button>
        <p className="hint-text">
          保存后到“变量库”可看到它；其他公式里输入变量名就能引用，上游改变时结果自动跟着变。
          也可直接在公式前写变量名（如 <code>x_1 = …</code>、<code>σ = …</code>）自动识别入库。
        </p>
      </section>

      <section className="panel">
        <span className="panel-title">显示与插入设置</span>
        <SettingsPanel
          settings={settings}
          onChange={onSettingsChange}
          unit={unit}
          onUnitChange={setUnit}
        />
      </section>

      {history.length > 0 && (
        <section className="panel">
          <div className="panel-title-row">
            <span className="panel-title">
              <History size={13} style={{ verticalAlign: '-2px', marginRight: 4 }} />
              最近计算
            </span>
          </div>
          <ul className="history-list">
            {history.map((item) => (
              <li key={item.id}>
                <button
                  type="button"
                  className="history-item"
                  onClick={() => {
                    setLatex(item.sourceLatex);
                    setStatus({ kind: 'idle', text: '已恢复历史公式，可继续修改或重算。' });
                  }}
                >
                  <span className="history-text">
                    {settings.insertMode === 'latex'
                      ? item.outputText
                      : latexToPlainText(item.outputText)}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}
    </>
  );
}
