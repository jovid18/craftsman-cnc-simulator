import type { Operation, TurningProject, TurningToolKey } from '@/app/models/turning-project';
import { type Inspection, SAME_MM, shorten, TimingLog } from '../grading';
import type { Check } from '../simulation';
import type { Tool, ToolKind } from '../tool-list';
import { lineAt, lineNear, warningChecks } from './check';
import { fmt } from './geometry';
import type { TurningMotion } from './nc-runner';
import { blankProject } from './project';
import { initialStock, type ProgramTexts, sweepMotion, TurningSimulation, turnOver } from './simulation';
import type { RadialStock } from './stock';
import { TOOL_NAMES } from './tool-names';

export interface TurningJob {
  stockD: number;
  stockL: number;
  partL: number;
  chuckL: number;
  tools: Tool<TurningToolKey>[];
}
const KEYS: TurningToolKey[] = ['rough', 'finish', 'groove', 'thread'];
export const TURNING_TOOLS: ToolKind<TurningToolKey>[] = KEYS.map((kind) => ({
  kind,
  name: TOOL_NAMES[kind],
  makes: true,
}));
// 교재값
export function defaultTurningJob(): TurningJob {
  const { stockD, stockL, partL, chuckL, tools } = blankProject().s;
  return {
    stockD,
    stockL,
    partL,
    chuckL,
    tools: KEYS.map((kind) => ({ no: tools[kind].t, kind })),
  };
}
export const isWritten = (text: string) => text.trim() !== '';

/** 모의 정답과 다른 곳. 마지막에 깎은 쪽의 좌표다 */
export interface TurningGap {
  kind: 'under' | 'over';
  /** 다른 구간 */
  from: number;
  to: number;
  z: number;
  actual: number;
  wanted: number;
}
interface ThreadCut {
  op: Operation;
  line: number;
  lead: number;
  start: number;
  end: number;
  root: number;
}
export interface TurningRun extends Inspection {
  sims: Partial<Record<Operation, TurningSimulation>>;
  /** 나사를 빼고 다 깎은 모양 */
  shape: RadialStock;
  threads: ThreadCut[];
}
export const lastOp = ({ sims }: TurningRun): Operation => (sims[2] ? 2 : 1);

export function turningProject({ tools, ...size }: TurningJob): TurningProject {
  const project = blankProject(),
    { s } = project;
  Object.assign(s, size);
  // 목록에 없는 종류는 G코드에 쓸 수 없는 번호로 치운다
  KEYS.forEach((kind, i) => (s.tools[kind].t = tools.find((t) => t.kind === kind)?.no ?? -1 - i));
  project.moreTools = Object.fromEntries(tools.map((t) => [t.no, t.kind]));
  return project;
}

const radiusAt = (S: RadialStock, z: number) => S.r[Math.round((z - S.zmin) / S.dz)] ?? 0;
const IDLE_AREA = 0.002;

// 나사산은 시작점에 따라 자리가 달라지므로 모양이 아니라 피치·골지름·길이로 비교한다
function threadCuts(op: Operation, motions: TurningMotion[], shape: RadialStock): ThreadCut[] {
  const found: ThreadCut[] = [];
  for (const m of motions) {
    if (m.kind !== 'thread') continue;
    const root = Math.min(...m.pts.map((q) => q.r));
    let start = -Infinity,
      end = Infinity;
    for (const q of m.pts.flatMap((b, i) => {
      const a = m.pts[Math.max(0, i - 1)],
        n = Math.max(1, Math.ceil(Math.abs(b.z - a.z) / shape.dz));
      return Array.from({ length: n + 1 }, (_, k) => a.z + ((b.z - a.z) * k) / n);
    }))
      if (radiusAt(shape, q) > root) {
        start = Math.max(start, q);
        end = Math.min(end, q);
      }
    if (start < end) continue;
    const same = found.find((t) => Math.abs(t.lead - m.lead!) < 1e-6 && t.start > end && t.end < start);
    if (same) {
      if (root < same.root) Object.assign(same, { root, line: m.line });
      same.start = Math.max(same.start, start);
      same.end = Math.min(same.end, end);
    } else found.push({ op, line: m.line, lead: m.lead!, start, end, root });
  }
  return found;
}

