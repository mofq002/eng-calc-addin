export const GREEK_LATEX_TO_NAME: Record<string, string> = {
  alpha: 'alpha',
  beta: 'beta',
  gamma: 'gamma',
  delta: 'delta',
  epsilon: 'epsilon',
  varepsilon: 'epsilon',
  zeta: 'zeta',
  eta: 'eta',
  theta: 'theta',
  vartheta: 'theta',
  iota: 'iota',
  kappa: 'kappa',
  varkappa: 'kappa',
  lambda: 'lambda',
  mu: 'mu',
  nu: 'nu',
  xi: 'xi',
  omicron: 'omicron',
  pi: 'pi',
  varpi: 'pi',
  rho: 'rho',
  varrho: 'rho',
  sigma: 'sigma',
  varsigma: 'sigma',
  tau: 'tau',
  upsilon: 'upsilon',
  phi: 'phi',
  varphi: 'phi',
  chi: 'chi',
  psi: 'psi',
  omega: 'omega',
  Alpha: 'Alpha',
  Beta: 'Beta',
  Gamma: 'Gamma',
  Delta: 'Delta',
  Epsilon: 'Epsilon',
  Zeta: 'Zeta',
  Eta: 'Eta',
  Theta: 'Theta',
  Iota: 'Iota',
  Kappa: 'Kappa',
  Lambda: 'Lambda',
  Mu: 'Mu',
  Nu: 'Nu',
  Xi: 'Xi',
  Omicron: 'Omicron',
  Pi: 'Pi',
  Rho: 'Rho',
  Sigma: 'Sigma',
  Tau: 'Tau',
  Upsilon: 'Upsilon',
  Phi: 'Phi',
  Chi: 'Chi',
  Psi: 'Psi',
  Omega: 'Omega',
};

export const GREEK_UNICODE_TO_NAME: Record<string, string> = {
  α: 'alpha',
  β: 'beta',
  γ: 'gamma',
  δ: 'delta',
  ε: 'epsilon',
  ϵ: 'epsilon',
  ζ: 'zeta',
  η: 'eta',
  θ: 'theta',
  ϑ: 'theta',
  ι: 'iota',
  κ: 'kappa',
  ϰ: 'kappa',
  λ: 'lambda',
  μ: 'mu',
  ν: 'nu',
  ξ: 'xi',
  ο: 'omicron',
  π: 'pi',
  ϖ: 'pi',
  ρ: 'rho',
  ϱ: 'rho',
  σ: 'sigma',
  ς: 'sigma',
  τ: 'tau',
  υ: 'upsilon',
  φ: 'phi',
  ϕ: 'phi',
  χ: 'chi',
  ψ: 'psi',
  ω: 'omega',
  Α: 'Alpha',
  Β: 'Beta',
  Γ: 'Gamma',
  Δ: 'Delta',
  Ε: 'Epsilon',
  Ζ: 'Zeta',
  Η: 'Eta',
  Θ: 'Theta',
  Ι: 'Iota',
  Κ: 'Kappa',
  Λ: 'Lambda',
  Μ: 'Mu',
  Ν: 'Nu',
  Ξ: 'Xi',
  Ο: 'Omicron',
  Π: 'Pi',
  Ρ: 'Rho',
  Σ: 'Sigma',
  Τ: 'Tau',
  Υ: 'Upsilon',
  Φ: 'Phi',
  Χ: 'Chi',
  Ψ: 'Psi',
  Ω: 'Omega',
};

export const NAME_TO_GREEK_SYMBOL: Record<string, string> = {
  alpha: 'α',
  beta: 'β',
  gamma: 'γ',
  delta: 'δ',
  epsilon: 'ε',
  zeta: 'ζ',
  eta: 'η',
  theta: 'θ',
  iota: 'ι',
  kappa: 'κ',
  lambda: 'λ',
  mu: 'μ',
  nu: 'ν',
  xi: 'ξ',
  omicron: 'ο',
  pi: 'π',
  rho: 'ρ',
  sigma: 'σ',
  tau: 'τ',
  upsilon: 'υ',
  phi: 'φ',
  chi: 'χ',
  psi: 'ψ',
  omega: 'ω',
  Alpha: 'Α',
  Beta: 'Β',
  Gamma: 'Γ',
  Delta: 'Δ',
  Epsilon: 'Ε',
  Zeta: 'Ζ',
  Eta: 'Η',
  Theta: 'Θ',
  Iota: 'Ι',
  Kappa: 'Κ',
  Lambda: 'Λ',
  Mu: 'Μ',
  Nu: 'Ν',
  Xi: 'Ξ',
  Omicron: 'Ο',
  Pi: 'Π',
  Rho: 'Ρ',
  Sigma: 'Σ',
  Tau: 'Τ',
  Upsilon: 'Υ',
  Phi: 'Φ',
  Chi: 'Χ',
  Psi: 'Ψ',
  Omega: 'Ω',
};

