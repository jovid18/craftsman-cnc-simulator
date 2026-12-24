import type { MillingProgram } from '@/app/services/milling/build';
import { RES_MM } from '@/app/services/milling/stock';

type Result = ['ok' | 'warn' | 'err', string];

const area = (cells: number) => (cells * RES_MM * RES_MM).toFixed(1);

export function checkResults({ check: c, warn, parsed, project }: MillingProgram): Result[] {
  const hole = project.holes?.[0];
  return [
    c.rapid
      ? ['err', `급속이송(G0) 중 소재와 충돌 ${c.rapid}곳 (행 ${c.rapidLines.slice(0, 8).join(', ')})`]
      : ['ok', '급속이송(G0) 중 충돌 없음'],
    c.under
      ? ['warn', `미절삭 ${area(c.under)} mm² (최대 ${c.maxU.toFixed(2)} mm 남음)`]
      : ['ok', '미절삭 없음 — 외곽·포켓 바닥이 모두 도면 깊이까지 가공됨'],
    c.over
      ? ['err', `과절삭 ${area(c.over)} mm² — 형상 안쪽을 깎음`]
      : ['ok', '과절삭 없음 — 모델(형상) 안쪽을 침범하지 않음'],
    !hole
      ? ['warn', '드릴 구멍 없음 — 센터드릴·드릴 공정 생략']
      : c.holeOk
        ? ['ok', `Ø${hole.d} 드릴 관통 확인`]
        : ['warn', '드릴 구멍이 관통되지 않음'],
    ...[...warn, ...parsed.warn].map((w): Result => ['warn', w]),
  ];
}

export function CheckResult({ program }: { program: MillingProgram }) {
  const results = checkResults(program),
    good = results.filter(([level]) => level === 'ok'),
    bad = results.filter(([level]) => level !== 'ok');
  return (
    <div className="card">
      <h3>검사 결과</h3>
      <div className="checkbox">
        {bad.map(([level, text]) => (
          <div key={text} className={`msg ${level}`}>
            {text}
          </div>
        ))}
        <details>
          <summary className="msg ok">
            {bad.length ? `나머지 ${good.length}개 정상` : `검사 ${good.length}개 모두 정상`}
          </summary>
          {good.map(([level, text]) => (
            <div key={text} className={`msg ${level}`}>
              {text}
            </div>
          ))}
          <div className="muted">
            끝까지 가공한 결과를 {RES_MM}mm 간격으로 형상과 비교했습니다. 경계 0.5mm는 뺍니다.
          </div>
        </details>
      </div>
    </div>
  );
}
