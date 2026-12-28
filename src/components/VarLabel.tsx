import { variableDisplayParts } from '../lib/greek';

interface VarLabelProps {
  name: string;
  className?: string;
}

export function VarLabel({ name, className }: VarLabelProps) {
  const parts = variableDisplayParts(name);
  const content = (
    <>
      {parts.bracket ? '[' : ''}
      {parts.baseSymbol}
      {parts.sub ? <sub>{parts.sub}</sub> : null}
      {parts.bracket ? ']' : ''}
    </>
  );
  return (
    <span className={className} title={name}>
      {content}
    </span>
  );
}
