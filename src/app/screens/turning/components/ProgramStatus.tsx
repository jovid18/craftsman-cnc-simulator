import { HOLD_MESSAGE } from '@/app/services/drawing/read-result';
import type { Turning } from '../use-turning';

// G코드를 내보낼 수 없거나 형상에 고칠 곳이 있으면 알린다
export function ProgramStatus({
  turning: { drawing, messages },
  onGoToDrawing,
  onGoToShape,
}: {
  turning: Turning;
  onGoToDrawing: () => void;
  onGoToShape: () => void;
}) {
  if (drawing.busy)
    return (
      <div className="msg info" role="status">
        <span className="spin" />
        {drawing.busy}
      </div>
    );
  if (drawing.hold)
    return (
      <div className="msg warn">
        {HOLD_MESSAGE}{' '}
        <button type="button" className="small" onClick={onGoToDrawing}>
          ① 도면 입력으로 가기
        </button>
      </div>
    );
  const errors = messages.filter(([level]) => level === 'err');
  if (!errors.length) return null;
  return (
    <div className="msg err" role="alert">
      <b>형상에 고칠 곳이 있어 이 G코드를 그대로 쓰면 안 됩니다.</b>
      {errors.map(([, text]) => (
        <div key={text}>{text}</div>
      ))}
      <button type="button" className="small" onClick={onGoToShape}>
        ② 형상으로 가기
      </button>
    </div>
  );
}
