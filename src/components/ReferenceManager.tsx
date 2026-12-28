import { useCallback, useEffect, useState } from 'react';
import { RefreshCw, Unlink } from 'lucide-react';
import type { CalcSettings } from '../lib/settings';
import type { DocLinkKind, PreviewDocLink } from '../lib/storage';
import { latexToPlainText } from '../lib/latexToMathjs';
import {
  buildOutputText,
  conclusionLinkTag,
  countLinkedBlocksInWord,
  sentenceLinkTag,
  variableLinkTag,
} from '../lib/wordBridge';
import {
  renderConclusionText,
  renderSentenceText,
  type ConclusionResult,
  type ConclusionRule,
  type SentenceResult,
  type SentenceTemplate,
} from '../lib/conclusions';
import type { VarRef, VariableDef, VariableResult } from '../lib/variables';

interface ReferenceManagerProps {
  variables: VariableDef[];
  resultsById: Map<string, VariableResult>;
  settings: CalcSettings;
  inWord: boolean;
  conclusions: ConclusionRule[];
  conclusionResults: Map<string, ConclusionResult>;
  sentenceTemplates: SentenceTemplate[];
  sentenceResults: Map<string, SentenceResult>;
  previewDocLinks: PreviewDocLink[];
  onCancelPreviewDocLink: (linkId: string) => void;
  onCancelReference: (fromId: string, ref: VarRef) => { ok: boolean; message: string };
  onRefreshDocLinks: (filter?: { kind: DocLinkKind; id: string }) => Promise<{ ok: boolean; message: string }>;
  onUnbindDocLinks: (kind: DocLinkKind, id: string) => Promise<{ ok: boolean; message: string }>;
  onNotify: (kind: 'ok' | 'err' | 'idle', text: string) => void;
}

interface DocItem {
  key: string;
  kind: DocLinkKind;
  id: string;
  name: string;
  typeLabel: string;
  tag: string;
  currentText: string;
}

