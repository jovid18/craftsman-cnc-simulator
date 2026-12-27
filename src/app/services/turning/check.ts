import type { Operation, TurningProject } from '@/app/models/turning-project';
import type { Check } from '../simulation';
import { type GeneratedPrograms, thrData } from './gcode';
import { fmt, nz, type Prim, primPts } from './geometry';
import type { NcWarning } from './nc-runner';
import { type ProgramTexts, TurningSimulation } from './simulation';

// 벽(단)과 공구 끝의 기울기 때문에 생기는 차이는 빼고 본다
const NEAR_MM = 0.4;
const TOLERANCE_MM = 0.08;
// 나사 골지름은 교재와 표마다 조금씩 다르다 (지름, mm)
const ROOT_TOLERANCE_MM = 0.2;

// 도면과 다르게 깎인 한 곳
export interface ShapeGap {
  kind: 'under' | 'over';
  /** 가장 많이 다른 곳의 Z와, 그곳의 지름 */
  z: number;
  actual: number;
  wanted: number;
  groove?: { zl: number; w: number };
}
// 한 종류가 이보다 많으면 나머지는 개수만 알린다
const MAX_GAPS = 5;

// 끝까지 깎은 소재의 반지름을 형상과 비교한다
export function compareShape(sim: TurningSimulation, prims: Prim[]): ShapeGap[] {
  const { project, op, stock } = sim,
    { s } = project,
    // 2차의 마지막 모서리는 척킹부 안쪽까지 이어진다
    length = op === 1 ? s.chuckL : Math.max(s.partL - s.chuckL, ...prims.map((p) => -p.b.z)),
    grooves = project[`op${op}`].grooves.map((g) => ({ zl: nz(g.zl, 0), w: nz(g.w, 0), d: nz(g.d, 0) })),
    threads = op === 2 ? project.op2.threads : [];
  const cells = Math.ceil(length / stock.dz),
    low = new Float64Array(cells + 1).fill(Infinity),
    high = new Float64Array(cells + 1).fill(-Infinity),
    near = Math.round(NEAR_MM / stock.dz);
  for (const p of prims)
    for (const q of [p.a, ...primPts(p, stock.dz / 2)]) {
      const at = Math.round(-q.z / stock.dz);
      for (let i = Math.max(0, at - near); i <= Math.min(cells, at + near); i++) {
        low[i] = Math.min(low[i], q.r);
        high[i] = Math.max(high[i], q.r);
      }
    }
  const gaps: (ShapeGap & { size: number; last: number })[] = [];
  for (let i = near; i <= cells - near; i++) {
    const z = -i * stock.dz,
      r = stock.r[Math.round((z - stock.zmin) / stock.dz)];
    const groove = grooves.find((g) => z >= g.zl - NEAR_MM && z <= g.zl + g.w + NEAR_MM);
    if (groove && (z < groove.zl + NEAR_MM || z > groove.zl + groove.w - NEAR_MM)) continue;
    // 나사산은 checkThreads가 본다. 나사 옆의 홈과 나사 앞뒤의 모따기는 여기서 본다
    const thread = !groove && threads.find((t) => z <= nz(t.zs, 0) + NEAR_MM && z >= nz(t.ze, 0) - 3);
    if (thread && (r <= high[i] || high[i] >= nz(thread.m, 0) / 2 - TOLERANCE_MM)) continue;
    const min = groove ? groove.d / 2 : low[i],
      max = groove ? min : high[i];
    if (!Number.isFinite(min)) continue;
    const kind = r > max ? 'under' : 'over',
      size = kind === 'under' ? r - max : min - r;
    if (size <= TOLERANCE_MM) continue;
    const here = { z, actual: r * 2, wanted: (kind === 'under' ? max : min) * 2, size, last: i },
      open = gaps.at(-1);
    // 벽 옆은 비교하지 않으므로 그만큼 떨어진 것은 같은 곳으로 본다
    if (open && open.kind === kind && open.groove === groove && i - open.last <= 2 * near + 2) {
      open.last = i;
      if (size > open.size + 0.01) Object.assign(open, here);
    } else gaps.push({ kind, groove, ...here });
  }
  return gaps;
}

// 그 홈에 바이트를 끝까지 넣은 줄
function grooveLine({ motions, env }: TurningSimulation, { zl, w }: { zl: number; w: number }, r: number) {
  return (
    motions.findLast((m) => {
      const q = m.pts[m.pts.length - 1];
      return (
        env.tools[m.tool] === 'groove' &&
        m.kind === 'feed' &&
        q.z > zl - NEAR_MM &&
        q.z < zl + w + NEAR_MM &&
        q.r < r + NEAR_MM
      );
    })?.line ?? null
  );
}

