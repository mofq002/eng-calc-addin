import { useRef, useState, type ChangeEvent } from 'react';
import { FilePlus2, Pencil, Plus, Trash2, X } from 'lucide-react';
import { MathEditor } from './MathEditor';
import { SettingsPanel } from './SettingsPanel';
import { UnitSelect } from './UnitSelect';
import { latexToPlainText } from '../lib/latexToMathjs';
import type { CalcSettings } from '../lib/settings';
import { QUICK_SYMBOLS, type SymbolButton } from '../lib/symbols';
import type { ConstantDef, FormulaTemplateDef } from '../lib/library';
import type { VariableDef } from '../lib/variables';
import type { MathfieldLike } from '../types/mathlive';

interface LibraryPanelProps {
  settings: CalcSettings;
  onSettingsChange: (next: CalcSettings) => void;
  variables: VariableDef[];
  constants: ConstantDef[];
  formulaTemplates: FormulaTemplateDef[];
  inWord: boolean;
  onSaveConstant: (input: {
    id?: string;
    name: string;
    value: number;
    unit: string;
    description: string;
  }) => { ok: boolean; message: string };
  onDeleteConstant: (id: string) => { ok: boolean; message: string };
  onAddConstantToVariables: (id: string) => { ok: boolean; message: string };
  onSaveFormulaTemplate: (input: {
    id?: string;
    name: string;
    latex: string;
    unit: string;
    description: string;
    defaultName: string;
  }) => { ok: boolean; message: string };
  onDeleteFormulaTemplate: (id: string) => { ok: boolean; message: string };
  onApplyFormulaTemplate: (id: string) => { ok: boolean; message: string };
  onLoadLibrarySeeds: () => { ok: boolean; message: string };
  onExportBackup: () => Promise<{ ok: boolean; message: string }> | { ok: boolean; message: string };
  onImportBackup: (text: string) => Promise<{ ok: boolean; message: string }> | { ok: boolean; message: string };
  onSaveToWord: () => Promise<{ ok: boolean; message: string }>;
  onNotify: (kind: 'ok' | 'err' | 'idle', text: string) => void;
}

