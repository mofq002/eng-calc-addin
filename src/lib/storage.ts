import type { ConclusionRule, SentenceTemplate } from './conclusions';
import type { VariableDef } from './variables';
import { DEFAULT_SETTINGS, type CalcSettings } from './settings';
import {
  normalizeConstants,
  normalizeFormulaTemplates,
  type ConstantDef,
  type FormulaTemplateDef,
} from './library';

export type DocLinkKind = 'variable' | 'conclusion' | 'sentence';

export interface PreviewDocLink {
  id: string;
  kind: DocLinkKind;
  refId: string;
  createdAt: number;
}

const KEYS = {
  variables: 'engcalc.v1.variables',
  settings: 'engcalc.v1.settings',
  previewDocLinks: 'engcalc.v1.previewDocLinks',
  conclusions: 'engcalc.v1.conclusions',
  sentenceTemplates: 'engcalc.v1.sentenceTemplates',
  constants: 'engcalc.v1.constants',
  formulaTemplates: 'engcalc.v1.formulaTemplates',
};

function readJson<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function writeJson(key: string, value: unknown): void {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // 存储不可用时忽略，不影响当前会话使用
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object';
}

const COMPARISON_OPS = ['<', '<=', '>', '>=', '==', '!='];

function normalizeStoredComparison(raw: unknown): VariableDef['comparison'] {
  if (!isRecord(raw) || typeof raw.rightLatex !== 'string') return null;
  if (typeof raw.op !== 'string' || !COMPARISON_OPS.includes(raw.op)) return null;
  return {
    op: raw.op as NonNullable<VariableDef['comparison']>['op'],
    rightLatex: raw.rightLatex,
    rightUnit: typeof raw.rightUnit === 'string' ? raw.rightUnit : undefined,
  };
}

export function normalizeVariables(raw: unknown): VariableDef[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter(isRecord)
    .filter(
      (v) => typeof v.id === 'string' && typeof v.name === 'string' && typeof v.latex === 'string'
    )
    .map((v) => ({
      id: v.id as string,
      name: v.name as string,
      description: typeof v.description === 'string' ? v.description : '',
      unit: typeof v.unit === 'string' ? v.unit : '',
      latex: v.latex as string,
      decimals:
        typeof v.decimals === 'number' && v.decimals >= 0 && v.decimals <= 6
          ? Math.round(v.decimals)
          : null,
      showChain: typeof v.showChain === 'boolean' ? v.showChain : false,
      labelLatex: typeof v.labelLatex === 'string' ? v.labelLatex : undefined,
      comparison: normalizeStoredComparison(v.comparison),
      note: typeof v.note === 'string' ? v.note : undefined,
      createdAt: typeof v.createdAt === 'number' ? (v.createdAt as number) : Date.now(),
      updatedAt: typeof v.updatedAt === 'number' ? (v.updatedAt as number) : Date.now(),
    }));
}

export function loadVariables(): VariableDef[] {
  return normalizeVariables(readJson<unknown>(KEYS.variables, []));
}

export function saveVariables(variables: VariableDef[]): void {
  writeJson(KEYS.variables, variables);
}

export function normalizeSettings(raw: unknown): CalcSettings {
  const r = isRecord(raw) ? (raw as Partial<CalcSettings>) : {};
  return {
    decimals:
      typeof r.decimals === 'number' && r.decimals >= 0 && r.decimals <= 6
        ? Math.round(r.decimals)
        : DEFAULT_SETTINGS.decimals,
    useThousands: typeof r.useThousands === 'boolean' ? r.useThousands : DEFAULT_SETTINGS.useThousands,
    angleMode: r.angleMode === 'rad' || r.angleMode === 'deg' ? r.angleMode : DEFAULT_SETTINGS.angleMode,
    insertMode:
      r.insertMode === 'formatted' || r.insertMode === 'plain' || r.insertMode === 'latex'
        ? r.insertMode
        : DEFAULT_SETTINGS.insertMode,
    linkMode: r.linkMode === 'manual' || r.linkMode === 'auto' ? r.linkMode : DEFAULT_SETTINGS.linkMode,
    numberFormat:
      r.numberFormat === 'scientific' || r.numberFormat === 'auto' || r.numberFormat === 'fixed'
        ? r.numberFormat
        : DEFAULT_SETTINGS.numberFormat,
    calcPrecision:
      r.calcPrecision === 'displayed' || r.calcPrecision === 'full'
        ? r.calcPrecision
        : DEFAULT_SETTINGS.calcPrecision,
  };
}

