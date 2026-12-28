export interface UnitGroup {
  label: string;
  units: string[];
}

export const UNIT_GROUPS: UnitGroup[] = [
  {
    label: '力 / 荷载',
    units: ['kN', 'N', 'kN/m', 'kN/m²', 'kN/m³', 'N/m', 'N/mm'],
  },
  {
    label: '弯矩 / 力矩',
    units: ['kN·m', 'N·m', 'kN·cm', 'N·mm', 'kN·m²'],
  },
  {
    label: '应力 / 强度 / 弹性模量',
    units: ['MPa', 'N/mm²', 'GPa', 'kPa', 'Pa'],
  },
  {
    label: '长度 / 面积 / 体积',
    units: ['mm', 'cm', 'm', 'mm²', 'cm²', 'm²', 'mm³', 'cm³', 'm³'],
  },
  {
    label: '截面惯性矩',
    units: ['mm⁴', 'cm⁴', 'm⁴'],
  },
  {
    label: '质量 / 密度',
    units: ['kg', 't', 'kg/m³', 't/m³'],
  },
  {
    label: '其他',
    units: ['m/s²', '°', 'rad', '%'],
  },
];

export const COMMON_UNITS: string[] = Array.from(
  new Set(UNIT_GROUPS.flatMap((group) => group.units))
);

export interface ParsedUnit {
  canonical: string;
  display: string;
  dims: Record<string, number>;
  dimensionKey: string;
  factor: number;
}

interface UnitAtomDef {
  canonical: string;
  dims: Record<string, number>;
  factor: number;
}

const UNIT_ATOMS: Record<string, UnitAtomDef> = {
  GPa: { canonical: 'GPa', dims: { F: 1, L: -2 }, factor: 1e9 },
  MPa: { canonical: 'MPa', dims: { F: 1, L: -2 }, factor: 1e6 },
  Mpa: { canonical: 'MPa', dims: { F: 1, L: -2 }, factor: 1e6 },
  mpa: { canonical: 'MPa', dims: { F: 1, L: -2 }, factor: 1e6 },
  kPa: { canonical: 'kPa', dims: { F: 1, L: -2 }, factor: 1e3 },
  KPa: { canonical: 'kPa', dims: { F: 1, L: -2 }, factor: 1e3 },
  kpa: { canonical: 'kPa', dims: { F: 1, L: -2 }, factor: 1e3 },
  Pa: { canonical: 'Pa', dims: { F: 1, L: -2 }, factor: 1 },
  kN: { canonical: 'kN', dims: { F: 1 }, factor: 1e3 },
  KN: { canonical: 'kN', dims: { F: 1 }, factor: 1e3 },
  Kn: { canonical: 'kN', dims: { F: 1 }, factor: 1e3 },
  kn: { canonical: 'kN', dims: { F: 1 }, factor: 1e3 },
  MN: { canonical: 'MN', dims: { F: 1 }, factor: 1e6 },
  N: { canonical: 'N', dims: { F: 1 }, factor: 1 },
  mm: { canonical: 'mm', dims: { L: 1 }, factor: 1e-3 },
  cm: { canonical: 'cm', dims: { L: 1 }, factor: 1e-2 },
  km: { canonical: 'km', dims: { L: 1 }, factor: 1e3 },
  m: { canonical: 'm', dims: { L: 1 }, factor: 1 },
  kg: { canonical: 'kg', dims: { M: 1 }, factor: 1 },
  t: { canonical: 't', dims: { M: 1 }, factor: 1e3 },
  s: { canonical: 's', dims: { T: 1 }, factor: 1 },
  rad: { canonical: 'rad', dims: { ANG: 1 }, factor: 1 },
  '°': { canonical: '°', dims: { ANG: 1 }, factor: 1 },
  '%': { canonical: '%', dims: { PCT: 1 }, factor: 1 },
};

const UNIT_ATOM_KEYS = Object.keys(UNIT_ATOMS).sort((a, b) => b.length - a.length);

const SUPERSCRIPT_TO_DIGIT: Record<string, string> = {
  '⁰': '0',
  '¹': '1',
  '²': '2',
  '³': '3',
  '⁴': '4',
  '⁵': '5',
  '⁶': '6',
  '⁷': '7',
  '⁸': '8',
  '⁹': '9',
};