export function LibraryPanel({
  settings,
  onSettingsChange,
  variables,
  constants,
  formulaTemplates,
  inWord,
  onSaveConstant,
  onDeleteConstant,
  onAddConstantToVariables,
  onSaveFormulaTemplate,
  onDeleteFormulaTemplate,
  onApplyFormulaTemplate,
  onLoadLibrarySeeds,
  onExportBackup,
  onImportBackup,
  onSaveToWord,
  onNotify,
}: LibraryPanelProps) {
  const tplEditorRef = useRef<MathfieldLike | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [constFormOpen, setConstFormOpen] = useState(false);
  const [editingConstId, setEditingConstId] = useState<string | null>(null);
  const [cName, setCName] = useState('');
  const [cValue, setCValue] = useState('');
  const [cUnit, setCUnit] = useState('');
  const [cDesc, setCDesc] = useState('');
  const [constMsg, setConstMsg] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);
  const [deleteConstId, setDeleteConstId] = useState<string | null>(null);

  const [tplFormOpen, setTplFormOpen] = useState(false);
  const [editingTplId, setEditingTplId] = useState<string | null>(null);
  const [tName, setTName] = useState('');
  const [tDefaultName, setTDefaultName] = useState('');
  const [tUnit, setTUnit] = useState('');
  const [tDesc, setTDesc] = useState('');
  const [tLatex, setTLatex] = useState('');
  const [tplMsg, setTplMsg] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);
  const [deleteTplId, setDeleteTplId] = useState<string | null>(null);

  const scrollTop = () => setTimeout(() => window.scrollTo({ top: 0, behavior: 'smooth' }), 0);

  const openCreateConstant = () => {
    setEditingConstId(null);
    setCName('');
    setCValue('');
    setCUnit('');
    setCDesc('');
    setConstMsg(null);
    setConstFormOpen(true);
    scrollTop();
  };

  const openEditConstant = (c: ConstantDef) => {
    setEditingConstId(c.id);
    setCName(c.name);
    setCValue(String(c.value));
    setCUnit(c.unit);
    setCDesc(c.description);
    setConstMsg(null);
    setConstFormOpen(true);
    setDeleteConstId(null);
    scrollTop();
  };

  const closeConstantForm = () => {
    setConstFormOpen(false);
    setEditingConstId(null);
    setConstMsg(null);
  };

  const handleSaveConstant = () => {
    const rawValue = cValue.trim();
    const value = Number(rawValue);
    if (!rawValue || !Number.isFinite(value)) {
      setConstMsg({ kind: 'err', text: '请填写有效的数值（例如 14.3）。' });
      return;
    }
    const res = onSaveConstant({
      id: editingConstId ?? undefined,
      name: cName,
      value,
      unit: cUnit,
      description: cDesc,
    });
    setConstMsg({ kind: res.ok ? 'ok' : 'err', text: res.message });
    if (res.ok) {
      onNotify('ok', res.message);
      closeConstantForm();
    }
  };

  const handleAddConstant = (c: ConstantDef) => {
    const out = onAddConstantToVariables(c.id);
    onNotify(out.ok ? 'ok' : 'err', out.message);
  };

  const handleConfirmDeleteConstant = (c: ConstantDef) => {
    const out = onDeleteConstant(c.id);
    onNotify(out.ok ? 'ok' : 'err', out.message);
    if (out.ok) setDeleteConstId(null);
  };

  const openCreateTemplate = () => {
    setEditingTplId(null);
    setTName('');
    setTDefaultName('');
    setTUnit('');
    setTDesc('');
    setTLatex('');
    setTplMsg(null);
    setTplFormOpen(true);
    scrollTop();
  };

  const openEditTemplate = (tpl: FormulaTemplateDef) => {
    setEditingTplId(tpl.id);
    setTName(tpl.name);
    setTDefaultName(tpl.defaultName);
    setTUnit(tpl.unit);
    setTDesc(tpl.description);
    setTLatex(tpl.latex);
    setTplMsg(null);
    setTplFormOpen(true);
    setDeleteTplId(null);
    scrollTop();
  };

  const closeTemplateForm = () => {
    setTplFormOpen(false);
    setEditingTplId(null);
    setTplMsg(null);
  };

  const handleInsertSymbol = (item: SymbolButton) => {
    const mf = tplEditorRef.current;
    if (mf) {
      mf.insert(item.latex, { focus: true, feedback: true });
      setTLatex(mf.value);
    } else {
      setTLatex((prev) => `${prev}${item.latex}`);
    }
  };

  const handleInsertVarName = (varName: string) => {
    const mf = tplEditorRef.current;
    if (mf) {
      mf.insert(varName, { focus: true, feedback: true });
      setTLatex(mf.value);
    } else {
      setTLatex((prev) => `${prev}${varName}`);
    }
  };

  const handleSaveTemplate = () => {
    const res = onSaveFormulaTemplate({
      id: editingTplId ?? undefined,
      name: tName,
      latex: tLatex,
      unit: tUnit,
      description: tDesc,
      defaultName: tDefaultName,
    });
    setTplMsg({ kind: res.ok ? 'ok' : 'err', text: res.message });
    if (res.ok) {
      onNotify('ok', res.message);
      closeTemplateForm();
    }
  };

  const handleApplyTemplate = (tpl: FormulaTemplateDef) => {
    const out = onApplyFormulaTemplate(tpl.id);
    onNotify(out.ok ? 'ok' : 'err', out.message);
  };

  const handleConfirmDeleteTemplate = (tpl: FormulaTemplateDef) => {
    const out = onDeleteFormulaTemplate(tpl.id);
    onNotify(out.ok ? 'ok' : 'err', out.message);
    if (out.ok) setDeleteTplId(null);
  };

  const handleLoadSeeds = () => {
    const out = onLoadLibrarySeeds();
    onNotify(out.ok ? 'ok' : 'err', out.message);
  };

  const handleExport = async () => {
    const out = await onExportBackup();
    onNotify(out.ok ? 'ok' : 'err', out.message);
  };

  const handleImportFile = async (evt: ChangeEvent<HTMLInputElement>) => {
    const file = evt.target.files?.[0];
    evt.target.value = '';
    if (!file) return;
    try {
      const text = await file.text();
      const out = await onImportBackup(text);
      onNotify(out.ok ? 'ok' : 'err', out.message);
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      onNotify('err', `读取备份文件失败：${msg}`);
    }
  };

  const handleSaveWord = async () => {
    const out = await onSaveToWord();
    onNotify(out.ok ? 'ok' : 'err', out.message);
  };

  return (
    <>
      <section className="panel">
        <span className="panel-title">显示与联动设置</span>
        <SettingsPanel settings={settings} onChange={onSettingsChange} />
      </section>

      <section className="panel">
        <div className="panel-title-row">
          <span className="panel-title">工程常数库（可一键加入变量库）</span>
          <div className="ref-actions">
            <button type="button" className="chip-btn" onClick={handleLoadSeeds}>
              载入内置示例
            </button>
            <button type="button" className="chip-btn" onClick={openCreateConstant}>
              <Plus size={12} style={{ verticalAlign: '-2px' }} />
              新建常数
            </button>
          </div>
        </div>
        <p className="section-note">
          把常用的材料强度、弹性模量等存成常数预设，点“加入变量库”后就能在公式里直接引用。
        </p>

        {constFormOpen && (
          <div className="var-editor">
            <div className="var-editor-title">
              {editingConstId ? '编辑工程常数' : '新建工程常数'}
            </div>
            <div className="form-grid">
              <label className="field">
                <span>常数名（英文字母/数字/下划线）</span>
                <input
                  type="text"
                  value={cName}
                  placeholder="如 fc_C30"
                  onChange={(e) => setCName(e.target.value)}
                />
              </label>
              <label className="field">
                <span>数值</span>
                <input
                  type="number"
                  step="any"
                  value={cValue}
                  placeholder="如 14.3"
                  onChange={(e) => setCValue(e.target.value)}
                />
              </label>
              <label className="field">
                <span>单位</span>
                <UnitSelect value={cUnit} onChange={setCUnit} />
              </label>
              <label className="field">
                <span>中文说明（可选）</span>
                <input
                  type="text"
                  value={cDesc}
                  placeholder="如 混凝土轴心抗压强度"
                  onChange={(e) => setCDesc(e.target.value)}
                />
              </label>
            </div>
            {constMsg && <div className={`inline-msg ${constMsg.kind}`}>{constMsg.text}</div>}
            <div className="action-row">
              <button type="button" className="primary-btn" onClick={handleSaveConstant}>
                {editingConstId ? '保存修改' : '保存常数'}
              </button>
              <button type="button" className="secondary-btn" onClick={closeConstantForm}>
                取消
              </button>
            </div>
          </div>
        )}

        {constants.length === 0 && !constFormOpen && (
          <div className="empty-state">
            <div>还没有工程常数。</div>
            <div className="hint-text">点“载入内置示例”可加入 C30 混凝土、HRB400 钢筋等常用参数。</div>
          </div>
        )}

        <ul className="var-list">
          {constants.map((c) => (
            <li key={c.id} className="var-card">
              <div className="var-card-head">
                <div className="var-title-wrap">
                  <span className="var-name">{c.name}</span>
                  {c.description && <span className="var-desc">{c.description}</span>}
                </div>
                {c.unit.trim() && <span className="var-unit">{c.unit.trim()}</span>}
              </div>
              <div className="var-value-row">
                <span className="var-value">{c.value}</span>
                {c.unit.trim() && <span className="var-value-unit">{c.unit.trim()}</span>}
              </div>
              <div className="var-actions">
                <button
                  type="button"
                  className="mini-btn primary"
                  onClick={() => handleAddConstant(c)}
                >
                  <Plus size={12} />
                  加入变量库
                </button>
                <button type="button" className="mini-btn" onClick={() => openEditConstant(c)}>
                  <Pencil size={12} />
                  编辑
                </button>
                <button
                  type="button"
                  className="mini-btn danger"
                  onClick={() => setDeleteConstId(c.id)}
                >
                  <Trash2 size={12} />
                  删除
                </button>
              </div>
              {deleteConstId === c.id && (
                <div className="confirm-box">
                  <div>
                    删除工程常数 <b>{c.name}</b>？已加入变量库的变量不会受影响。
                  </div>
                  <div className="confirm-actions">
                    <button
                      type="button"
                      className="mini-btn danger"
                      onClick={() => handleConfirmDeleteConstant(c)}
                    >
                      确认删除
                    </button>
                    <button
                      type="button"
                      className="mini-btn"
                      onClick={() => setDeleteConstId(null)}
                    >
                      <X size={12} />
                      取消
                    </button>
                  </div>
                </div>
              )}
            </li>
          ))}
        </ul>
      </section>

      <section className="panel">
        <div className="panel-title-row">
          <span className="panel-title">公式模板库（可一键新建为变量）</span>
          <button type="button" className="chip-btn" onClick={openCreateTemplate}>
            <Plus size={12} style={{ verticalAlign: '-2px' }} />
            新建模板
          </button>
        </div>
        <p className="section-note">
          把常用算式存成模板，点“新建为变量”会自动按模板生成变量，之后即可参与联动计算。
        </p>

        {tplFormOpen && (
          <div className="var-editor">
            <div className="var-editor-title">
              {editingTplId ? '编辑公式模板' : '新建公式模板'}
            </div>
            <div className="form-grid">
              <label className="field">
                <span>模板名称</span>
                <input
                  type="text"
                  value={tName}
                  placeholder="如 圆面积模板"
                  onChange={(e) => setTName(e.target.value)}
                />
              </label>
              <label className="field">
                <span>默认变量名（可选）</span>
                <input
                  type="text"
                  value={tDefaultName}
                  placeholder="如 A_circle"
                  onChange={(e) => setTDefaultName(e.target.value)}
                />
              </label>
              <label className="field">
                <span>单位</span>
                <UnitSelect value={tUnit} onChange={setTUnit} />
              </label>
              <label className="field">
                <span>中文说明（可选）</span>
                <input
                  type="text"
                  value={tDesc}
                  placeholder="如 按直径计算圆面积"
                  onChange={(e) => setTDesc(e.target.value)}
                />
              </label>
            </div>

            <div className="field-label-line">公式（写等号右边部分）</div>
            <div className="editor-wrap">
              <MathEditor value={tLatex} onChange={setTLatex} editorRef={tplEditorRef} />
            </div>

            <details className="editor-details">
              <summary>常用符号 / 插入已有变量</summary>
              {variables.length > 0 && (
                <div className="var-chips-row">
                  <span className="var-chips-label">插入变量：</span>
                  {variables.map((v) => (
                    <button
                      key={v.id}
                      type="button"
                      className="var-chip"
                      onClick={() => handleInsertVarName(v.name)}
                    >
                      {v.name}
                    </button>
                  ))}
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

            {tplMsg && <div className={`inline-msg ${tplMsg.kind}`}>{tplMsg.text}</div>}

            <div className="action-row">
              <button type="button" className="primary-btn" onClick={handleSaveTemplate}>
                {editingTplId ? '保存修改' : '保存模板'}
              </button>
              <button type="button" className="secondary-btn" onClick={closeTemplateForm}>
                取消
              </button>
            </div>
          </div>
        )}

        {formulaTemplates.length === 0 && !tplFormOpen && (
          <div className="empty-state">
            <div>还没有公式模板。</div>
            <div className="hint-text">可把常用计算式存为模板，以后一键生成变量。</div>
          </div>
        )}

        <ul className="var-list">
          {formulaTemplates.map((tpl) => (
            <li key={tpl.id} className="var-card">
              <div className="var-card-head">
                <div className="var-title-wrap">
                  <span className="var-name">{tpl.name}</span>
                  {tpl.description && <span className="var-desc">{tpl.description}</span>}
                </div>
                {tpl.unit.trim() && <span className="var-unit">{tpl.unit.trim()}</span>}
              </div>
              <div className="var-formula">公式：{latexToPlainText(tpl.latex)}</div>
              {tpl.defaultName.trim() && (
                <div className="var-refs">
                  <span className="refs-label">默认变量名：{tpl.defaultName.trim()}</span>
                </div>
              )}
              <div className="var-actions">
                <button
                  type="button"
                  className="mini-btn primary"
                  onClick={() => handleApplyTemplate(tpl)}
                >
                  <FilePlus2 size={12} />
                  新建为变量
                </button>
                <button type="button" className="mini-btn" onClick={() => openEditTemplate(tpl)}>
                  <Pencil size={12} />
                  编辑
                </button>
                <button
                  type="button"
                  className="mini-btn danger"
                  onClick={() => setDeleteTplId(tpl.id)}
                >
                  <Trash2 size={12} />
                  删除
                </button>
              </div>
              {deleteTplId === tpl.id && (
                <div className="confirm-box">
                  <div>
                    删除公式模板 <b>{tpl.name}</b>？已创建的变量不会受影响。
                  </div>
                  <div className="confirm-actions">
                    <button
                      type="button"
                      className="mini-btn danger"
                      onClick={() => handleConfirmDeleteTemplate(tpl)}
                    >
                      确认删除
                    </button>
                    <button
                      type="button"
                      className="mini-btn"
                      onClick={() => setDeleteTplId(null)}
                    >
                      <X size={12} />
                      取消
                    </button>
                  </div>
                </div>
              )}
            </li>
          ))}
        </ul>
      </section>

      <section className="panel">
        <span className="panel-title">数据备份与文档保存</span>
        <p className="section-note">
          {inWord
            ? '当前在 Word 中：数据会自动保存到当前文档内部，换电脑或把文档发给别人打开也能保留。'
            : '当前是浏览器预览：数据保存在本机浏览器中；在 Word 中打开时会自动写入当前文档内部。'}
        </p>
        <div className="action-row">
          <button type="button" className="secondary-btn" onClick={() => void handleExport()}>
            导出全部数据（JSON）
          </button>
          <button
            type="button"
            className="secondary-btn"
            onClick={() => fileInputRef.current?.click()}
          >
            导入数据（JSON）
          </button>
          <input
            ref={fileInputRef}
            type="file"
            accept=".json,application/json"
            style={{ display: 'none' }}
            onChange={(e) => void handleImportFile(e)}
          />
        </div>
        {inWord && (
          <button
            type="button"
            className="secondary-btn full-width"
            onClick={() => void handleSaveWord()}
          >
            立即保存到当前 Word 文档
          </button>
        )}
        <p className="hint-text">
          导入会覆盖当前全部数据（变量、结论、正文模板、常数和设置），建议先导出备份。
        </p>
      </section>
    </>
  );
}
