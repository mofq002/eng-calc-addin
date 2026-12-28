import { useState } from 'react';
import { Calculator, Check, X } from 'lucide-react';
import App from '../App';

type StartupStage = 'asking' | 'declined' | 'loaded';

export function StartupGate() {
  const [stage, setStage] = useState<StartupStage>('asking');

  if (stage === 'loaded') {
    return <App />;
  }

  if (stage === 'declined') {
    return (
      <div className="startup-closed-page">
        <div className="startup-closed-card">
          <div className="startup-closed-icon">
            <X size={22} />
          </div>
          <div className="startup-closed-title">已暂不加载插件</div>
          <p className="startup-closed-desc">
            工程计算书公式助手当前未加载，不会读取或同步当前文档数据。
            <br />
            需要使用时点击下方按钮重新确认加载；也可以直接关闭 Word 右侧的插件面板。
          </p>
          <button
            type="button"
            className="primary-btn full-width"
            onClick={() => setStage('asking')}
          >
            重新加载插件
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="startup-overlay">
      <div
        className="startup-dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby="startup-dialog-title"
      >
        <div className="startup-head">
          <span className="startup-icon">
            <Calculator size={18} />
          </span>
          <div>
            <div id="startup-dialog-title" className="startup-title">
              工程计算书公式助手
            </div>
            <div className="startup-subtitle">加载前请确认</div>
          </div>
        </div>

        <div className="startup-question">是否现在加载插件？</div>
        <p className="startup-desc">
          同意后将打开公式计算面板，可使用类 MathType 公式输入、变量联动、常用工程公式、
          条件结论和 Word 原生公式等功能。
        </p>
        <p className="startup-privacy">
          变量、结论等数据只保存在当前 Word 文档内部，不会上传你的计算书内容。
        </p>

        <div className="startup-actions">
          <button
            type="button"
            className="primary-btn full-width"
            autoFocus
            onClick={() => setStage('loaded')}
          >
            <Check size={15} />
            同意加载
          </button>
          <button
            type="button"
            className="secondary-btn full-width"
            onClick={() => setStage('declined')}
          >
            <X size={15} />
            暂不加载
          </button>
        </div>
      </div>
    </div>
  );
}
