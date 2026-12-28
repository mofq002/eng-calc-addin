import type { InsertMode } from './wordBridge';
import type { CalcPrecisionMode, NumberFormatMode } from './calculator';

export interface CalcSettings {
  decimals: number;
  useThousands: boolean;
  angleMode: 'deg' | 'rad';
  insertMode: InsertMode;
  linkMode: 'auto' | 'manual';
  numberFormat: NumberFormatMode;
  calcPrecision: CalcPrecisionMode;
}

export const DEFAULT_SETTINGS: CalcSettings = {
  decimals: 2,
  useThousands: true,
  angleMode: 'deg',
  insertMode: 'formatted',
  linkMode: 'auto',
  numberFormat: 'fixed',
  calcPrecision: 'full',
};

export function toCalcOptions(settings: CalcSettings) {
  return {
    decimals: settings.decimals,
    useThousands: settings.useThousands,
    angleMode: settings.angleMode,
    numberFormat: settings.numberFormat,
    calcPrecision: settings.calcPrecision,
  };
}