export function normalizeUnitSourceText(raw: string): string {
  let s = raw;
  s = s.replace(/\\left(?![A-Za-z])|\\right(?![A-Za-z])/g, '');
  s = s.replace(/\\,/g, ' ').replace(/\\;/g, ' ').replace(/\\:/g, ' ').replace(/\\!/g, ' ');
  s = s.replace(/\\quad|\\qquad/g, ' ');
  s = s.replace(/\\ /g, ' ');
  // 反复剥离 \text{} / \mathrm{} / \operatorname{} 等外壳
  for (let k = 0; k < 3; k++) {
    s = s.replace(/\\(?:text|textrm|mathrm|operatorname|mathbf|textbf|mathit)\{([^{}]*)\}/g, '$1');
  }
  s = s.replace(/\\cdot|\\times/g, '*');
  s = s.replace(/[·∙⋅•]/g, '*');
  s = s.replace(/[⁰¹²³⁴⁵⁶⁷⁸⁹]+/g, (m) => `^${m.split('').map((c) => SUPERSCRIPT_TO_DIGIT[c] ?? c).join('')}`);
  s = s.replace(/\s+/g, ' ').trim();
  return s;
}

function readUnitAtom(text: string, start: number): { key: string; next: number } | null {
  for (const key of UNIT_ATOM_KEYS) {
    if (text.startsWith(key, start)) {
      return { key, next: start + key.length };
    }
  }
  return null;
}

export function parseUnitText(raw: string): ParsedUnit | null {
  const normalized = normalizeUnitSourceText(raw).replace(/\s+/g, '');
  if (!normalized) return null;

  let i = 0;
  let factor = 1;
  const dims: Record<string, number> = {};
  let pendingOp: '*' | '/' = '*';
  let first = true;

  while (i < normalized.length) {
    if (!first) {
      const ch = normalized[i];
      if (ch !== '*' && ch !== '/') return null;
      pendingOp = ch;
      i++;
    }

    const atom = readUnitAtom(normalized, i);
    if (!atom) return null;
    const def = UNIT_ATOMS[atom.key];
    i = atom.next;

    let exponent = 1;
    if (normalized[i] === '^') {
      i++;
      let braceOpen = false;
      if (normalized[i] === '{') {
        braceOpen = true;
        i++;
      }
      const numMatch = normalized.slice(i).match(/^-?\d+/);
      if (!numMatch) return null;
      exponent = Number(numMatch[0]);
      i += numMatch[0].length;
      if (braceOpen) {
        if (normalized[i] !== '}') return null;
        i++;
      }
    }

    const signedExp = pendingOp === '/' ? -exponent : exponent;
    factor *= Math.pow(def.factor, signedExp);
    // factor for division of atom with exponent: divide by factor^exponent (correct)
    for (const [dim, power] of Object.entries(def.dims)) {
      dims[dim] = (dims[dim] ?? 0) + power * signedExp;
    }
    pendingOp = '*';
    first = false;
  }

  if (first) return null;

  for (const key of Object.keys(dims)) {
    if (dims[key] === 0) delete dims[key];
  }

  const tokens: string[] = [];
  let firstCanonical = true;
  let j = 0;
  while (j < normalized.length) {
    if (!firstCanonical) {
      const ch = normalized[j];
      if (ch !== '*' && ch !== '/') break;
      j++;
      tokens.push(ch === '/' ? '/' : '*');
    }
    const atom = readUnitAtom(normalized, j);
    if (!atom) break;
    const def = UNIT_ATOMS[atom.key];
    j = atom.next;
    let exponent = 1;
    if (normalized[j] === '^') {
      j++;
      let braceOpen = false;
      if (normalized[j] === '{') {
        braceOpen = true;
        j++;
      }
      const numMatch = normalized.slice(j).match(/^-?\d+/);
      if (numMatch) {
        exponent = Number(numMatch[0]);
        j += numMatch[0].length;
      }
      if (braceOpen && normalized[j] === '}') j++;
    }
    tokens.push(`${def.canonical}${exponent !== 1 ? `^${exponent}` : ''}`);
    firstCanonical = false;
  }
  const canonical = tokens.join('');

  const display = canonical
    .replace(/\^2/g, '²')
    .replace(/\^3/g, '³')
    .replace(/\^4/g, '⁴')
    .replace(/\*/g, '·');

  const dimensionKey = Object.keys(dims)
    .sort()
    .map((k) => `${k}:${dims[k]}`)
    .join(',');

  return { canonical, display, dims, dimensionKey, factor };
}

export function normalizeUnitDisplay(raw: string): string {
  const parsed = parseUnitText(raw);
  return parsed ? parsed.display : raw.trim();
}

export function convertUnitValue(
  value: number,
  fromUnit: string | undefined,
  toUnit: string | undefined
): number | null {
  if (!fromUnit || !toUnit) return null;
  const from = parseUnitText(fromUnit);
  const to = parseUnitText(toUnit);
  if (!from || !to) return null;
  if (from.dimensionKey !== to.dimensionKey) return null;
  return (value * from.factor) / to.factor;
}

export function unitsCompatible(a: string | undefined, b: string | undefined): boolean {
  if (!a || !b) return false;
  const ua = parseUnitText(a);
  const ub = parseUnitText(b);
  if (!ua || !ub) return false;
  return ua.dimensionKey === ub.dimensionKey;
}
