import type { Operation } from '@/app/models/turning-project';
import { hasError, type Timing } from '../grading';
import {
  buildSuggestions,
  type Candidate,
  feedCandidates,
  idleCandidates,
  type LineWork,
  noSuggestions,
  type Suggestions,
} from '../suggest';
import { compareTurning, isWritten, type TurningJob, turningProject, type TurningRun, runTurning } from './grade';
import type { Pt } from './geometry';
import type { TurningMotion } from './nc-runner';
import { machineEnv, type ProgramTexts, runProgram, sweepMotion, TurningSimulation } from './simulation';

// 급속으로 움직일 때 소재와 띄울 거리
const CLEAR_MM = 2;

// 소재 쪽으로 옮겨 지나가 보고, 닿는 것이 없어야 한다
function isClear({ stock, env }: TurningSimulation, m: TurningMotion) {
  const [a, b] = [m.pts[0], m.pts.at(-1)!];
  if (Math.abs(a.z - b.z) > 1e-6 && Math.abs(a.r - b.r) > 1e-6) return false;
  const copy = { ...stock, r: stock.r.slice(), c: stock.c.slice() };
  let cut = 0;
  for (const [dz, dr] of [
    [0, -CLEAR_MM],
    [-CLEAR_MM, 0],
  ]) {
    const near = (p: Pt) => ({ z: p.z + dz, r: p.r + dr });
    sweepMotion(copy, m, near(a), near(b), env.tools, (amount) => (cut += amount));
  }
  return cut === 0;
}

function lineWork(sim: TurningSimulation, idles: Timing['idles']): LineWork[] {
  const out: LineWork[] = [];
  sim.reset();
  for (const m of sim.motions) {
    if (m.kind === 'stop') continue;
    const [a, b] = [m.pts[0], m.pts.at(-1)!];
    let row = out.at(-1);
    if (row?.line !== m.line) {
      const idle = idles.filter((i) => i.line === m.line && i.op === sim.op).reduce((s, i) => s + i.seconds, 0);
      row = { line: m.line, feed: 0, idle, clear: true, start: [a.z, a.r], end: [] };
      out.push(row);
    }
    row.end = [b.z, b.r];
    if (m.kind !== 'rapid') {
      row.feed += m.dur;
      if (row.idle > 0) row.clear &&= isClear(sim, m);
    }
    for (let i = 1; i < m.pts.length; i++) sweepMotion(sim.stock, m, m.pts[i - 1], m.pts[i], sim.env.tools);
  }
  return out;
}

// G71·G70이 다시 읽는 형상 줄
function contourLines(text: string): (line: number) => boolean {
  const lines = text.split(/\r?\n/),
    at = (n: string) => lines.findIndex((l) => new RegExp(`^\\s*N0*${Number(n)}(?!\\d)`, 'i').test(l)),
    spans = [...text.matchAll(/G7[0-3]\b[^\n]*?P\s*(\d+)\s*Q\s*(\d+)/gi)].map(([, p, q]) => [at(p), at(q)]);
  return (line) => spans.some(([a, b]) => a >= 0 && line >= a && line <= b);
}
const toolOf = (line: string) => {
  const t = Number(line.match(/T\s*(\d+)/i)?.[1] ?? 0);
  return t ? (t >= 100 ? Math.floor(t / 100) : t) : null;
};

/** answer가 있으면 정답보다 느린 이송도 추천한다 */
export function suggestTurning(job: TurningJob, texts: ProgramTexts, before: TurningRun, answer?: Timing): Suggestions {
  if (hasError(before.errors)) return noSuggestions(texts);
  const project = turningProject(job),
    ops = ([1, 2] as Operation[]).filter((op) => isWritten(texts[op])),
    candidates = ops.flatMap((op): Candidate[] => [
      ...idleCandidates(
        op,
        texts[op],
        lineWork(new TurningSimulation(project, op, texts), before.timing.idles),
        contourLines(texts[op]),
      ),
      ...(answer ? feedCandidates(op, texts[op], toolOf, before.timing, answer) : []),
    ]);
  return buildSuggestions({
    texts,
    before,
    candidates,
    dialect: { cycles: [32, 90, 92, 94], coords: /[XZUW]\s*[-+.\d]/i },
    time: (t) => ops.reduce((s, op) => s + runProgram(t[op], machineEnv(project, op)).total, 0),
    run: (t) => runTurning(job, t),
    sameResult: (a, b) => !hasError(compareTurning(job, a, b).checks),
  });
}
