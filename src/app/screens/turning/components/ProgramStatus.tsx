import type { Turning } from '../use-turning';

// 형상에 고칠 곳이 있으면 알린다
export function ProgramStatus({ turning: { messages }, onGoToShape }: { turning: Turning; onGoToShape: () => void }) {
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
