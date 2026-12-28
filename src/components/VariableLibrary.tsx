import { useRef, useState } from 'react';
import { FilePlus2, Pencil, Plus, Trash2, X } from 'lucide-react';
import { MathEditor } from './MathEditor';
import { SettingsPanel } from './SettingsPanel';
import { UnitSelect } from './UnitSelect';
import { VarLabel } from './VarLabel';
import { latexToPlainText } from '../lib/latexToMathjs';
import { comparisonSymbol } from '../lib/formulaScan';
import type { CalcSettings } from '../lib/settings';
import { QUICK_SYMBOLS, type SymbolButton } from '../lib/symbols';
import { parseVariableDefinition, type VariableDef, type VariableResult } from '../lib/variables';
import type { MathfieldLike } from '../types/mathlive';

interface VariableLibraryProps {
  variables: VariableDef[];
  resultsById: Map<string, VariableResult>;
  settings: CalcSettings;
  onSettingsChange: (next: CalcSettings) => void;
  onSaveVariable: (input: {
    id?: string;
    name: string;
    description: string;
    unit: string;
    latex: string;
    decimals?: number | null;
  }) => { ok: boolean; message: string };
  onDeleteVariable: (id: string) => { ok: boolean; message: string };
  onInsertLinked: (variableId: string) => Promise<void>;
  onLoadDemo: () => { ok: boolean; message: string };
  onNotify: (kind: 'ok' | 'err' | 'idle', text: string) => void;
}

