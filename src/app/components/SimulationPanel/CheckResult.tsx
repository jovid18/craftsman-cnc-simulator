import type { Check, CheckPlace } from '@/app/services/simulation';

export function CheckResult({ checks, onGo }: { checks: Check[]; onGo: (at: CheckPlace) => void }) {
  const good = checks.filter(([level]) => level === 'ok'),
    bad = checks.filter(([level]) => level !== 'ok');
  return (
    <div className="card">
      <h3>검사 결과</h3>
      <div className="checkbox">
        <CheckList checks={bad} onGo={onGo} />
        <details>
          <summary className="msg ok">
            {bad.length ? `나머지 ${good.length}개 정상` : `검사 ${good.length}개 모두 정상`}
          </summary>
          <CheckList checks={good} onGo={onGo} />
        </details>
      </div>
    </div>
  );
}

// 줄을 아는 문제는 누르면 그 줄로 간다
function CheckList({ checks, onGo }: { checks: Check[]; onGo: (at: CheckPlace) => void }) {
  return checks.map(([level, text, at]) =>
    at ? (
      <button
        key={text}
        type="button"
        className={`msg ${level}`}
        title="누르면 그 줄로 갑니다"
        onClick={() => onGo(at)}
      >
        {text}
      </button>
    ) : (
      <div key={text} className={`msg ${level}`}>
        {text}
      </div>
    ),
  );
}
