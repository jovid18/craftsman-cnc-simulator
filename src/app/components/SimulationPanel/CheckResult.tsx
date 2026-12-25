import type { Check } from '@/app/services/simulation';

export function CheckResult({ checks }: { checks: Check[] }) {
  const good = checks.filter(([level]) => level === 'ok'),
    bad = checks.filter(([level]) => level !== 'ok');
  const list = (items: Check[]) =>
    items.map(([level, text]) => (
      <div key={text} className={`msg ${level}`}>
        {text}
      </div>
    ));
  return (
    <div className="card">
      <h3>검사 결과</h3>
      <div className="checkbox">
        {list(bad)}
        <details>
          <summary className="msg ok">
            {bad.length ? `나머지 ${good.length}개 정상` : `검사 ${good.length}개 모두 정상`}
          </summary>
          {list(good)}
        </details>
      </div>
    </div>
  );
}
