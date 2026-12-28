import type { CalcSettings } from '../lib/settings';
import type { InsertMode } from '../lib/wordBridge';
import { UnitSelect } from './UnitSelect';

interface SettingsPanelProps {
  settings: CalcSettings;
  onChange: (next: CalcSettings) => void;
  unit?: string;
  onUnitChange?: (unit: string) => void;
}

export function SettingsPanel({ settings, onChange, unit, onUnitChange }: SettingsPanelProps) {
  return (
    <div className="settings-body">
      <div className="settings-grid">
        {onUnitChange && (
          <label className="field">
            <span>结果单位</span>
            <UnitSelect value={unit ?? ''} onChange={onUnitChange} />
          </label>
        )}
        <label className="field">
          <span>小数位数</span>
          <select
            value={settings.decimals}
            onChange={(e) => onChange({ ...settings, decimals: Number(e.target.value) })}
          >
            {[0, 1, 2, 3, 4, 5, 6].map((n) => (
              <option key={n} value={n}>
                {n} 位
              </option>
            ))}
          </select>
        </label>
        <label className="field">
          <span>三角函数</span>
          <select
            value={settings.angleMode}
            onChange={(e) =>
              onChange({ ...settings, angleMode: e.target.value as 'deg' | 'rad' })
            }
          >
            <option value="deg">角度 (°)</option>
            <option value="rad">弧度 (rad)</option>
          </select>
        </label>
        <label className="field">
          <span>插入格式</span>
          <select
            value={settings.insertMode}
            onChange={(e) => onChange({ ...settings, insertMode: e.target.value as InsertMode })}
          >
            <option value="formatted">排版公式（推荐）</option>
            <option value="plain">纯文本算式</option>
            <option value="latex">LaTeX 源码</option>
          </select>
        </label>
        <label className="field">
          <span>数字显示方式</span>
          <select
            value={settings.numberFormat}
            onChange={(e) =>
              onChange({ ...settings, numberFormat: e.target.value as CalcSettings['numberFormat'] })
            }
          >
            <option value="fixed">固定小数位</option>
            <option value="auto">自动（极大/极小用科学计数）</option>
            <option value="scientific">科学计数法（如 8.30×10⁻⁶）</option>
          </select>
        </label>
        <label className="field">
          <span>下游计算精度</span>
          <select
            value={settings.calcPrecision}
            onChange={(e) =>
              onChange({
                ...settings,
                calcPrecision: e.target.value as CalcSettings['calcPrecision'],
              })
            }
          >
            <option value="full">全精度（推荐）</option>
            <option value="displayed">按显示值（与手算复核一致）</option>
          </select>
        </label>
        <label className="field full-col">
          <span>Word 联动刷新方式</span>
          <select
            value={settings.linkMode}
            onChange={(e) =>
              onChange({ ...settings, linkMode: e.target.value as 'auto' | 'manual' })
            }
          >
            <option value="auto">自动（变量变化立即刷新 Word）</option>
            <option value="manual">手动（点“全部刷新”后统一刷新）</option>
          </select>
        </label>
      </div>
      <label className="checkbox-row">
        <input
          type="checkbox"
          checked={settings.useThousands}
          onChange={(e) => onChange({ ...settings, useThousands: e.target.checked })}
        />
        <span>结果使用千分位分隔（例如 1,234.56）</span>
      </label>
    </div>
  );
}
