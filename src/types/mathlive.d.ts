import type { DetailedHTMLProps, HTMLAttributes } from 'react';

declare module 'react' {
  namespace JSX {
    interface IntrinsicElements {
      'math-field': DetailedHTMLProps<
        HTMLAttributes<HTMLElement> & {
          'virtual-keyboard-mode'?: string;
          'math-virtual-keyboard-policy'?: string;
          'smart-fence'?: string;
          'smart-superscript'?: string;
          readonly?: boolean;
        },
        HTMLElement
      >;
    }
  }
}

export interface MathfieldLike extends HTMLElement {
  value: string;
  insert: (latex: string, options?: { focus?: boolean; feedback?: boolean }) => boolean;
  executeCommand: (command: string | [string, ...unknown[]]) => boolean;
  getValue: (format?: string) => string;
  focus: () => void;
}
