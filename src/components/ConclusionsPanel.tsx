import { useRef, useState } from 'react';
import { FilePlus2, Pencil, Plus, Trash2, X } from 'lucide-react';
import { MathEditor } from './MathEditor';
import { latexToPlainText } from '../lib/latexToMathjs';
import {
  evaluateConclusionRule,
  evaluateSentenceTemplate,
  renderConclusionText,
  renderSentenceText,
  type ConclusionResult,
  type ConclusionRule,
  type SentenceResult,
  type SentenceTemplate,
} from '../lib/conclusions';
import type { CalcSettings } from '../lib/settings';
import { toCalcOptions } from '../lib/settings';
import type { VariableDef, VariableResult } from '../lib/variables';
import type { MathfieldLike } from '../types/mathlive';

interface ConclusionsPanelProps {
  variables: VariableDef[];
  resultsById: Map<string, VariableResult>;
  settings: CalcSettings;
  conclusions: ConclusionRule[];
  conclusionResults: Map<string, ConclusionResult>;
  sentenceTemplates: SentenceTemplate[];
  sentenceResults: Map<string, SentenceResult>;
  onSaveConclusion: (input: {
    id?: string;
    name: string;
    conditionLatex: string;
    trueText: string;
    falseText: string;
  }) => { ok: boolean; message: string };
  onDeleteConclusion: (id: string) => { ok: boolean; message: string };
  onInsertConclusion: (id: string) => Promise<void>;
  onSaveSentenceTemplate: (input: {
    id?: string;
    name: string;
    template: string;
  }) => { ok: boolean; message: string };
  onDeleteSentenceTemplate: (id: string) => { ok: boolean; message: string };
  onInsertSentenceTemplate: (id: string) => Promise<void>;
  onNotify: (kind: 'ok' | 'err' | 'idle', text: string) => void;
}

const CONDITION_SYMBOLS: { label: string; title: string; latex: string }[] = [
  { label: '<', title: '小于', latex: '\\lt' },
  { label: '≤', title: '小于等于', latex: '\\le' },
  { label: '>', title: '大于', latex: '\\gt' },
  { label: '≥', title: '大于等于', latex: '\\ge' },
  { label: '=', title: '等于', latex: '=' },
  { label: '≠', title: '不等于', latex: '\\ne' },
];