// 그 자리에 가장 가까운 곳에서 끝나는 절삭 줄
export function lineNear({ motions }: TurningSimulation, z: number, r: number): number | null {
  let best = 3,
    line: number | null = null;
  for (const m of motions)
    if (m.kind === 'feed') {
      const q = m.pts[m.pts.length - 1],
        d = Math.hypot(q.z - z, q.r - r);
      if (d <= best) [best, line] = [d, m.line];
    }
  return line;
}

// 그 자리를 지금 지름으로 깎은 줄
export function lineAt({ motions }: TurningSimulation, z: number, r: number): number | null {
  let best = 0.15,
    line: number | null = null;
  for (const m of motions)
    if (m.kind === 'feed' || m.kind === 'rapid')
      for (let i = 1; i < m.pts.length; i++) {
        const a = m.pts[i - 1],
          b = m.pts[i];
        if (z < Math.min(a.z, b.z) - 0.05 || z > Math.max(a.z, b.z) + 0.05) continue;
        const at =
          Math.abs(a.z - b.z) < 0.1
            ? Math.max(Math.min(a.r, b.r), Math.min(Math.max(a.r, b.r), r))
            : a.r + ((b.r - a.r) * (z - a.z)) / (b.z - a.z);
        if (Math.abs(at - r) <= best + 1e-3) [best, line] = [Math.abs(at - r), m.line];
      }
  return line;
}

const dia = (d: number) => `∅${fmt(Math.round(d * 100) / 100)}`;

function shapeChecks(sim: TurningSimulation, prims: Prim[]): Record<ShapeGap['kind'], Check[]> {
  const { op } = sim,
    out: Record<ShapeGap['kind'], Check[]> = { under: [], over: [] };
  // 단면보다 앞에 남은 토막
  let stub = 0;
  for (let i = 0; i < sim.stock.n; i++)
    if (sim.stock.zmin + i * sim.stock.dz > TOLERANCE_MM + sim.stock.dz) stub = Math.max(stub, sim.stock.r[i]);
  if (stub > TOLERANCE_MM) {
    const line = lineAt(sim, 0, stub),
      text = `미절삭 – ${op}차 앞면: Z0 앞에 ${dia(stub * 2)} 토막이 남았습니다. X0까지 깎아야 합니다`;
    out.under.push(line == null ? ['warn', text] : ['warn', text, { op, line }]);
  }
  for (const { kind, z, actual, wanted, groove } of compareShape(sim, prims)) {
    const name = kind === 'under' ? '미절삭' : '과절삭',
      size = `도면은 ${dia(wanted)}, 지금은 ${dia(actual)}`,
      cut = groove ? null : lineAt(sim, z, actual / 2),
      line = groove ? grooveLine(sim, groove, wanted / 2) : (cut ?? lineNear(sim, z, wanted / 2)),
      row = line == null ? '' : `${line + 1}행${cut == null && !groove ? ' 근처' : ''}, `;
    const where = groove
      ? `${op}차 ${row}홈 Z${fmt(groove.zl + groove.w)} ~ Z${fmt(groove.zl)}, Z${z.toFixed(1)} 근처`
      : `${op}차 ${row}Z${z.toFixed(1)} 근처`;
    const level = kind === 'under' ? 'warn' : 'err',
      text = `${name} – ${where}: ${size}`;
    out[kind].push(line == null ? [level, text] : [level, text, { op, line }]);
  }
  for (const kind of ['under', 'over'] as const) {
    const rest = out[kind].splice(MAX_GAPS);
    if (rest.length)
      out[kind].push([
        rest[0][0],
        `${op}차에 ${kind === 'under' ? '미절삭' : '과절삭'}이 ${rest.length}곳 더 있습니다`,
      ]);
  }
  return out;
}

// 같은 말이 줄마다 되풀이되면 다른 문제를 덮으므로 하나로 묶는다
export function warningChecks({ op, warnings }: TurningSimulation): Check[] {
  const points = warnings.filter((w) => w.kind === 'point'),
    one = (w: NcWarning): Check => ['warn', `${op}차 ${w.line + 1}행: ${w.msg}`, { op, line: w.line }];
  if (points.length < 2) return warnings.map(one);
  const rows = points.map((w) => w.line + 1),
    shown = rows.slice(0, 8).join(', ') + (rows.length > 8 ? ' …' : '');
  return [
    ...warnings.filter((w) => w.kind !== 'point').map(one),
    [
      'warn',
      `${op}차 ${rows.length}개 줄에 소수점이 없습니다 (${shown}행). 첫 줄은 ${points[0].msg.split(': ')[1]}`,
      { op, line: points[0].line },
    ],
  ];
}

