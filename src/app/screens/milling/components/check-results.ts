import type { MillingProgram } from '@/app/services/milling/build';
import { RES_MM } from '@/app/services/milling/stock';
import type { Check } from '@/app/services/simulation';

const area = (cells: number) => (cells * RES_MM * RES_MM).toFixed(1);

export function checkResults({ check: c, warn, parsed, project }: MillingProgram): Check[] {
  const hole = project.holes?.[0];
  return [
    c.rapid
      ? [
          'err',
          `급속이송(G0) 중 소재와 충돌 ${c.rapid}곳 (행 ${c.rapidLines.slice(0, 8).join(', ')})`,
          { line: c.rapidLines[0] - 1 },
        ]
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
    ...[...warn, ...parsed.warn].map((w): Check => ['warn', w]),
  ];
}
