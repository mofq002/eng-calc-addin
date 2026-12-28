import React, { useEffect, useRef } from 'react';
import 'mathlive';
import type { MathfieldLike } from '../types/mathlive';

export interface MathEditorProps {
  value: string;
  onChange: (latex: string) => void;
  onEqualsEntered?: () => void;
  onSubmit?: () => void;
  editorRef?: React.MutableRefObject<MathfieldLike | null>;
}

const mathliveGlobals = window as unknown as {
  MathfieldElement?: {
    fontsDirectory?: string;
    soundsDirectory?: string | null;
  };
};

if (mathliveGlobals.MathfieldElement) {
  const rawBase = import.meta.env.BASE_URL || '/';
  const base = rawBase.endsWith('/') ? rawBase : `${rawBase}/`;
  mathliveGlobals.MathfieldElement.fontsDirectory = `${base}mathlive/fonts`;
  mathliveGlobals.MathfieldElement.soundsDirectory = null;
}

export function MathEditor({
  value,
  onChange,
  onEqualsEntered,
  onSubmit,
  editorRef,
}: MathEditorProps) {
  const internalRef = useRef<MathfieldLike | null>(null);
  const lastValueRef = useRef<string>(value);
  const onChangeRef = useRef(onChange);
  const onEqualsRef = useRef(onEqualsEntered);
  const onSubmitRef = useRef(onSubmit);

  onChangeRef.current = onChange;
  onEqualsRef.current = onEqualsEntered;
  onSubmitRef.current = onSubmit;

  useEffect(() => {
    const el = internalRef.current;
    if (!el) return;

    if (editorRef) {
      editorRef.current = el;
    }

    el.value = value;
    lastValueRef.current = value;

    const handleInput = () => {
      const next = el.value ?? '';
      const prev = lastValueRef.current;
      lastValueRef.current = next;
      onChangeRef.current(next);

      if (/=\s*$/.test(next) && !/=\s*$/.test(prev)) {
        onEqualsRef.current?.();
      }
    };

    const handleKeyDown = (evt: KeyboardEvent) => {
      if (!onSubmitRef.current) return;
      if (evt.key === 'Enter' && (evt.ctrlKey || evt.metaKey || !evt.shiftKey)) {
        evt.preventDefault();
        onSubmitRef.current();
      }
    };

    el.addEventListener('input', handleInput);
    el.addEventListener('keydown', handleKeyDown);
    return () => {
      el.removeEventListener('input', handleInput);
      el.removeEventListener('keydown', handleKeyDown);
    };
  }, [editorRef]);

  useEffect(() => {
    const el = internalRef.current;
    if (!el) return;
    if (value !== lastValueRef.current) {
      el.value = value;
      lastValueRef.current = value;
    }
  }, [value]);

  return (
    <math-field
      ref={internalRef}
      className="math-editor-field"
      smart-fence="true"
      smart-superscript="true"
      math-virtual-keyboard-policy="manual"
      aria-label="公式输入框"
    />
  );
}