// 1차와 2차를 끝까지 돌려 에러와 시간을 본다
export function runTurning(job: TurningJob, texts: ProgramTexts): TurningRun {
  const project = turningProject(job),
    names = new Map(job.tools.map((t) => [t.no, TOOL_NAMES[t.kind]])),
    log = new TimingLog(),
    ops = ([1, 2] as const).filter((op) => isWritten(texts[op])),
    sims: TurningRun['sims'] = {},
    threads: ThreadCut[] = [],
    hits: Check[] = [],
    wrong: Check[] = [];
  let shape = initialStock(project, 1, ''),
    total = 0;
  for (const op of [1, 2] as const) {
    if (op === 2) {
      if (!ops.includes(2)) break;
      shape = turnOver(project, shape);
    }
    if (!ops.includes(op)) continue;
    const sim = new TurningSimulation(project, op, texts),
      { env } = sim,
      face = op === 1 ? env.e1 : job.stockL - job.partL;
    sim.end();
    sims[op] = sim;
    total += sim.total;
    hits.push(...sim.hits.map((h): Check => ['err', `${op}차 ${h.line + 1}행: ${h.msg}`, { op, line: h.line }]));
    wrong.push(
      ...warningChecks(sim).map(([, text, at]): Check => [text.includes('무시합니다') ? 'warn' : 'err', text, at]),
    );

    let removed = 0;
    const unknown = new Set<number>();
    for (const m of sim.motions) {
      if (m.kind !== 'feed' && m.kind !== 'rapid' && m.kind !== 'thread') continue;
      if (m.kind !== 'rapid') {
        if (!env.tools[m.tool] && !unknown.has(m.tool)) {
          unknown.add(m.tool);
          const what = m.tool
            ? `T${String(m.tool).padStart(2, '0')}는 공구 표에 없는 공구입니다`
            : '공구를 부르지 않았습니다';
          wrong.push(['err', `${op}차 ${m.line + 1}행: ${what}`, { op, line: m.line }]);
        }
        log.feed(m.tool, names.get(m.tool) ?? '', +(m.kind === 'thread' ? m.lead! : m.F).toFixed(3), m.dur);
      }
      if (m.kind === 'thread') {
        removed++;
        continue;
      }
      for (let i = 1; i < m.pts.length; i++) {
        const [a, b] = [m.pts[i - 1], m.pts[i]];
        let cut = 0;
        sweepMotion(shape, m, a, b, env.tools, (amount) => (cut += amount));
        removed += cut;
        if (m.kind === 'rapid' || cut > IDLE_AREA) continue;
        const again = Math.max(a.z, b.z) <= face && Math.max(a.r, b.r) < job.stockD / 2;
        log.idle({ op, line: m.line }, again, m.cum[i] - m.cum[i - 1]);
      }
    }
    if (!removed) wrong.push(['err', `${op}차: 소재를 깎는 동작이 없습니다`]);
    threads.push(...threadCuts(op, sim.motions, shape));
  }
  if (!ops.length) wrong.push(['err', '소재를 깎는 동작이 없습니다']);
  return {
    errors: [
      ...(hits.length ? shorten(hits, '충돌이') : [['ok', '급속이송(G00) 중 충돌 없음'] as const]),
      ...(wrong.length ? wrong : [['ok', '잘못 쓰거나 빠뜨린 코드 없음'] as const]),
    ],
    timing: log.result(total),
    sims,
    shape,
    threads,
  };
}

function findGaps(answer: RadialStock, student: RadialStock): TurningGap[] {
  const gaps: (TurningGap & { size: number; last: number })[] = [],
    reach = Math.round(SAME_MM / answer.dz),
    limit = SAME_MM / 2 + 1e-4;
  for (let i = 0; i < answer.n; i++) {
    // 곧은 벽은 한 칸만 옆으로 가도 지름이 크게 달라진다. 옆 칸까지 보고 길이의 오차로 다룬다
    const near = answer.r.subarray(Math.max(0, i - reach), i + reach + 1),
      low = Math.min(...near),
      high = Math.max(...near),
      r = student.r[i],
      size = Math.max(r - high, low - r);
    if (size <= limit) continue;
    const kind = r > high ? 'under' : 'over',
      z = answer.zmin + i * answer.dz,
      here = { z, actual: r * 2, wanted: (kind === 'under' ? high : low) * 2, size },
      open = gaps.at(-1);
    if (open?.kind === kind && i - open.last <= 3) {
      open.last = i;
      open.to = z;
      if (size > open.size + 1e-3) Object.assign(open, here);
    } else gaps.push({ kind, from: z, to: z, last: i, ...here });
  }
  return gaps.map(({ kind, from, to, z, actual, wanted }) => ({ kind, from, to, z, actual, wanted }));
}

