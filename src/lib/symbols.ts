export interface SymbolButton {
  label: string;
  title: string;
  latex: string;
}

export const QUICK_SYMBOLS: SymbolButton[] = [
  { label: 'a/b', title: '插入分数', latex: '\\frac{#0}{#?}' },
  { label: '√□', title: '插入平方根', latex: '\\sqrt{#0}' },
  { label: 'ⁿ√□', title: '插入 n 次方根', latex: '\\sqrt[#?]{#0}' },
  { label: 'x²', title: '平方', latex: '^{2}' },
  { label: 'xⁿ', title: '乘方', latex: '^{#0}' },
  { label: '( )', title: '括号', latex: '\\left(#0\\right)' },
  { label: '×', title: '乘号', latex: '\\times' },
  { label: '÷', title: '除号', latex: '\\div' },
  { label: 'π', title: '圆周率', latex: '\\pi' },
  { label: '°', title: '角度符号', latex: '^\\circ' },
  { label: 'sin', title: '正弦', latex: '\\sin\\left(#0\\right)' },
  { label: 'cos', title: '余弦', latex: '\\cos\\left(#0\\right)' },
  { label: 'tan', title: '正切', latex: '\\tan\\left(#0\\right)' },
  { label: 'ln', title: '自然对数', latex: '\\ln\\left(#0\\right)' },
  { label: 'lg', title: '常用对数', latex: '\\lg\\left(#0\\right)' },
  { label: 'α', title: '希腊字母 α', latex: '\\alpha' },
  { label: 'β', title: '希腊字母 β', latex: '\\beta' },
  { label: 'γ', title: '希腊字母 γ', latex: '\\gamma' },
  { label: 'δ', title: '希腊字母 δ', latex: '\\delta' },
  { label: 'ε', title: '希腊字母 ε', latex: '\\varepsilon' },
  { label: 'λ', title: '希腊字母 λ', latex: '\\lambda' },
  { label: 'μ', title: '希腊字母 μ', latex: '\\mu' },
  { label: 'ν', title: '希腊字母 ν', latex: '\\nu' },
  { label: 'σ', title: '希腊字母 σ', latex: '\\sigma' },
  { label: 'τ', title: '希腊字母 τ', latex: '\\tau' },
  { label: 'υ', title: '希腊字母 υ', latex: '\\upsilon' },
  { label: 'φ', title: '希腊字母 φ', latex: '\\varphi' },
  { label: 'χ', title: '希腊字母 χ', latex: '\\chi' },
  { label: 'ψ', title: '希腊字母 ψ', latex: '\\psi' },
  { label: 'ω', title: '希腊字母 ω', latex: '\\omega' },
  { label: 'Σ', title: '求和符号', latex: '\\sum ' },
  { label: '[ ]', title: '方括号分组', latex: '\\left[#0\\right]' },
  { label: '≤', title: '小于等于', latex: '\\le ' },
  { label: '≥', title: '大于等于', latex: '\\ge ' },
  { label: '≠', title: '不等于', latex: '\\ne ' },
  { label: '<', title: '小于', latex: '<' },
  { label: '>', title: '大于', latex: '>' },
];

export const QUICK_EXAMPLES: { name: string; latex: string; unit: string }[] = [
  { name: '梁弯矩', latex: '\\frac{1.2\\times 25\\times 6^{2}}{8}', unit: 'kN·m' },
  { name: '圆面积', latex: '\\frac{\\pi\\times 20^{2}}{4}', unit: 'mm²' },
  { name: '斜边长', latex: '\\sqrt{3^{2}+4^{2}}', unit: 'm' },
];

export const DEMO_VARIABLE_SEEDS: { name: string; description: string; unit: string; latex: string }[] = [
  {
    name: 'A1',
    description: '梁跨中弯矩',
    unit: 'kN·m',
    latex: '\\frac{1.2\\times 25\\times 6^{2}}{8}',
  },
  {
    name: 'B1',
    description: '梁端弯矩（1.2 倍跨中）',
    unit: 'kN·m',
    latex: 'A1\\times 1.2',
  },
];