export function ReferenceManager({
  variables,
  resultsById,
  settings,
  inWord,
  conclusions,
  conclusionResults,
  sentenceTemplates,
  sentenceResults,
  previewDocLinks,
  onCancelPreviewDocLink,
  onCancelReference,
  onRefreshDocLinks,
  onUnbindDocLinks,
  onNotify,
}: ReferenceManagerProps) {
  const [wordCounts, setWordCounts] = useState<Record<string, number>>({});
  const [countLoading, setCountLoading] = useState(false);

  const docItems: DocItem[] = [];
  for (const def of variables) {
    const res = resultsById.get(def.id);
    const currentText =
      res?.ok && res.formattedValue !== undefined
        ? buildOutputText({
            displayLatex: def.latex,
            formattedValue: res.formattedValue,
            unit: def.unit,
            mode: settings.insertMode,
          })
        : '';
    docItems.push({
      key: `variable:${def.id}`,
      kind: 'variable',
      id: def.id,
      name: def.name,
      typeLabel: '变量',
      tag: variableLinkTag(def.id),
      currentText,
    });
  }
  for (const rule of conclusions) {
    const res = conclusionResults.get(rule.id);
    docItems.push({
      key: `conclusion:${rule.id}`,
      kind: 'conclusion',
      id: rule.id,
      name: rule.name,
      typeLabel: '结论',
      tag: conclusionLinkTag(rule.id),
      currentText: res ? renderConclusionText(res) : '',
    });
  }
  for (const tpl of sentenceTemplates) {
    const res = sentenceResults.get(tpl.id);
    docItems.push({
      key: `sentence:${tpl.id}`,
      kind: 'sentence',
      id: tpl.id,
      name: tpl.name,
      typeLabel: '正文',
      tag: sentenceLinkTag(tpl.id),
      currentText: res ? renderSentenceText(res) : '',
    });
  }

  const tagsKey = docItems.map((item) => item.tag).join(',');

  const reloadCounts = useCallback(async () => {
    if (!inWord) return;
    setCountLoading(true);
    try {
      const counts = await countLinkedBlocksInWord(docItems.map((item) => item.tag));
      setWordCounts(counts);
    } finally {
      setCountLoading(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [inWord, tagsKey]);

  useEffect(() => {
    void reloadCounts();
  }, [reloadCounts]);

  const edges: { from: VariableDef; to: VariableDef; ref: VarRef }[] = [];
  for (const def of variables) {
    const res = resultsById.get(def.id);
    if (!res) continue;
    for (const ref of res.refs) {
      const target = variables.find((v) => v.id === ref.variableId);
      if (target) edges.push({ from: def, to: target, ref });
    }
  }

  const handleCancel = (from: VariableDef, ref: VarRef) => {
    const out = onCancelReference(from.id, ref);
    onNotify(out.ok ? 'ok' : 'err', out.message);
  };

  const handleRefresh = async (filter?: { kind: DocLinkKind; id: string }) => {
    const out = await onRefreshDocLinks(filter);
    onNotify(out.ok ? 'ok' : 'err', out.message);
    await reloadCounts();
  };

  const handleUnbindWord = async (kind: DocLinkKind, id: string) => {
    const out = await onUnbindDocLinks(kind, id);
    onNotify(out.ok ? 'ok' : 'err', out.message);
    await reloadCounts();
  };

  const resolvePreviewLink = (
    link: PreviewDocLink
  ): { typeLabel: string; name: string; text: string } | null => {
    if (link.kind === 'variable') {
      const def = variables.find((v) => v.id === link.refId);
      const res = resultsById.get(link.refId);
      if (!def) return null;
      if (!res?.ok || res.formattedValue === undefined) {
        return { typeLabel: '变量', name: def.name, text: '（当前无法计算，请先修正变量）' };
      }
      return {
        typeLabel: '变量',
        name: def.name,
        text: buildOutputText({
          displayLatex: def.latex,
          formattedValue: res.formattedValue,
          unit: def.unit,
          mode: settings.insertMode,
        }),
      };
    }
    if (link.kind === 'conclusion') {
      const rule = conclusions.find((r) => r.id === link.refId);
      const res = conclusionResults.get(link.refId);
      if (!rule || !res) return null;
      return { typeLabel: '结论', name: rule.name, text: renderConclusionText(res) };
    }
    const tpl = sentenceTemplates.find((t) => t.id === link.refId);
    const res = sentenceResults.get(link.refId);
    if (!tpl || !res) return null;
    return { typeLabel: '正文', name: tpl.name, text: renderSentenceText(res) };
  };

  return (
    <>
      <section className="panel">
        <span className="panel-title">一、公式之间的引用（变量联动）</span>
        <p className="section-note">
          下面列出了“哪个变量的公式引用了哪个变量”。点“取消引用”会把公式里的变量名换成它当前的数值，之后这个变量再变化，该公式就不再跟着变。
        </p>

        {edges.length === 0 ? (
          <div className="empty-note">还没有变量之间的引用关系。在“变量库”里用已有变量名写公式，就会自动出现在这里。</div>
        ) : (
          <ul className="ref-list">
            {edges.map(({ from, to, ref }) => {
              const targetRes = resultsById.get(to.id);
              return (
                <li key={`${from.id}:${ref.symbol}`} className="ref-row">
                  <div className="ref-text">
                    <b>{from.name}</b> 的公式引用了 <b>{to.name}</b>
                    {targetRes?.ok
                      ? `（当前 ${to.name} = ${targetRes.formattedValue}${to.unit.trim() ? ` ${to.unit.trim()}` : ''}）`
                      : '（当前目标变量无法计算）'}
                    <div className="ref-sub">公式：{latexToPlainText(from.latex)}</div>
                  </div>
                  <div className="ref-actions">
                    <button
                      type="button"
                      className="mini-btn danger"
                      onClick={() => handleCancel(from, ref)}
                    >
                      取消引用（换成当前数值）
                    </button>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </section>

      <section className="panel">
        <div className="panel-title-row">
          <span className="panel-title">二、Word 文档中的引用</span>
          {inWord && docItems.length > 0 && (
            <button
              type="button"
              className="chip-btn"
              onClick={() => void handleRefresh(undefined)}
            >
              <RefreshCw size={11} style={{ verticalAlign: '-1px', marginRight: 3 }} />
              全部刷新
            </button>
          )}
        </div>

        {inWord ? (
          <>
            <p className="section-note">
              包含变量结果、条件结论和正文句子模板。Word 中每个联动引用都是“内容控件”，变量变化会自动刷新；取消联动会保留当前文字，不再自动更新。
            </p>
            {settings.linkMode === 'manual' && (
              <div className="inline-msg">
                当前为手动联动模式：变量或结论变化后不会自动刷新 Word，请点击右上角“全部刷新”。
              </div>
            )}
            {docItems.length === 0 ? (
              <div className="empty-note">目前没有可联动的内容。</div>
            ) : (
              <ul className="ref-list">
                {docItems.map((item) => {
                  const count = wordCounts[item.tag] ?? 0;
                  return (
                    <li key={item.key} className="ref-row">
                      <div className="ref-text">
                        <span className="ref-type-badge">{item.typeLabel}</span>
                        <b>{item.name}</b> 在 Word 中有 <b>{count}</b> 处引用
                        {item.currentText && (
                          <span className="ref-sub">当前内容：{item.currentText}</span>
                        )}
                      </div>
                      <div className="ref-actions">
                        <button
                          type="button"
                          className="mini-btn"
                          onClick={() => void handleRefresh({ kind: item.kind, id: item.id })}
                        >
                          <RefreshCw size={12} />
                          刷新
                        </button>
                        <button
                          type="button"
                          className="mini-btn danger"
                          disabled={count === 0}
                          onClick={() => void handleUnbindWord(item.kind, item.id)}
                        >
                          <Unlink size={12} />
                          取消 Word 联动
                        </button>
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
            <div className="ref-footnote">
              {countLoading ? '正在统计 Word 引用数量…' : '提示：在各标签页点击“插入 Word（联动）”可新增引用。'}
            </div>
          </>
        ) : (
          <>
            <p className="section-note">
              当前是浏览器预览模式。点击“插入 Word（联动）”会登记一条模拟引用（并复制文字），用来先体验联动和取消引用的效果；在 Word 中打开时这里会显示真正的文档引用。
            </p>
            {previewDocLinks.length === 0 ? (
              <div className="empty-note">还没有模拟的文档引用。</div>
            ) : (
              <ul className="ref-list">
                {previewDocLinks.map((link) => {
                  const content = resolvePreviewLink(link);
                  if (!content) return null;
                  return (
                    <li key={link.id} className="ref-row">
                      <div className="ref-text">
                        <span className="ref-type-badge">{content.typeLabel}</span>
                        <b>{content.name}</b> 的文档引用：<span className="ref-output">{content.text}</span>
                      </div>
                      <div className="ref-actions">
                        <button
                          type="button"
                          className="mini-btn danger"
                          onClick={() => {
                            onCancelPreviewDocLink(link.id);
                            onNotify('ok', '已取消引用（模拟）：文档文字保留当前内容，以后不再联动。');
                          }}
                        >
                          <Unlink size={12} />
                          取消引用（保留文字）
                        </button>
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
          </>
        )}
      </section>
    </>
  );
}
