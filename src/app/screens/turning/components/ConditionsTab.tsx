import { defaultSettings } from '@/app/services/turning/project';
import type { Turning } from '../use-turning';
import { CuttingConditions, StockConditions } from './ConditionForm';

export function ConditionsTab({ turning }: { turning: Turning }) {
  const form = { settings: turning.conditions, onChange: turning.changeConditions };
  return (
    <div className="grid2">
      <div className="card">
        <div className="row spread">
          <h3>
            가공 설정 <span className="muted">모든 선반 도면에 적용됩니다</span>
          </h3>
          <button type="button" className="small" onClick={() => turning.changeConditions(defaultSettings())}>
            기본값으로
          </button>
        </div>
        <CuttingConditions {...form} />
      </div>
      <div className="card">
        <h3>소재 · 프로그램</h3>
        <StockConditions {...form} />
      </div>
    </div>
  );
}