export function ConclusionsPanel({
  variables,
  resultsById,
  settings,
  conclusions,
  conclusionResults,
  sentenceTemplates,
  sentenceResults,
  onSaveConclusion,
  onDeleteConclusion,
  onInsertConclusion,
  onSaveSentenceTemplate,
  onDeleteSentenceTemplate,
  onInsertSentenceTemplate,
  onNotify,
}: ConclusionsPanelProps) {
  const condEditorRef = useRef<MathfieldLike | null>(null);
  const trueTextareaRef = useRef<HTMLTextAreaElement | null>(null);
  const falseTextareaRef = useRef<HTMLTextAreaElement | null>(null);
  const tplTextareaRef = useRef<HTMLTextAreaElement | null>(null);
  const lastTextTargetRef = useRef<'true' | 'false'>('true');

  const [conclFormOpen, setConclFormOpen] = useState(false);
  const [editingConclId, setEditingConclId] = useState<string | null>(null);
  const [conclName, setConclName] = useState('');
  const [condLatex, setCondLatex] = useState('');
  const [trueText, setTrueText] = useState('');
  const [falseText, setFalseText] = useState('');
  const [conclFormMsg, setConclFormMsg] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);
  const [deleteConclId, setDeleteConclId] = useState<string | null>(null);

  const [tplFormOpen, setTplFormOpen] = useState(false);
  const [editingTplId, setEditingTplId] = useState<string | null>(null);
  const [tplName, setTplName] = useState('');
  const [tplText, setTplText] = useState('');
  const [tplFormMsg, setTplFormMsg] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);
  const [deleteTplId, setDeleteTplId] = useState<string | null>(null);

  const scrollTop = () => setTimeout(() => window.scrollTo({ top: 0, behavior: 'smooth' }), 0);

  const openCreateConclusion = () => {
    setEditingConclId(null);
    setConclName('');
    setCondLatex('');
    setTrueText('');
    setFalseText('');
    setConclFormMsg(null);
    setConclFormOpen(true);
    scrollTop();
  };

  const openEditConclusion = (rule: ConclusionRule) => {
    setEditingConclId(rule.id);
    setConclName(rule.name);
    setCondLatex(rule.conditionLatex);
    setTrueText(rule.trueText);
    setFalseText(rule.falseText);
    setConclFormMsg(null);
    setConclFormOpen(true);
    setDeleteConclId(null);
    scrollTop();
  };

  const closeConclusionForm = () => {
    setConclFormOpen(false);
    setEditingConclId(null);
    setConclFormMsg(null);
  };

  const handleInsertConditionSymbol = (latex: string) => {
    const mf = condEditorRef.current;
    if (mf) {
      mf.insert(latex, { focus: true, feedback: true });
      setCondLatex(mf.value);
    } else {
      setCondLatex((prev) => `${prev}${latex}`);
    }
  };

  const handleInsertCondVariable = (varName: string) => {
    const mf = condEditorRef.current;
    if (mf) {
      mf.insert(varName, { focus: true, feedback: true });
      setCondLatex(mf.value);
    } else {
      setCondLatex((prev) => `${prev}${varName}`);
    }
  };

  const insertPlaceholderIntoText = (varName: string) => {
    const placeholder = `{${varName}}`;
    const isFalse = lastTextTargetRef.current === 'false';
    const textarea = isFalse ? falseTextareaRef.current : trueTextareaRef.current;
    const current = isFalse ? falseText : trueText;
    const setValue = isFalse ? setFalseText : setTrueText;

    if (!textarea) {
      setValue(`${current}${placeholder}`);
      return;
    }
    const start = textarea.selectionStart ?? current.length;
    const end = textarea.selectionEnd ?? start;
    const next = `${current.slice(0, start)}${placeholder}${current.slice(end)}`;
    setValue(next);
    const cursorPos = start + placeholder.length;
    setTimeout(() => {
      textarea.focus();
      textarea.setSelectionRange(cursorPos, cursorPos);
    }, 0);
  };

  const handleSaveConclusion = () => {
    const res = onSaveConclusion({
      id: editingConclId ?? undefined,
      name: conclName,
      conditionLatex: condLatex,
      trueText,
      falseText,
    });
    setConclFormMsg({ kind: res.ok ? 'ok' : 'err', text: res.message });
    if (res.ok) {
      onNotify('ok', res.message);
      closeConclusionForm();
    }
  };

  const handleConfirmDeleteConclusion = (rule: ConclusionRule) => {
    const out = onDeleteConclusion(rule.id);
    onNotify(out.ok ? 'ok' : 'err', out.message);
    if (out.ok) setDeleteConclId(null);
  };

  const openCreateTemplate = () => {
    setEditingTplId(null);
    setTplName('');
    setTplText('');
    setTplFormMsg(null);
    setTplFormOpen(true);
    scrollTop();
  };

  const openEditTemplate = (tpl: SentenceTemplate) => {
    setEditingTplId(tpl.id);
    setTplName(tpl.name);
    setTplText(tpl.template);
    setTplFormMsg(null);
    setTplFormOpen(true);
    setDeleteTplId(null);
    scrollTop();
  };

  const closeTemplateForm = () => {
    setTplFormOpen(false);
    setEditingTplId(null);
    setTplFormMsg(null);
  };

  const handleInsertTemplatePlaceholder = (varName: string) => {
    const placeholder = `{${varName}}`;
    const textarea = tplTextareaRef.current;
    if (!textarea) {
      setTplText((prev) => `${prev}${placeholder}`);
      return;
    }
    const start = textarea.selectionStart ?? tplText.length;
    const end = textarea.selectionEnd ?? start;
    const next = `${tplText.slice(0, start)}${placeholder}${tplText.slice(end)}`;
    setTplText(next);
    const cursorPos = start + placeholder.length;
    setTimeout(() => {
      textarea.focus();
      textarea.setSelectionRange(cursorPos, cursorPos);
    }, 0);
  };

  const handleSaveTemplate = () => {
    const res = onSaveSentenceTemplate({
      id: editingTplId ?? undefined,
      name: tplName,
      template: tplText,
    });
    setTplFormMsg({ kind: res.ok ? 'ok' : 'err', text: res.message });
    if (res.ok) {
      onNotify('ok', res.message);
      closeTemplateForm();
    }
  };

  const handleConfirmDeleteTemplate = (tpl: SentenceTemplate) => {
    const out = onDeleteSentenceTemplate(tpl.id);
    onNotify(out.ok ? 'ok' : 'err', out.message);
    if (out.ok) setDeleteTplId(null);
  };

  let draftConclusion: ConclusionResult | null = null;
  if (conclFormOpen && condLatex.trim() && (trueText.trim() || falseText.trim())) {
    draftConclusion = evaluateConclusionRule(
      {
        id: 'draft',
        name: conclName.trim() || '当前结论',
        conditionLatex: condLatex,
        trueText: trueText.trim() ? trueText : '（满足时文字）',
        falseText: falseText.trim() ? falseText : '（不满足时文字）',
        createdAt: 0,
        updatedAt: 0,
      },
      variables,
      resultsById,
      toCalcOptions(settings)
    );
  }

  let draftTemplate: SentenceResult | null = null;
  if (tplFormOpen && tplText.trim()) {
    draftTemplate = evaluateSentenceTemplate(
      {
        id: 'draft',
        name: tplName.trim() || '当前模板',
        template: tplText,
        createdAt: 0,
        updatedAt: 0,
      },
      variables,
      resultsById
    );
  }

  return (
    <>
      <section className="panel">
        <div className="panel-title-row">
          <span className="panel-title">一、条件结论（自动判断）</span>
          <button type="button" className="chip-btn" onClick={openCreateConclusion}>
            <Plus size={12} style={{ verticalAlign: '-2px' }} />
            新建结论
          </button>
        </div>
        <p className="section-note">
          设置判断条件和满足/不满足时的文字，插入 Word 后会自动随变量变化刷新。文字里写 <b>{'{A1}'}</b> 或{' '}
          <b>【A1】</b> 会显示变量当前数值。
        </p>

        {conclFormOpen && (
          <div className="var-editor">
            <div className="var-editor-title">
              {editingConclId ? '编辑条件结论' : '新建条件结论'}
            </div>

            <label className="field">
              <span>结论名称</span>
              <input
                type="text"
                value={conclName}
                placeholder="如 承载力验算结论"
                onChange={(e) => setConclName(e.target.value)}
              />
            </label>

            <div className="field-label-line">判断条件（用比较符号连接，如 P &lt; A1、A1 × 1.2 ≤ 200）</div>
            <div className="editor-wrap">
              <MathEditor value={condLatex} onChange={setCondLatex} editorRef={condEditorRef} />
            </div>

            <div className="cond-symbol-row">
              <span className="var-chips-label">比较符号：</span>
              {CONDITION_SYMBOLS.map((sym) => (
                <button
                  key={sym.label}
                  type="button"
                  className="symbol-btn cond-symbol-btn"
                  title={sym.title}
                  onClick={() => handleInsertConditionSymbol(sym.latex)}
                >
                  {sym.label}
                </button>
              ))}
            </div>

            {variables.length > 0 && (
              <div className="var-chips-row">
                <span className="var-chips-label">插入变量到条件：</span>
                {variables.map((v) => (
                  <button
                    key={v.id}
                    type="button"
                    className="var-chip"
                    onClick={() => handleInsertCondVariable(v.name)}
                  >
                    {v.name}
                  </button>
                ))}
              </div>
            )}

            <label className="field">
              <span>满足条件时显示的文字</span>
              <textarea
                ref={trueTextareaRef}
                className="form-textarea"
                rows={2}
                value={trueText}
                placeholder="如：计算值 {A1} 小于允许值 {B1}，满足设计要求。"
                onFocus={() => {
                  lastTextTargetRef.current = 'true';
                }}
                onChange={(e) => setTrueText(e.target.value)}
              />
            </label>

            <label className="field">
              <span>不满足条件时显示的文字</span>
              <textarea
                ref={falseTextareaRef}
                className="form-textarea"
                rows={2}
                value={falseText}
                placeholder="如：计算值 {A1} 不小于允许值 {B1}，不满足设计要求，请复核。"
                onFocus={() => {
                  lastTextTargetRef.current = 'false';
                }}
                onChange={(e) => setFalseText(e.target.value)}
              />
            </label>

            {variables.length > 0 && (
              <div className="var-chips-row">
                <span className="var-chips-label">在文字里插入变量（会用到最后点过的文字框）：</span>
                {variables.map((v) => (
                  <button
                    key={v.id}
                    type="button"
                    className="var-chip"
                    title={`插入 {${v.name}}`}
                    onClick={() => insertPlaceholderIntoText(v.name)}
                  >
                    {`{${v.name}}`}
                  </button>
                ))}
              </div>
            )}

            {draftConclusion && (
              <div className={`draft-preview ${draftConclusion.ok ? (draftConclusion.passed ? 'pass' : 'fail') : 'err'}`}>
                <span className="draft-label">当前预览：</span>
                {draftConclusion.ok
                  ? `${draftConclusion.passed ? '条件满足' : '条件不满足'} → ${draftConclusion.text}`
                  : `条件无法计算：${draftConclusion.error ?? '请检查条件写法'}`}
              </div>
            )}

            {conclFormMsg && <div className={`inline-msg ${conclFormMsg.kind}`}>{conclFormMsg.text}</div>}

            <div className="action-row">
              <button type="button" className="primary-btn" onClick={handleSaveConclusion}>
                {editingConclId ? '保存修改' : '保存结论'}
              </button>
              <button type="button" className="secondary-btn" onClick={closeConclusionForm}>
                取消
              </button>
            </div>
          </div>
        )}

        {conclusions.length === 0 && !conclFormOpen && (
          <div className="empty-state">
            <div>还没有条件结论。</div>
            <div className="hint-text">
              例如：当 <b>荷载 P &lt; A1</b> 时显示“满足设计要求”，否则显示“不满足设计要求，请复核”。
            </div>
          </div>
        )}

        <ul className="var-list">
          {conclusions.map((rule) => {
            const res = conclusionResults.get(rule.id);
            return (
              <li key={rule.id} className="var-card">
                <div className="var-card-head">
                  <div className="var-title-wrap">
                    <span className="var-name">{rule.name}</span>
                  </div>
                  {res?.ok ? (
                    <span className={`status-badge ${res.passed ? 'pass' : 'fail'}`}>
                      {res.passed ? '满足' : '不满足'}
                    </span>
                  ) : (
                    <span className="status-badge err">有误</span>
                  )}
                </div>

                <div className="var-formula">
                  条件：{latexToPlainText(rule.conditionLatex)}
                </div>

                {res?.ok ? (
                  <div className={`conclusion-text ${res.passed ? 'pass' : 'fail'}`}>
                    {renderConclusionText(res)}
                  </div>
                ) : (
                  <div className="var-error">{res?.error ?? '无法计算'}</div>
                )}

                <div className="var-actions">
                  <button
                    type="button"
                    className="mini-btn primary"
                    disabled={!res?.ok}
                    title={res?.ok ? '把当前结论插入 Word，随变量变化自动刷新' : '当前结论无法生成，请先修正'}
                    onClick={() => void onInsertConclusion(rule.id)}
                  >
                    <FilePlus2 size={12} />
                    插入 Word（联动）
                  </button>
                  <button type="button" className="mini-btn" onClick={() => openEditConclusion(rule)}>
                    <Pencil size={12} />
                    编辑
                  </button>
                  <button
                    type="button"
                    className="mini-btn danger"
                    onClick={() => setDeleteConclId(rule.id)}
                  >
                    <Trash2 size={12} />
                    删除
                  </button>
                </div>

                {deleteConclId === rule.id && (
                  <div className="confirm-box">
                    <div>
                      删除结论规则 <b>{rule.name}</b>？Word 中由它插入的联动引用会取消并保留当前文字。
                    </div>
                    <div className="confirm-actions">
                      <button
                        type="button"
                        className="mini-btn danger"
                        onClick={() => handleConfirmDeleteConclusion(rule)}
                      >
                        确认删除
                      </button>
                      <button
                        type="button"
                        className="mini-btn"
                        onClick={() => setDeleteConclId(null)}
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

      <section className="panel">
        <div className="panel-title-row">
          <span className="panel-title">二、正文句子模板（自由引用变量）</span>
          <button type="button" className="chip-btn" onClick={openCreateTemplate}>
            <Plus size={12} style={{ verticalAlign: '-2px' }} />
            新建模板
          </button>
        </div>
        <p className="section-note">
          写一段带变量的正文，例如“经计算，承载力为 {'{A1}'} kN·m”。插入 Word 后，变量变化时句子里的数值自动刷新。
        </p>

        {tplFormOpen && (
          <div className="var-editor">
            <div className="var-editor-title">
              {editingTplId ? '编辑正文模板' : '新建正文模板'}
            </div>

            <label className="field">
              <span>模板名称</span>
              <input
                type="text"
                value={tplName}
                placeholder="如 弯矩计算结果说明"
                onChange={(e) => setTplName(e.target.value)}
              />
            </label>

            <label className="field">
              <span>句子内容</span>
              <textarea
                ref={tplTextareaRef}
                className="form-textarea"
                rows={3}
                value={tplText}
                placeholder="如：经计算，梁跨中弯矩为 {A1} kN·m，梁端弯矩为 {B1} kN·m。"
                onChange={(e) => setTplText(e.target.value)}
              />
            </label>

            {variables.length > 0 && (
              <div className="var-chips-row">
                <span className="var-chips-label">插入变量占位符：</span>
                {variables.map((v) => (
                  <button
                    key={v.id}
                    type="button"
                    className="var-chip"
                    title={`插入 {${v.name}}`}
                    onClick={() => handleInsertTemplatePlaceholder(v.name)}
                  >
                    {`{${v.name}}`}
                  </button>
                ))}
              </div>
            )}

            {draftTemplate && (
              <div className={`draft-preview ${draftTemplate.ok ? 'pass' : 'err'}`}>
                <span className="draft-label">当前预览：</span>
                {draftTemplate.ok
                  ? draftTemplate.text
                  : `无法生成：${draftTemplate.error ?? '请检查内容'}`}
              </div>
            )}

            {tplFormMsg && <div className={`inline-msg ${tplFormMsg.kind}`}>{tplFormMsg.text}</div>}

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

        {sentenceTemplates.length === 0 && !tplFormOpen && (
          <div className="empty-state">
            <div>还没有正文句子模板。</div>
            <div className="hint-text">
              适合把多个变量串成一句结论性说明，例如“经计算，梁跨中弯矩为 {'{A1}'} kN·m，梁端弯矩为{' '}
              {'{B1}'} kN·m。”
            </div>
          </div>
        )}

        <ul className="var-list">
          {sentenceTemplates.map((tpl) => {
            const res = sentenceResults.get(tpl.id);
            return (
              <li key={tpl.id} className="var-card">
                <div className="var-card-head">
                  <div className="var-title-wrap">
                    <span className="var-name">{tpl.name}</span>
                  </div>
                </div>

                {res?.ok ? (
                  <div className="conclusion-text neutral">{renderSentenceText(res)}</div>
                ) : (
                  <div className="var-error">{res?.error ?? '无法生成'}</div>
                )}

                <div className="var-actions">
                  <button
                    type="button"
                    className="mini-btn primary"
                    disabled={!res?.ok}
                    onClick={() => void onInsertSentenceTemplate(tpl.id)}
                  >
                    <FilePlus2 size={12} />
                    插入 Word（联动）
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
                      删除正文模板 <b>{tpl.name}</b>？Word 中由它插入的联动引用会取消并保留当前文字。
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
            );
          })}
        </ul>
      </section>
    </>
  );
}