const dia = (d: number) => `∅${fmt(Math.round(d * 100) / 100)}`;

function gapCheck(job: TurningJob, run: TurningRun, gap: TurningGap): Check {
  const { kind, z, actual, wanted } = gap,
    last = lastOp(run),
    // 2차 좌표에서 척에 물린 쪽은 1차에서 깎은 곳이다
    op = last === 2 && run.sims[1] && z < -(job.partL - job.chuckL) - SAME_MM ? 1 : last,
    at = op === last ? z : -job.partL - z,
    sim = run.sims[op],
    exact = sim ? lineAt(sim, at, actual / 2) : null,
    line = exact ?? (sim ? lineNear(sim, at, wanted / 2) : null),
    row = line == null ? '' : `${line + 1}행${exact == null ? ' 근처' : ''}, `,
    text = `${kind === 'under' ? '덜' : '더'} 깎음 – ${op}차 ${row}Z${at.toFixed(1)} 근처: 정답은 ${dia(wanted)}, 학생은 ${dia(actual)}`;
  return line == null ? ['err', text] : ['err', text, { op, line }];
}

// 골지름은 교재와 표마다 조금씩 다르다 (지름, mm)
const ROOT_MM = 0.2;
const THREAD_END_MM = 0.1;

function threadChecks(answer: ThreadCut[], student: ThreadCut[]): Check[] {
  const left = [...student],
    out: Check[] = [];
  for (const want of answer) {
    const name = `나사 (피치 ${fmt(want.lead)}, Z${want.start.toFixed(1)} ~ Z${want.end.toFixed(1)})`,
      i = left.findIndex((t) => t.op === want.op && t.start > want.end && t.end < want.start);
    if (i < 0) {
      out.push(['err', `${want.op}차: ${name} 가공이 없습니다`]);
      continue;
    }
    const [got] = left.splice(i, 1),
      wrong = (text: string) =>
        out.push(['err', `${got.op}차 ${got.line + 1}행: ${name} – ${text}`, { op: got.op, line: got.line }]),
      before = out.length;
    if (Math.abs(got.lead - want.lead) > 1e-6) wrong(`피치가 ${fmt(got.lead)}입니다`);
    if (Math.abs(got.root - want.root) * 2 > ROOT_MM)
      wrong(`골지름이 ${dia(got.root * 2)}입니다. 정답은 ${dia(want.root * 2)}`);
    if (Math.abs(got.start - want.start) > THREAD_END_MM) wrong(`Z${got.start.toFixed(1)}에서 시작합니다`);
    if (Math.abs(got.end - want.end) > THREAD_END_MM) wrong(`Z${got.end.toFixed(1)}에서 끝납니다`);
    if (out.length === before) out.push(['ok', `${name} 확인`]);
  }
  for (const t of left)
    out.push(['err', `${t.op}차 ${t.line + 1}행: 정답에 없는 나사를 깎았습니다`, { op: t.op, line: t.line }]);
  return out;
}

// 다 깎은 모양을 비교한다. 순서와 나눠 깎은 횟수는 결과가 같으면 상관없다
export function compareTurning(
  job: TurningJob,
  answer: TurningRun,
  student: TurningRun,
): { checks: Check[]; gaps: TurningGap[] } {
  const missing = ([1, 2] as const).filter((op) => !answer.sims[op] !== !student.sims[op]);
  if (missing.length)
    return {
      checks: missing.map((op): Check => [
        'err',
        answer.sims[op] ? `${op}차 G코드가 없습니다` : `모의 정답에는 ${op}차 G코드가 없어서 비교할 수 없습니다`,
      ]),
      gaps: [],
    };
  const gaps = findGaps(answer.shape, student.shape),
    found = shorten(
      gaps
        .toSorted((a, b) => Math.abs(b.actual - b.wanted) - Math.abs(a.actual - a.wanted))
        .map((g) => gapCheck(job, student, g)),
      '다른 곳이',
    );
  return {
    checks: [
      ...(found.length ? found : [['ok', '모의 정답과 모양이 같습니다'] as const]),
      ...threadChecks(answer.threads, student.threads),
    ],
    gaps,
  };
}