export function VariableLibrary({
  variables,
  resultsById,
  settings,
  onSettingsChange,
  onSaveVariable,
  onDeleteVariable,
  onInsertLinked,
  onLoadDemo,
  onNotify,
}: VariableLibraryProps) {
  const formEditorRef = useRef<MathfieldLike | null>(null);
  const [formOpen, setFormOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [unit, setUnit] = useState('');
  const [decimals, setDecimals] = useState<number | null>(null);
  const [formLatex, setFormLatex] = useState('');
  const [formMsg, setFormMsg] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);
  const [deleteConfirmId, setDeleteConfirmId] = useState<string | null>(null);

  const openCreate = () => {
    setEditingId(null);
    setName('');
    setDescription('');
    setUnit('');
    setDecimals(null);
    setFormLatex('');
    setFormMsg(null);
    setFormOpen(true);
    setTimeout(() => window.scrollTo({ top: 0, behavior: 'smooth' }), 0);
  };

  const openEdit = (def: VariableDef) => {
    setEditingId(def.id);
    setName(def.name);
    setDescription(def.description);
    setUnit(def.unit);
    setDecimals(typeof def.decimals === 'number' ? def.decimals : null);
    setFormLatex(def.latex);
    setFormMsg(null);
    setFormOpen(true);
    setDeleteConfirmId(null);
    setTimeout(() => window.scrollTo({ top: 0, behavior: 'smooth' }), 0);
  };

  const closeForm = () => {
    setFormOpen(false);
    setEditingId(null);
    setFormMsg(null);
  };

  const handleInsertSymbol = (item: SymbolButton) => {
    const mf = formEditorRef.current;
    if (mf) {
      mf.insert(item.latex, { focus: true, feedback: true });
      setFormLatex(mf.value);
    } else {
      setFormLatex((prev) => `${prev}${item.latex}`);
    }
  };

  const handleInsertVarName = (varName: string) => {
    const mf = formEditorRef.current;
    if (mf) {
      mf.insert(varName, { focus: true, feedback: true });
      setFormLatex(mf.value);
    } else {
      setFormLatex((prev) => `${prev}${varName}`);
    }
  };

  const handleSaveForm = () => {
    const definition = parseVariableDefinition(formLatex);
    const effectiveName = name.trim() ? name : definition?.name ?? '';
    const res = onSaveVariable({
      id: editingId ?? undefined,
      name: effectiveName,
      description,
      unit,
      latex: formLatex,
      decimals,
    });
    setFormMsg({ kind: res.ok ? 'ok' : 'err', text: res.message });
    if (res.ok) {
      onNotify('ok', res.message);
      closeForm();
    }
  };

  const handleDeleteClick = (def: VariableDef, res: VariableResult | undefined) => {
    const dependents = res?.dependentIds ?? [];
    if (dependents.length === 0) {
      const out = onDeleteVariable(def.id);
      onNotify(out.ok ? 'ok' : 'err', out.message);
    } else {
      setDeleteConfirmId(def.id);
    }
  };

  const handleConfirmDelete = (def: VariableDef) => {
    const out = onDeleteVariable(def.id);
    onNotify(out.ok ? 'ok' : 'err', out.message);
    if (out.ok) setDeleteConfirmId(null);
  };

  const handleDemo = () => {
    const out = onLoadDemo();
    onNotify(out.ok ? 'ok' : 'err', out.message);
  };

  const availableVarsForInsert = variables.filter((v) => v.id !== editingId);

  return (
    <>
      <section className="panel">
        <div className="panel-title-row">
          <span className="panel-title">变量库（自动联动）</span>
          <button type="button" className="chip-btn" onClick={openCreate}>
            <Plus size={12} style={{ verticalAlign: '-2px' }} />
            新建变量
          </button>
        </div>

        {formOpen && (
          <div className="var-editor">
            <div className="var-editor-title">
              {editingId ? `编辑变量 ${variables.find((v) => v.id === editingId)?.name ?? ''}` : '新建变量'}
            </div>
            <div className="form-grid">
              <label className="field">
                <span>变量名（字母/希腊字母/数字/下划线，支持下标如 x_1、σ）</span>
                <input
                  type="text"
                  value={name}
                  placeholder="如 A1、x_1、M_max、σ（留空可从公式前自动识别）"
                  onChange={(e) => setName(e.target.value)}
                />
              </label>
              <label className="field">
                <span>单位</span>
                <UnitSelect value={unit} onChange={setUnit} />
              </label>
              <label className="field">
                <span>小数位（可选）</span>
                <select
                  value={decimals === null ? '' : String(decimals)}
                  onChange={(e) =>
                    setDecimals(e.target.value === '' ? null : Number(e.target.value))
                  }
                >
                  <option value="">跟随全局设置</option>
                  {[0, 1, 2, 3, 4, 5, 6].map((n) => (
                    <option key={n} value={n}>
                      {n} 位
                    </option>
                  ))}
                </select>
              </label>
              <label className="field full-col">
                <span>中文说明（可选）</span>
                <input
                  type="text"
                  value={description}
                  placeholder="如 梁跨中弯矩"
                  onChange={(e) => setDescription(e.target.value)}
                />
              </label>
            </div>

            <div className="field-label-line">公式（写等号右边部分，引用变量直接写变量名；也可直接写 x = … 或 x_1 = … 定义变量）</div>
            <div className="editor-wrap">
              <MathEditor value={formLatex} onChange={setFormLatex} editorRef={formEditorRef} />
            </div>

            <details className="editor-details">
              <summary>常用符号 / 插入已有变量</summary>
              {availableVarsForInsert.length > 0 && (
                <div className="var-chips-row">
                  <span className="var-chips-label">插入变量：</span>
                  {availableVarsForInsert.map((v) => {
                    const r = resultsById.get(v.id);
                    return (
                      <button
                        key={v.id}
                        type="button"
                        className="var-chip"
                        title={r?.ok ? `${v.name} = ${r.formattedValue}` : undefined}
                        onClick={() => handleInsertVarName(v.name)}
                      >
                        {v.name}
                      </button>
                    );
                  })}
                </div>
              )}
              <div className="symbol-grid compact">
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
            </details>

            {formMsg && <div className={`inline-msg ${formMsg.kind}`}>{formMsg.text}</div>}

            <div className="action-row">
              <button type="button" className="primary-btn" onClick={handleSaveForm}>
                {editingId ? '保存修改' : '保存变量'}
              </button>
              <button type="button" className="secondary-btn" onClick={closeForm}>
                取消
              </button>
            </div>
          </div>
        )}

        {variables.length === 0 && !formOpen && (
          <div className="empty-state">
            <div>还没有变量。</div>
            <div className="hint-text">
              在“公式计算”里算完后点“存为变量”，或点下面按钮载入一组示例（B1 引用 A1）体验联动。
            </div>
            <button type="button" className="chip-btn" onClick={handleDemo}>
              载入示例变量（A1 → B1）
            </button>
          </div>
        )}

        <ul className="var-list">
          {variables.map((def) => {
            const res = resultsById.get(def.id);
            const refs = (res?.refs ?? [])
              .map((ref) => variables.find((v) => v.id === ref.variableId))
              .filter((v): v is VariableDef => Boolean(v));
            const dependents = (res?.dependentIds ?? [])
              .map((id) => variables.find((v) => v.id === id))
              .filter((v): v is VariableDef => Boolean(v));
            const dependentNames = dependents.map((v) => v.name).join('、');

            return (
              <li key={def.id} className="var-card">
                <div className="var-card-head">
                  <div className="var-title-wrap">
                    <VarLabel name={def.name} className="var-name" />
                    {def.description && <span className="var-desc">{def.description}</span>}
                  </div>
                  {def.unit.trim() && <span className="var-unit">{def.unit.trim()}</span>}
                </div>

                {res?.ok ? (
                  <>
                    <div className="var-value-row">
                      <span className="var-value">{res.formattedValue}</span>
                      {(res.unit || def.unit).trim() && (
                        <span className="var-value-unit">{(res.unit || def.unit).trim()}</span>
                      )}
                      {res.comparison && (
                        <span className={`status-badge ${res.comparison.satisfied ? 'pass' : 'fail'}`}>
                          {res.comparison.satisfied ? '满足' : '不满足'}
                        </span>
                      )}
                    </div>
                    {res.comparison && (
                      <div className="var-compare-line">
                        判定：{res.comparison.leftValue} {res.comparison.opSymbol}{' '}
                        {res.comparison.rightValue}
                        {res.comparison.rightUnit ? ` ${res.comparison.rightUnit}` : ''} →{' '}
                        {res.comparison.satisfied ? '满足' : '不满足'}
                      </div>
                    )}
                    {res.conclusion && <div className="var-conclusion">{res.conclusion}</div>}
                  </>
                ) : res?.pending ? (
                  <div className="var-pending">
                    <span className="status-badge err">待定义</span>{' '}
                    {(res.error ?? '').replace(/^待定义[:：]\s*/, '')}
                  </div>
                ) : (
                  <div className="var-error">{res?.error ?? '无法计算'}</div>
                )}

                <div className="var-formula">
                  公式：{latexToPlainText(def.latex)}
                  {def.comparison
                    ? ` ${comparisonSymbol(def.comparison.op)} ${latexToPlainText(
                        def.comparison.rightLatex
                      )}`
                    : ''}
                </div>
                {res?.warnings && res.warnings.length > 0 && (
                  <div className="var-warnings">{res.warnings.join('；')}</div>
                )}

                {(refs.length > 0 || dependents.length > 0) && (
                  <div className="var-refs">
                    {refs.length > 0 && (
                      <div>
                        <span className="refs-label">引用了：</span>
                        {refs.map((r) => {
                          const rr = resultsById.get(r.id);
                          return (
                            <span key={r.id} className="ref-chip">
                              <VarLabel name={r.name} />
                              {rr?.ok ? ` = ${rr.formattedValue}` : ''}
                            </span>
                          );
                        })}
                      </div>
                    )}
                    {dependents.length > 0 && (
                      <div>
                        <span className="refs-label">被引用：</span>
                        {dependents.map((d) => (
                          <span key={d.id} className="ref-chip ref-chip-dependent">
                            <VarLabel name={d.name} />
                          </span>
                        ))}
                      </div>
                    )}
                  </div>
                )}

                <div className="var-actions">
                  <button
                    type="button"
                    className="mini-btn primary"
                    disabled={!res?.ok}
                    title={res?.ok ? '在 Word 光标处插入会随变量变化的引用' : '当前变量计算有误，无法插入'}
                    onClick={() => void onInsertLinked(def.id)}
                  >
                    <FilePlus2 size={12} />
                    插入 Word（联动）
                  </button>
                  <button type="button" className="mini-btn" onClick={() => openEdit(def)}>
                    <Pencil size={12} />
                    编辑
                  </button>
                  <button
                    type="button"
                    className="mini-btn danger"
                    onClick={() => handleDeleteClick(def, res)}
                  >
                    <Trash2 size={12} />
                    删除
                  </button>
                </div>

                {deleteConfirmId === def.id && (
                  <div className="confirm-box">
                    <div>
                      {res?.ok ? (
                        <>
                          变量 <b>{def.name}</b> 正被 <b>{dependentNames}</b> 引用。删除后，这些公式里的{' '}
                          <b>{def.name}</b> 会自动替换为当前数值 <b>{res.formattedValue}</b>，并断开联动。
                        </>
                      ) : (
                        <>
                          变量 <b>{def.name}</b> 正被 <b>{dependentNames}</b> 引用，但它当前计算有误，无法自动替换为数值。请先修正计算，或到“引用管理”手动取消引用后再删除。
                        </>
                      )}
                    </div>
                    <div className="confirm-actions">
                      <button
                        type="button"
                        className="mini-btn danger"
                        disabled={!res?.ok}
                        onClick={() => handleConfirmDelete(def)}
                      >
                        确认删除并断开引用
                      </button>
                      <button
                        type="button"
                        className="mini-btn"
                        onClick={() => setDeleteConfirmId(null)}
                      >
                        <X size={12} />
                        取消
                      </button>
                    </div>
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      </section>

      <details className="panel settings-details">
        <summary>显示与计算设置</summary>
        <SettingsPanel settings={settings} onChange={onSettingsChange} />
      </details>
    </>
  );
}
