import { validateVariableName } from './variables';

export interface ConstantDef {
  id: string;
  name: string;
  value: number;
  unit: string;
  description: string;
  createdAt: number;
  updatedAt: number;
}

export interface FormulaTemplateDef {
  id: string;
  name: string;
  latex: string;
  unit: string;
  description: string;
  defaultName: string;
  createdAt: number;
  updatedAt: number;
}

export function makeConstantId(): string {
  return `k${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`;
}

export function makeFormulaTemplateId(): string {
  return `f${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object';
}

export function validateConstantName(
  rawName: string,
  existing: ConstantDef[],
  selfId?: string
): string | null {
  const name = rawName.trim();
  const baseError = validateVariableName(name, [], undefined);
  if (baseError) return baseError.replaceAll('变量名', '常数名');
  const duplicate = existing.find(
    (c) => c.id !== selfId && c.name.toLowerCase() === name.toLowerCase()
  );
  if (duplicate) {
    return `常数名“${name}”已存在（不能与 ${duplicate.name} 重名），请换一个。`;
  }
  return null;
}

export function normalizeConstants(raw: unknown): ConstantDef[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter(isRecord)
    .filter(
      (item) =>
        typeof item.id === 'string' &&
        typeof item.name === 'string' &&
        typeof item.value === 'number' &&
        Number.isFinite(item.value)
    )
    .map((item) => ({
      id: item.id as string,
      name: item.name as string,
      value: item.value as number,
      unit: typeof item.unit === 'string' ? item.unit : '',
      description: typeof item.description === 'string' ? item.description : '',
      createdAt: typeof item.createdAt === 'number' ? (item.createdAt as number) : Date.now(),
      updatedAt: typeof item.updatedAt === 'number' ? (item.updatedAt as number) : Date.now(),
    }));
}

export function normalizeFormulaTemplates(raw: unknown): FormulaTemplateDef[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter(isRecord)
    .filter(
      (item) =>
        typeof item.id === 'string' &&
        typeof item.name === 'string' &&
        typeof item.latex === 'string'
    )
    .map((item) => ({
      id: item.id as string,
      name: item.name as string,
      latex: item.latex as string,
      unit: typeof item.unit === 'string' ? item.unit : '',
      description: typeof item.description === 'string' ? item.description : '',
      defaultName: typeof item.defaultName === 'string' ? item.defaultName : '',
      createdAt: typeof item.createdAt === 'number' ? (item.createdAt as number) : Date.now(),
      updatedAt: typeof item.updatedAt === 'number' ? (item.updatedAt as number) : Date.now(),
    }));
}

export const STARTER_CONSTANTS: Omit<ConstantDef, 'id' | 'createdAt' | 'updatedAt'>[] = [
  {
    name: 'fc_C30',
    value: 14.3,
    unit: 'N/mm²',
    description: '混凝土 C30 轴心抗压强度设计值',
  },
  {
    name: 'ft_C30',
    value: 1.43,
    unit: 'N/mm²',
    description: '混凝土 C30 轴心抗拉强度设计值',
  },
  {
    name: 'fy_HRB400',
    value: 360,
    unit: 'N/mm²',
    description: '钢筋 HRB400 抗拉强度设计值',
  },
  {
    name: 'Es',
    value: 206000,
    unit: 'MPa',
    description: '钢筋弹性模量',
  },
  {
    name: 'Ec',
    value: 30000,
    unit: 'MPa',
    description: '混凝土弹性模量',
  },
  {
    name: 'g_acc',
    value: 9.8,
    unit: 'm/s²',
    description: '重力加速度',
  },
];

export const STARTER_FORMULA_TEMPLATES: Omit<
  FormulaTemplateDef,
  'id' | 'createdAt' | 'updatedAt'
>[] = [
  {
    name: '圆面积（示例）',
    latex: '\\frac{\\pi\\times 20^{2}}{4}',
    unit: 'mm²',
    description: '直径 20 mm 的圆截面面积示例',
    defaultName: 'A_circle',
  },
  {
    name: '梁跨中弯矩（示例）',
    latex: '\\frac{1.2\\times 25\\times 6^{2}}{8}',
    unit: 'kN·m',
    description: '跨度 6 m 的梁跨中弯矩示例',
    defaultName: 'M_mid',
  },
  {
    name: '直角三角形斜边（示例）',
    latex: '\\sqrt{3^{2}+4^{2}}',
    unit: 'm',
    description: '两直角边 3 m、4 m 的斜边示例',
    defaultName: 'L_diag',
  },
  {
    name: '均布荷载简支梁跨中弯矩（通式）',
    latex: '\\frac{q\\times L^{2}}{8}',
    unit: 'kN·m',
    description: '需先有变量 q（kN/m）和 L（m）',
    defaultName: '',
  },
];