export function isGreekName(name: string): boolean {
  return Object.prototype.hasOwnProperty.call(NAME_TO_GREEK_SYMBOL, name);
}

export function greekNameToSymbol(name: string): string {
  return NAME_TO_GREEK_SYMBOL[name] ?? name;
}

/**
 * 将 LaTeX 希腊字母命令和 Unicode 希腊字符规范为 ASCII 名称。
 * spaced=true 时每个名称后带空格，避免两个相邻命令粘连。
 */
export function canonicalizeGreekText(text: string, spaced = true): string {
  let out = text.replace(/\\([A-Za-z]+)/g, (match, name: string) => {
    const canonical = GREEK_LATEX_TO_NAME[name];
    if (!canonical) return match;
    return spaced ? `${canonical} ` : canonical;
  });
  let result = '';
  for (const ch of out) {
    const canonical = GREEK_UNICODE_TO_NAME[ch];
    if (canonical) {
      result += spaced ? `${canonical} ` : canonical;
    } else {
      result += ch;
    }
  }
  return result;
}

export interface VariableDisplayParts {
  bracket: boolean;
  baseName: string;
  baseSymbol: string;
  sub?: string;
}

export function variableDisplayParts(name: string): VariableDisplayParts {
  let base = name;
  let bracket = false;
  if (base.endsWith('_allow') && base.length > '_allow'.length) {
    bracket = true;
    base = base.slice(0, -'_allow'.length);
  }
  const idx = base.indexOf('_');
  if (idx > 0 && idx < base.length - 1) {
    const baseName = base.slice(0, idx);
    return {
      bracket,
      baseName,
      baseSymbol: greekNameToSymbol(baseName),
      sub: base.slice(idx + 1),
    };
  }
  return {
    bracket,
    baseName: base,
    baseSymbol: greekNameToSymbol(base),
  };
}

export function variableDisplayText(name: string): string {
  const parts = variableDisplayParts(name);
  const core = parts.sub ? `${parts.baseSymbol}${parts.sub}` : parts.baseSymbol;
  return parts.bracket ? `[${core}]` : core;
}

export function variableNameToLatex(name: string): string {
  const parts = variableDisplayParts(name);
  const baseLatex = isGreekName(parts.baseName) ? `\\${parts.baseName}` : parts.baseName;
  const core = parts.sub ? `${baseLatex}_{${parts.sub}}` : baseLatex;
  return parts.bracket ? `[${core}]` : core;
}

/**
 * 把用户输入的变量名（普通英文/下标/希腊字母/希腊命令/[σ] 允许值）规范成内部 ASCII 名称。
 * 非法表达式保持原样，交由 validateVariableName 报错。
 */
export function normalizeVariableNameInput(raw: string): string {
  let text = raw.trim();
  if (!text) return '';

  const wrapped = text.replace(/\\left|\\right/g, '').trim();
  const bracketMatch = wrapped.match(/^\[\s*([\s\S]+?)\s*\]$/);
  if (bracketMatch) {
    const inner = canonicalizeGreekText(
      bracketMatch[1].replace(/\\mathrm\{([^}]*)\}/g, '$1').replace(/\\text\{([^}]*)\}/g, '$1'),
      false
    ).trim();
    if (/^[A-Za-z][A-Za-z0-9_]*$/.test(inner)) {
      return `${inner}_allow`;
    }
    return text;
  }

  text = text.replace(/\\mathrm\{([^}]*)\}/g, '$1').replace(/\\text\{([^}]*)\}/g, '$1');
  text = canonicalizeGreekText(text, true);
  text = text.replace(/\s*_\s*\{\s*([^{}]+?)\s*\}/g, '_$1');
  text = text.replace(/\s*_\s*/g, '_');
  text = text.replace(/\s+/g, ' ').trim();
  return text;
}

export function canonicalVariableLabel(raw: string): string | null {
  const normalized = normalizeVariableNameInput(raw);
  if (!/^[A-Za-z][A-Za-z0-9_]*$/.test(normalized)) return null;
  return normalized;
}
