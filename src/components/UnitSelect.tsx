import { useEffect, useState } from 'react';
import { COMMON_UNITS, UNIT_GROUPS } from '../lib/units';

interface UnitSelectProps {
  value: string;
  onChange: (unit: string) => void;
  allowEmpty?: boolean;
  placeholder?: string;
}

const CUSTOM_VALUE = '__custom__';

export function UnitSelect({
  value,
  onChange,
  allowEmpty = true,
  placeholder = '输入自定义单位',
}: UnitSelectProps) {
  const [customOpen, setCustomOpen] = useState(false);

  const isCustomValue = value !== '' && !COMMON_UNITS.includes(value);

  useEffect(() => {
    if (customOpen && value !== '' && COMMON_UNITS.includes(value)) {
      setCustomOpen(false);
    }
  }, [value, customOpen]);

  const showCustom = customOpen || isCustomValue;

  return (
    <>
      <select
        value={showCustom ? CUSTOM_VALUE : value}
        onChange={(e) => {
          const next = e.target.value;
          if (next === CUSTOM_VALUE) {
            setCustomOpen(true);
          } else {
            setCustomOpen(false);
            onChange(next);
          }
        }}
      >
        {allowEmpty && <option value="">（不填单位）</option>}
        {UNIT_GROUPS.map((group) => (
          <optgroup key={group.label} label={group.label}>
            {group.units.map((unit) => (
              <option key={unit} value={unit}>
                {unit}
              </option>
            ))}
          </optgroup>
        ))}
        <option value={CUSTOM_VALUE}>自定义…</option>
      </select>
      {showCustom && (
        <input
          type="text"
          value={value}
          placeholder={placeholder}
          onChange={(e) => onChange(e.target.value)}
        />
      )}
    </>
  );
}
