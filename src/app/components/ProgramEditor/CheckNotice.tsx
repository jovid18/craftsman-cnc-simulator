import type { Check } from '@/app/services/simulation';

// 이보다 많으면 G코드가 아래로 밀리므로 개수만 알린다
const MAX_SHOWN = 3;

// 복사하거나 저장하기 전에 알 수 있게, 검사에 걸린 것만 G코드 위에 보여 준다
export function CheckNotice({ checks }: { checks: Check[] }) {
  const bad = checks.filter(([level]) => level !== 'ok');
  if (!bad.length) return null;
  const wrong = bad.some(([level]) => level === 'err');
  return (
    <div className={`msg ${wrong ? 'err' : 'warn'}`} role="alert">
      <b>{wrong ? '이 G코드를 그대로 쓰면 안 됩니다.' : '확인할 것이 있습니다.'}</b> ④ 가공 시뮬레이션에서 살펴보세요.
      {bad.slice(0, MAX_SHOWN).map(([, text]) => (
        <div key={text}>{text}</div>
      ))}
      {bad.length > MAX_SHOWN && <div>그 밖에 {bad.length - MAX_SHOWN}개가 더 있습니다.</div>}
    </div>
  );
}
