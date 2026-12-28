import type { CalcSettings } from './settings';
import type { ConclusionRule, SentenceTemplate } from './conclusions';
import type { VariableDef } from './variables';
import {
  normalizeVariables,
  normalizeSettings,
  normalizeConclusions,
  normalizeSentenceTemplates,
} from './storage';
import {
  normalizeConstants,
  normalizeFormulaTemplates,
  type ConstantDef,
  type FormulaTemplateDef,
} from './library';

export interface BackupData {
  variables: VariableDef[];
  conclusions: ConclusionRule[];
  sentenceTemplates: SentenceTemplate[];
  constants: ConstantDef[];
  formulaTemplates: FormulaTemplateDef[];
  settings: CalcSettings;
}

export function buildBackupFile(data: BackupData): string {
  return JSON.stringify(
    {
      app: 'word-eng-calc-addin',
      version: 1,
      exportedAt: new Date().toISOString(),
      ...data,
    },
    null,
    2
  );
}

export function parseBackupFile(
  text: string
): { ok: true; data: BackupData } | { ok: false; message: string } {
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    return { ok: false, message: '备份文件不是有效的 JSON 文件，请确认选择的是本插件导出的备份。' };
  }
  if (!parsed || typeof parsed !== 'object') {
    return { ok: false, message: '备份文件内容格式不正确。' };
  }
  const obj = parsed as Record<string, unknown>;
  const looksLikeBackup =
    'variables' in obj ||
    'conclusions' in obj ||
    'sentenceTemplates' in obj ||
    'constants' in obj ||
    'formulaTemplates' in obj;
  if (!looksLikeBackup) {
    return { ok: false, message: '这不是本插件导出的备份文件。' };
  }

  return {
    ok: true,
    data: {
      variables: normalizeVariables(obj.variables),
      conclusions: normalizeConclusions(obj.conclusions),
      sentenceTemplates: normalizeSentenceTemplates(obj.sentenceTemplates),
      constants: normalizeConstants(obj.constants),
      formulaTemplates: normalizeFormulaTemplates(obj.formulaTemplates),
      settings: normalizeSettings(obj.settings),
    },
  };
}
