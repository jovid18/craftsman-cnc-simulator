import type { ExtraTool, MillingProject, MillingSettings, MillingStock } from '@/app/models/milling-project';
import { type Inspection, SAME_MM, shorten, TimingLog } from '../grading';
import type { Check } from '../simulation';
import type { Tool, ToolKind } from '../tool-list';
import { cutTools } from './build';
import { warning } from './check';
import { type Motion, parseNC, posAt } from './nc-parser';
import { mergeSet, XTYPES } from './settings';
import { cutMotion, type CutTools, type HeightMap, makeStock } from './stock';
import { Surface } from './surface';

export type GradeToolKind = 'spot' | 'drill' | 'fin' | 'tap' | 'ream' | 'cbore' | 'face';
export type GradeTool = Tool<GradeToolKind> & { d: number };
export interface MillingJob {
  stock: Required<MillingStock>;
  tools: GradeTool[];
}
const KINDS: [GradeToolKind, string][] = [
  ['spot', '센터드릴'],
  ['drill', '드릴'],
  ['fin', '엔드밀'],
  ['tap', '탭'],
  ['ream', '리머'],
  ['cbore', '카운터보어'],
  ['face', '페이스 밀'],
];
export const MILLING_TOOLS: ToolKind<GradeToolKind>[] = KINDS.map(([kind, name]) => ({
  kind,
  name,
  d: XTYPES[kind].def.d,
  makes: kind === 'spot' || kind === 'drill' || kind === 'fin',
}));
const NAMES = new Map(KINDS);

// 교재값
export const defaultMillingJob = (): MillingJob => ({
  stock: { w: 70, h: 70, t: 22, top: 0 },
  tools: [
    { no: 1, kind: 'spot', d: 3 },
    { no: 3, kind: 'drill', d: 8 },
    { no: 5, kind: 'fin', d: 10 },
  ],
});

/** 모의 정답과 다른 곳 */
export interface MillingGap {
  kind: 'under' | 'over';
  x: number;
  y: number;
}
export interface MillingRun extends Inspection {
  stock: HeightMap;
  surface: Surface;
}

// 채점기는 공구 표만 쓴다. 기본 공구 세 개는 쓰지 않는 번호로 치운다
function settingsOf(tools: GradeTool[]): MillingSettings {
  const base = mergeSet(null),
    extra = tools.map(({ no, kind, d }): ExtraTool => ({ ...XTYPES[kind].def, type: kind, use: true, no, d }));
  return { ...base, t1: { ...base.t1, no: -1 }, t3: { ...base.t3, no: -3 }, t5: { ...base.t5, no: -5 }, extra };
}

export function millingSetup(job: MillingJob) {
  const settings = settingsOf(job.tools);
  return { settings, tools: cutTools(settings), project: { stock: job.stock } as MillingProject };
}

// 1mm를 움직이는 동안 깎은 부피가 이보다 작으면 깎지 않은 것으로 본다 (mm³)
const IDLE_VOLUME = 0.03;

function cutAll(stock: HeightMap, motions: Motion[], tools: CutTools, names: Map<number, string>, log: TimingLog) {
  for (const m of motions) {
    if (m.type === 'rapid') {
      cutMotion(stock, m, 0, 1, tools);
      continue;
    }
    log.feed(m.tool, names.get(m.tool) ?? '', m.feed, m.dur);
    const n = Math.max(1, Math.ceil(m.len));
    for (let i = 0; i < n; i++) {
      const before = stock.removed;
      cutMotion(stock, m, i / n, (i + 1) / n, tools);
      if (stock.removed - before > (IDLE_VOLUME * m.len) / n) continue;
      const { x, y, z } = posAt(m, (i + 0.5) / n),
        r = (tools[m.tool]?.d ?? 0) / 2,
        again = z < stock.top && x > -r && y > -r && x < stock.W + r && y < stock.H + r;
      log.idle({ line: m.line }, again, m.dur / n);
    }
  }
}

// G코드 하나를 끝까지 돌려 에러와 시간을 본다
export function runMilling(job: MillingJob, text: string): MillingRun {
  const { settings, tools, project } = millingSetup(job),
    parsed = parseNC(text, settings),
    stock = makeStock(project),
    log = new TimingLog();
  cutAll(stock, parsed.mot, tools, new Map(job.tools.map((t) => [t.no, NAMES.get(t.kind)!])), log);

  const hits = [...stock.rapidLines].map((row): Check => [
      'err',
      `${row}행: 급속이송(G00) 중 소재와 충돌합니다`,
      { line: row - 1 },
    ]),
    wrong = parsed.warn.map((w): Check => {
      const [, message, at] = warning(w.replace('⚙ 엣지캠 설정에 없는 공구', '공구 표에 없는 공구'));
      return at ? ['err', message, at] : ['err', message];
    });
  if (!stock.removed) wrong.push(['err', '소재를 깎는 동작이 없습니다']);
  return {
    errors: [
      ...(hits.length ? shorten(hits, '충돌이') : [['ok', '급속이송(G00) 중 충돌 없음'] as const]),
      ...(wrong.length ? wrong : [['ok', '잘못 쓰거나 빠뜨린 코드 없음'] as const]),
    ],
    timing: log.result(parsed.mot.reduce((sum, m) => sum + m.dur, 0)),
    stock,
    surface: new Surface(parsed.mot, tools, job.stock.top, job.stock.t),
  };
}

