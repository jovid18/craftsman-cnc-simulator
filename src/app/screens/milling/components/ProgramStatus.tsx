import { HOLD_MESSAGE } from '@/app/services/drawing/read-result';
import type { Milling } from '../use-milling';

// G코드가 없을 때 그 까닭과 할 일을 알린다
export function ProgramStatus({ milling, onGoToDrawing }: { milling: Milling; onGoToDrawing: () => void }) {
  const { drawing, building, checking, buildErrors, error, project } = milling;
  if (drawing.busy || ((building || checking) && !drawing.hold))
    return (
      <div className="msg info" role="status">
        <span className="spin" />
        {drawing.busy || (building ? 'G코드를 만드는 중입니다…' : '고친 G코드를 검사하는 중입니다…')}
      </div>
    );
  const message = drawing.hold ? HOLD_MESSAGE : error || drawing.error || drawing.read?.fail;
  if (buildErrors.length && !drawing.hold)
    return (
      <div className="msg err" role="alert">
        <b>G코드를 만들지 못했습니다.</b>
        {buildErrors.map((e) => (
          <div key={e}>{e}</div>
        ))}
      </div>
    );
  if (project && !drawing.hold) return null;
  return (
    <div className="msg warn">
      {message || '먼저 도면을 고르세요. 공개도면 번호를 누르거나 도면 PDF · 모델(.STEP)을 열면 됩니다.'}{' '}
      <button type="button" className="small" onClick={onGoToDrawing}>
        ① 도면 입력으로 가기
      </button>
    </div>
  );
}
