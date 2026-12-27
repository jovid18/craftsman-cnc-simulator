import type { Check } from '../simulation';
import type { FloorGap, MillingProgram } from './build';
import type { WallGap } from './walls';

// 한 종류가 이보다 많으면 나머지는 개수만 알린다
const MAX_GAPS = 5;
// 가장 가까운 공구 길이 이보다 멀면 덜 깎은 것이 아니라 빠뜨린 것이다
const SKIPPED_MM = 10;
const mm = (v: number) => String(+v.toFixed(2));
const NAMES = { over: '과절삭', under: '미절삭' } as const;

const isFloor = (g: WallGap | FloorGap): g is FloorGap => 'area' in g;

const isSkipped = (g: WallGap | FloorGap) => g.kind === 'under' && (isFloor(g) ? g.line == null : g.size >= SKIPPED_MM);
const partOf = (g: WallGap | FloorGap) => g.name.replace(' 바닥', '');

function gapCheck(g: WallGap | FloorGap): Check {
  if (isSkipped(g))
    return ['warn', `미절삭 – ${partOf(g)} X${g.x.toFixed(1)} Y${g.y.toFixed(1)} 근처: 가공하지 않았습니다`];
  const { kind, name, x, y, size, line } = g,
    level = kind === 'over' ? 'err' : 'warn',
    row = line == null ? '' : `${line + 1}행${kind === 'under' ? ' 근처' : ''}, `,
    where = `${NAMES[kind]} – ${row}${name}${isFloor(g) ? '' : ' 옆면'} X${x.toFixed(1)} Y${y.toFixed(1)} 근처`,
    amount = isFloor(g)
      ? `${mm(size)} mm ${kind === 'over' ? '더 깊음' : '덜 깊음'} (${mm(g.area)} mm²)`
      : `${mm(size)} mm ${kind === 'over' ? '파고듦' : '남음'}`,
    text = `${where}: ${amount}`;
  return line == null ? [level, text] : [level, text, { line }];
}

function gaps({ check: { walls, floors } }: MillingProgram, kind: WallGap['kind']): Check[] {
  const sides = walls.filter((w) => w.kind === kind).sort((a, b) => b.size - a.size),
    // 옆면이 남으면 그 앞의 바닥도 남는다. 같은 까닭을 두 번 알리지 않는다
    told = (f: FloorGap) =>
      sides.some(
        (w) => Math.hypot(w.x - f.x, w.y - f.y) < 3 || (isSkipped(f) && isSkipped(w) && partOf(w) === partOf(f)),
      ),
    flats = floors.filter((f) => f.kind === kind && !told(f)),
    found = [...sides, ...flats].map(gapCheck),
    rest = found.splice(MAX_GAPS);
  if (rest.length) found.push([rest[0][0], `${NAMES[kind]}이 ${rest.length}곳 더 있습니다`]);
  return found.length ? found : [['ok', `${NAMES[kind]} 없음`]];
}

function holeChecks({ check, project }: MillingProgram): Check[] {
  if (!project.holes?.length) return [['warn', '드릴 구멍 없음 — 센터드릴·드릴 공정 생략']];
  return check.holes.map(({ x, y, d, off, through, centered, line }): Check => {
    const name = `Ø${d} 구멍 (X${mm(x)} Y${mm(y)})`;
    if (off == null || line == null) return ['err', `${name}이 없습니다`];
    const at = { line },
      row = `${line + 1}행: ${name}`;
    if (off > 0.02) return ['err', `${row}의 위치가 ${mm(off)} mm 어긋났습니다`, at];
    if (!through) return ['warn', `${row}이 관통되지 않았습니다. 드릴 끝의 뾰족한 부분만큼 더 내려가야 합니다`, at];
    if (!centered) return ['warn', `${row}에 센터드릴을 먼저 찍지 않았습니다`, at];
    return ['ok', `${name} 관통 확인`];
  });
}

// 줄 번호가 있으면 그 줄로 갈 수 있다
export const warning = (text: string): Check => {
  const row = text.match(/^(\d+)행: /) ?? text.match(/줄에 소수점이 없습니다 \((\d+)/);
  return row ? ['warn', text, { line: Number(row[1]) - 1 }] : ['warn', text];
};

// 끝까지 가공한 결과를 도면과 비교해 문제를 모은다
export function checkResults(program: MillingProgram): Check[] {
  const { check, warn, parsed } = program;
  return [
    check.rapid
      ? [
          'err',
          `급속이송(G0) 중 소재와 충돌 ${check.rapid}곳 (행 ${check.rapidLines.slice(0, 8).join(', ')})`,
          { line: check.rapidLines[0] - 1 },
        ]
      : ['ok', '급속이송(G0) 중 충돌 없음'],
    ...gaps(program, 'over'),
    ...gaps(program, 'under'),
    ...holeChecks(program),
    ...warn.map((w): Check => ['warn', w]),
    ...parsed.warn.map(warning),
  ];
}
