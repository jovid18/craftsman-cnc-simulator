import type { Milling } from '../use-milling';

// G코드를 만드는 중이거나 만들지 못했으면 알린다
export function ProgramStatus({ milling: { building, checking, buildErrors } }: { milling: Milling }) {
  if (building || checking)
    return (
      <div className="msg info" role="status">
        <span className="spin" />
        {building ? 'G코드를 만드는 중입니다…' : '고친 G코드를 검사하는 중입니다…'}
      </div>
    );
  if (!buildErrors.length) return null;
  return (
    <div className="msg err" role="alert">
      <b>G코드를 만들지 못했습니다.</b>
      {buildErrors.map((e) => (
        <div key={e}>{e}</div>
      ))}
    </div>
  );
}