export function loadSettings(): CalcSettings {
  return normalizeSettings(readJson<unknown>(KEYS.settings, {}));
}

export function saveSettings(settings: CalcSettings): void {
  writeJson(KEYS.settings, settings);
}

export function normalizePreviewDocLinks(raw: unknown): PreviewDocLink[] {
  if (!Array.isArray(raw)) return [];
  const links: PreviewDocLink[] = [];
  for (const item of raw) {
    if (!isRecord(item) || typeof item.id !== 'string') continue;
    const createdAt = typeof item.createdAt === 'number' ? item.createdAt : Date.now();
    if (
      (item.kind === 'variable' || item.kind === 'conclusion' || item.kind === 'sentence') &&
      typeof item.refId === 'string'
    ) {
      links.push({ id: item.id, kind: item.kind, refId: item.refId, createdAt });
    } else if (typeof item.variableId === 'string') {
      links.push({ id: item.id, kind: 'variable', refId: item.variableId, createdAt });
    }
  }
  return links;
}

export function loadPreviewDocLinks(): PreviewDocLink[] {
  return normalizePreviewDocLinks(readJson<unknown>(KEYS.previewDocLinks, []));
}

export function savePreviewDocLinks(links: PreviewDocLink[]): void {
  writeJson(KEYS.previewDocLinks, links);
}

export function normalizeConclusions(raw: unknown): ConclusionRule[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter(isRecord)
    .filter(
      (item) =>
        typeof item.id === 'string' &&
        typeof item.name === 'string' &&
        typeof item.conditionLatex === 'string' &&
        typeof item.trueText === 'string' &&
        typeof item.falseText === 'string'
    )
    .map((item) => ({
      id: item.id as string,
      name: item.name as string,
      conditionLatex: item.conditionLatex as string,
      trueText: item.trueText as string,
      falseText: item.falseText as string,
      createdAt: typeof item.createdAt === 'number' ? (item.createdAt as number) : Date.now(),
      updatedAt: typeof item.updatedAt === 'number' ? (item.updatedAt as number) : Date.now(),
    }));
}

export function loadConclusions(): ConclusionRule[] {
  return normalizeConclusions(readJson<unknown>(KEYS.conclusions, []));
}

export function saveConclusions(rules: ConclusionRule[]): void {
  writeJson(KEYS.conclusions, rules);
}

export function normalizeSentenceTemplates(raw: unknown): SentenceTemplate[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter(isRecord)
    .filter(
      (item) =>
        typeof item.id === 'string' &&
        typeof item.name === 'string' &&
        typeof item.template === 'string'
    )
    .map((item) => ({
      id: item.id as string,
      name: item.name as string,
      template: item.template as string,
      createdAt: typeof item.createdAt === 'number' ? (item.createdAt as number) : Date.now(),
      updatedAt: typeof item.updatedAt === 'number' ? (item.updatedAt as number) : Date.now(),
    }));
}

export function loadSentenceTemplates(): SentenceTemplate[] {
  return normalizeSentenceTemplates(readJson<unknown>(KEYS.sentenceTemplates, []));
}

export function saveSentenceTemplates(templates: SentenceTemplate[]): void {
  writeJson(KEYS.sentenceTemplates, templates);
}

export function loadConstants(): ConstantDef[] {
  return normalizeConstants(readJson<unknown>(KEYS.constants, []));
}

export function saveConstants(constants: ConstantDef[]): void {
  writeJson(KEYS.constants, constants);
}

export function loadFormulaTemplates(): FormulaTemplateDef[] {
  return normalizeFormulaTemplates(readJson<unknown>(KEYS.formulaTemplates, []));
}

export function saveFormulaTemplates(templates: FormulaTemplateDef[]): void {
  writeJson(KEYS.formulaTemplates, templates);
}