const EPS = 1e-6;
// 옆면에서 이만큼 떨어진 곳을 본다. 허용 오차보다 조금 커야 한다
const EDGE_MM = SAME_MM + 0.01;
const GRID_MM = 0.5;
// 가장 가까운 공구 길이 이보다 멀면 덜 깎은 것이 아니라 빠뜨린 것이다
const SKIPPED_MM = 10;
const MAX_MEASURED = 300;
const mm = (v: number) => String(+v.toFixed(2));

interface Spot extends MillingGap {
  /** 정답과 학생의 높이 */
  want: number;
  got: number;
}

function* points(stock: MillingStock, surfaces: Surface[]): Generator<[number, number]> {
  for (let x = GRID_MM / 2; x < stock.w; x += GRID_MM)
    for (let y = GRID_MM / 2; y < stock.h; y += GRID_MM) yield [x, y];
  for (const s of surfaces) yield* s.edges(EDGE_MM);
}

// 가까이 있는 것끼리 한 곳으로 묶는다
function group(spots: Spot[]): Spot[][] {
  const cells = new Map<string, Spot[]>(),
    key = (kind: string, i: number, j: number) => `${kind}${i},${j}`;
  for (const s of spots) {
    const k = key(s.kind, Math.floor(s.x), Math.floor(s.y));
    cells.set(k, [...(cells.get(k) ?? []), s]);
  }
  const groups: Spot[][] = [];
  for (const [first, start] of cells) {
    if (!cells.delete(first)) continue;
    const found = [...start];
    for (const s of found)
      for (let di = -1; di <= 1; di++)
        for (let dj = -1; dj <= 1; dj++) {
          const k = key(s.kind, Math.floor(s.x) + di, Math.floor(s.y) + dj),
            near = cells.get(k);
          if (near && cells.delete(k)) found.push(...near);
        }
    groups.push(found);
  }
  return groups;
}

// 한 곳에서 가장 많이 다른 점. 옆으로 비켜난 거리와 깊이의 차이 가운데 작은 쪽이 실제로 어긋난 양이다
function worst(spots: Spot[], answer: Surface, student: Surface) {
  const step = Math.ceil(spots.length / MAX_MEASURED);
  let best = { size: -1, side: false, spot: spots[0], line: null as number | null, skipped: false };
  for (let i = 0; i < spots.length; i += step) {
    const spot = spots[i],
      { kind, x, y, want, got } = spot,
      [deep, shallow, z] = kind === 'under' ? [answer, student, want] : [student, answer, got],
      inner = deep.reach(x, y, z + SAME_MM),
      outer = shallow.reach(x, y, z + SAME_MM),
      side = outer.gap - inner.gap,
      depth = Math.abs(want - got),
      size = Math.min(side, depth);
    if (size <= best.size + 1e-3) continue;
    best = {
      size,
      side: side < depth,
      spot,
      line: kind === 'over' ? inner.line : student.reach(x, y, got + SAME_MM).line,
      skipped: kind === 'under' && got >= student.top - EPS && outer.gap > SKIPPED_MM,
    };
    if (kind === 'under' && best.side) best.line = outer.line;
  }
  return best;
}

// 다 깎은 모양을 비교한다. 방향, 순서, 나눠 깎은 횟수는 결과가 같으면 상관없다
export function compareMilling(
  { stock }: MillingJob,
  { surface: answer }: MillingRun,
  { surface: student }: MillingRun,
): { checks: Check[]; gaps: MillingGap[] } {
  const spots: Spot[] = [];
  for (const [x, y] of points(stock, [answer, student])) {
    if (x < 0 || y < 0 || x > stock.w || y > stock.h) continue;
    const got = student.height(x, y);
    if (got > answer.height(x, y, -SAME_MM) + SAME_MM + EPS)
      spots.push({ kind: 'under', x, y, got, want: answer.height(x, y) });
    else if (got < answer.height(x, y, SAME_MM) - SAME_MM - EPS)
      spots.push({ kind: 'over', x, y, got, want: answer.height(x, y) });
  }
  const found = group(spots)
    .map((g) => ({ kind: g[0].kind, ...worst(g, answer, student) }))
    .sort((a, b) => b.size - a.size)
    .map(({ kind, size, side, spot, line, skipped }): Check => {
      const where = `X${spot.x.toFixed(1)} Y${spot.y.toFixed(1)} 근처`;
      if (skipped) return ['err', `덜 깎음 – ${where}: 가공하지 않았습니다`];
      const amount = side
          ? `옆면이 ${mm(size)} mm ${kind === 'under' ? '남았습니다' : '더 깎였습니다'}`
          : `${mm(size)} mm ${kind === 'under' ? '얕습니다' : '깊습니다'}`,
        text = `${kind === 'under' ? '덜' : '더'} 깎음 – ${line == null ? '' : `${line + 1}행 근처, `}${where}: ${amount}`;
      return line == null ? ['err', text] : ['err', text, { line }];
    });
  return {
    checks: found.length ? shorten(found, '다른 곳이') : [['ok', '모의 정답과 결과물이 같습니다']],
    gaps: spots.map(({ kind, x, y }) => ({ kind, x, y })),
  };
}