// 나사산은 소재 모양으로 비교하지 않으므로 피치·바깥지름·골지름·길이를 본다
function checkThreads({ project, motions, stock }: TurningSimulation): Check[] {
  return project.op2.threads.flatMap((row): Check[] => {
    const [m, p, zs, ze] = [row.m, row.p, row.zs, row.ze].map((v) => (v === '' ? NaN : Number(v)));
    if (!(m > 0 && p > 0 && Number.isFinite(zs) && Number.isFinite(ze))) return [];
    const name = `나사 M${fmt(m)}×${fmt(p)}`,
      cuts = motions.filter(
        ({ kind, pts }) => kind === 'thread' && pts.some((q) => q.z < zs) && pts.some((q) => q.z > ze),
      );
    if (!cuts.length) return [['err', `2차: ${name} 가공이 없습니다`]];
    const wrong = (line: number, text: string): Check => [
      'err',
      `2차 ${line + 1}행: ${name} – ${text}`,
      { op: 2, line },
    ];
    const found: Check[] = [],
      pitch = cuts.find((c) => Math.abs(c.lead! - p) > 1e-6),
      points = cuts.flatMap(({ pts, line }) => pts.map((q) => ({ ...q, line }))),
      deepest = points.reduce((a, b) => (b.r < a.r ? b : a)),
      first = points.reduce((a, b) => (b.z > a.z ? b : a)),
      last = points.reduce((a, b) => (b.z < a.z ? b : a)),
      root = m - 2 * thrData(p).h;
    // 나사산 꼭대기는 깎이지 않고 남은 바깥지름이다
    let crest = 0;
    for (let i = 0; i < stock.n; i++) {
      const z = stock.zmin + i * stock.dz;
      if (z < zs - p && z > ze + NEAR_MM) crest = Math.max(crest, stock.r[i] * 2);
    }
    if (Math.abs(crest - m) > ROOT_TOLERANCE_MM)
      found.push(['err', `2차: ${name} – 나사 바깥지름이 ${dia(crest)}입니다. 도면은 ${dia(m)}`]);
    if (pitch) found.push(wrong(pitch.line, `피치가 ${fmt(pitch.lead!)}입니다`));
    if (Math.abs(deepest.r * 2 - root) > ROOT_TOLERANCE_MM)
      found.push(wrong(deepest.line, `골지름이 ∅${fmt(deepest.r * 2)}입니다. ∅${fmt(root)} 정도여야 합니다`));
    if (first.z < zs - TOLERANCE_MM)
      found.push(wrong(first.line, `Z${fmt(first.z)}에서 시작합니다. Z${fmt(zs)}부터 깎아야 합니다`));
    if (last.z > ze + TOLERANCE_MM)
      found.push(wrong(last.line, `Z${fmt(last.z)}에서 끝납니다. Z${fmt(ze)}까지 깎아야 합니다`));
    return found.length ? found : [['ok', `${name} 확인`]];
  });
}

// 1차와 2차를 끝까지 돌려 보고 문제를 모은다
export function checkTurning(
  project: TurningProject,
  texts: ProgramTexts,
  geometry: GeneratedPrograms['geo'],
  { ops = [1, 2], before }: { ops?: Operation[]; before?: string } = {},
): Check[] {
  const hits: Check[] = [],
    over: Check[] = [],
    threads: Check[] = [],
    under: Check[] = [],
    found: Check[] = [];
  for (const op of ops) {
    const sim = new TurningSimulation(project, op, texts, before);
    sim.end();
    hits.push(...sim.hits.map((h): Check => ['err', `${op}차 ${h.line + 1}행: ${h.msg}`, { op, line: h.line }]));
    const shape = shapeChecks(sim, geometry[`g${op}`].prims);
    over.push(...shape.over);
    under.push(...shape.under);
    if (op === 2) threads.push(...checkThreads(sim));
    found.push(...warningChecks(sim));
  }
  const orOk = (checks: Check[], text: string): Check[] => (checks.length ? checks : [['ok', text]]);
  return [
    ...orOk(hits, '급속이송(G00) 중 충돌 없음'),
    ...orOk(over, '과절삭 없음'),
    ...threads,
    ...orOk(under, '미절삭 없음'),
    ...found,
  ];
}
