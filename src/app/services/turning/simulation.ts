import type { Operation, TurningProject, TurningToolKey } from '@/app/models/turning-project';
import type { Simulation } from '../simulation';
import { CHUCK_Z, type Pt } from './geometry';
import { type NcWarning, type RunEnv, runNC, type RunResult, type TurningMotion } from './nc-runner';
import { cutAt, makeStock, type RadialStock, stockFill, toolSpec } from './stock';

export type ToolMap = Record<number, TurningToolKey>;
export interface MachineEnv extends RunEnv {
  zmin: number;
  zmax: number;
  /** 1차 단면에서 깎아 낼 두께 */
  e1: number;
  jaw: Pt;
  tools: ToolMap;
}
export type ProgramTexts = Record<Operation, string>;
type OnCut = (amount: number, m: TurningMotion) => void;

const STOCK_STEP = 0.05;

export function machineEnv(prj: TurningProject, op: Operation): MachineEnv {
  const s = prj.s,
    Lp = s.partL,
    L1 = s.chuckL,
    R = s.stockD / 2;
  const e1 = Math.max(0, Math.min((s.stockL - Lp) / 2, s.faceOn ? s.faceZ : 0));
  const grip = prj.op1.segs.reduce((g, q) => (q.t === 'G01' && +q.x > 0 ? +q.x / 2 : g), R - 0.5);
  const jaw = op === 1 ? { z: Math.max(CHUCK_Z - 8, -(s.stockL - e1) + 12), r: R } : { z: -(Lp - L1) - 3, r: grip };
  const tools: ToolMap = {};
  for (const k of ['rough', 'finish', 'groove', 'thread'] as const) tools[s.tools[k].t] = k;
  Object.assign(tools, prj.moreTools);
  return {
    zmin: -(s.stockL + 12),
    zmax: Math.max(15, s.stockL - Lp + 8),
    e1,
    jaw,
    home: { x: Math.max(90, s.stockD + 40), z: 30 },
    rapid: 8000,
    smax: s.smax,
    tools,
  };
}

export function sweepMotion(S: RadialStock, m: TurningMotion, a: Pt, b: Pt, tools: ToolMap, onCut?: OnCut) {
  const type = tools[m.tool];
  if (!m.tool || !type) return;
  const tool = toolSpec(type);
  if (m.kind === 'thread') {
    const L = m.lead!,
      phase = m.phase!;
    if (!(L > 0)) return;
    const z0 = Math.min(a.z, b.z),
      z1 = Math.max(a.z, b.z);
    const k0 = Math.ceil((phase - z1) / L - 1e-9),
      k1 = Math.floor((phase - z0) / L + 1e-9);
    for (let k = k0; k <= k1; k++) {
      const z = phase - k * L;
      const f = z1 - z0 < 1e-9 ? 1 : (z - a.z) / (b.z - a.z);
      const c = cutAt(S, tool, z, a.r + (b.r - a.r) * f);
      if (c > 0) onCut?.(c, m);
    }
    return;
  }
  // 소재 칸 위에 공구를 놓아야 적힌 지름까지 깎인다. 칸 사이의 직선은 양 끝이 가장 깊다
  let acc = cutAt(S, tool, a.z, a.r) + cutAt(S, tool, b.z, b.r);
  const c0 = Math.ceil((Math.min(a.z, b.z) - S.zmin) / S.dz),
    c1 = Math.floor((Math.max(a.z, b.z) - S.zmin) / S.dz),
    back = b.z < a.z;
  for (let k = 0; k <= c1 - c0; k++) {
    const z = S.zmin + (back ? c1 - k : c0 + k) * S.dz;
    if (Math.abs(b.z - a.z) > 1e-9) acc += cutAt(S, tool, z, a.r + ((b.r - a.r) * (z - a.z)) / (b.z - a.z));
  }
  if (acc > 0) onCut?.(acc, m);
}

// 직접 고친 G코드는 해석하지 못할 수 있다. 그때는 까닭을 경고로 알린다
export function runProgram(text: string, env: MachineEnv): RunResult {
  try {
    return runNC(text, env);
  } catch (e) {
    console.error(e);
    return {
      mot: [],
      warns: [{ line: 0, msg: '해석 오류: ' + (e instanceof Error ? e.message : e) }],
      total: 0,
      blocks: [],
    };
  }
}

// 2차의 소재는 1차를 끝까지 깎은 뒤 돌려 물린 것이다
export function initialStock(prj: TurningProject, op: Operation, op1Text: string): RadialStock {
  const s = prj.s,
    env1 = machineEnv(prj, 1),
    S1 = makeStock(env1.zmin, env1.zmax, STOCK_STEP);
  stockFill(S1, -(s.stockL - env1.e1), env1.e1, s.stockD / 2);
  if (op === 1) return S1;
  for (const m of runProgram(op1Text, env1).mot)
    for (let i = 1; i < m.pts.length; i++) sweepMotion(S1, m, m.pts[i - 1], m.pts[i], env1.tools);
  return turnOver(prj, S1);
}

// 1차를 깎은 소재를 돌려 물린다
export function turnOver(prj: TurningProject, S1: RadialStock): RadialStock {
  const s = prj.s,
    env = machineEnv(prj, 2),
    S = makeStock(env.zmin, env.zmax, STOCK_STEP);
  for (let i = 0; i < S.n; i++) {
    const z1 = -s.partL - (S.zmin + i * S.dz),
      j = Math.round((z1 - S1.zmin) / S1.dz);
    if (j >= 0 && j < S1.n) {
      S.r[i] = S1.r[j];
      S.c[i] = S1.c[j];
      S.maxR = Math.max(S.maxR, S.r[i]);
    }
  }
  return S;
}

export function motionPos(m: TurningMotion, t: number): Pt {
  const c = m.cum;
  if (m.pts.length === 1 || t <= 0) return { ...m.pts[0] };
  if (t >= m.dur) return { ...m.pts[m.pts.length - 1] };
  let i = 1;
  while (i < c.length - 1 && c[i] < t) i++;
  const a = m.pts[i - 1],
    b = m.pts[i],
    f = c[i] - c[i - 1] > 0 ? (t - c[i - 1]) / (c[i] - c[i - 1]) : 1;
  return { z: a.z + (b.z - a.z) * f, r: a.r + (b.r - a.r) * f };
}

const copyStock = (S: RadialStock): RadialStock => ({ ...S, r: S.r.slice(), c: S.c.slice() });

export class TurningSimulation implements Simulation {
  readonly env: MachineEnv;
  readonly lines: string[];
  stock!: RadialStock;
  pos!: Pt;
  hits: NcWarning[] = [];
  /** 지금 하는 동작에서 지난 시간(초) */
  t = 0;
  index = 0;
  stopAtM00 = true;
  private readonly run: RunResult;
  private readonly stock0: RadialStock;
  private done = 0;
  private stepLine: number | null = null;

  constructor(
    readonly project: TurningProject,
    readonly op: Operation,
    texts: ProgramTexts,
    /** 2차 소재를 만드는 1차 G코드. 1차를 쓰지 않고 2차만 연습할 때 정답을 넣는다 */
    before = texts[1],
  ) {
    this.env = machineEnv(project, op);
    this.lines = texts[op].split(/\r?\n/);
    this.run = runProgram(texts[op], this.env);
    this.stock0 = initialStock(project, op, before);
    this.reset();
  }

  get motions() {
    return this.run.mot;
  }
  get warnings() {
    return this.run.warns;
  }
  get total() {
    return this.run.total;
  }
  get progress() {
    return this.done + this.t;
  }
  get finished() {
    return this.index >= this.motions.length;
  }
  // 지금 하고 있거나 방금 끝낸 동작
  private get currentIndex() {
    return this.t > 0 ? this.index : this.index - 1;
  }
  get current(): TurningMotion | null {
    return this.motions[this.currentIndex] ?? null;
  }
  get line() {
    return this.current?.line ?? null;
  }

  reset() {
    this.stock = copyStock(this.stock0);
    this.pos = { z: this.env.home.z, r: this.env.home.x / 2 };
    this.hits = [];
    this.index = 0;
    this.t = 0;
    this.done = 0;
    this.stepLine = null;
  }

  advance(amount: number) {
    let dt = amount;
    while (!this.finished) {
      const m = this.motions[this.index];
      if (this.t === 0 && this.stepLine != null && m.line !== this.stepLine) return this.stop();
      if (m.kind === 'stop') {
        this.index = m.end ? this.motions.length : this.index + 1;
        this.t = 0;
        if (this.stopAtM00 && m.code === 0) return this.stop();
        continue;
      }
      const rest = m.dur - this.t;
      if (dt < rest) {
        this.moveTo(m, this.t + dt);
        return true;
      }
      this.finish(m);
      dt -= rest;
      if (dt <= 0) break;
    }
    return this.finished ? this.stop() : true;
  }

  seek(time: number) {
    let s = 0,
      n = 0;
    while (n < this.motions.length && s + this.motions[n].dur <= time + 1e-6) s += this.motions[n++].dur;
    this.seekIndex(n);
  }

  // G70은 앞의 형상 줄을 다시 실행하므로 줄 번호가 되돌아갈 수 있다
  seekLine(line: number) {
    const last = this.motions.findLastIndex((m) => m.line === line);
    if (last >= 0) return this.seekIndex(last + 1);
    const next = this.motions.findIndex((m) => m.line > line);
    this.seekIndex(next < 0 ? this.motions.length : next);
  }

  // 그 공구가 시작점에 온 위치
  seekTool(tool: number) {
    const i = this.motions.findIndex((m) => m.tool === tool);
    if (i >= 0) this.seekIndex(this.lineStop(i));
  }

  stepBack() {
    let k = this.currentIndex;
    if (k < 0) return;
    const line = this.motions[k].line;
    while (k > 0 && this.motions[k - 1].line === line) k--;
    this.seekIndex(k);
  }

  stepForward() {
    if (this.finished) return false;
    const m = this.motions[this.index];
    // 움직이는 중에 또 누르면 그 줄을 바로 끝낸다
    if (this.stepLine != null || m.kind === 'stop') {
      this.seekIndex(this.lineStop(this.index));
      return false;
    }
    this.stepLine = m.line;
    return true;
  }

  end() {
    this.stepLine = null;
    this.seekIndex(this.motions.length);
  }

  pause() {
    this.stepLine = null;
  }

  private stop() {
    this.pause();
    return false;
  }

  // 같은 줄이 끝나는 곳
  private lineStop(k: number) {
    const line = this.motions[k].line;
    while (k < this.motions.length && this.motions[k].line === line) k++;
    return k;
  }

  // 동작 n개를 끝낸 위치로 간다. 뒤로 갈 때는 처음부터 다시 깎는다
  private seekIndex(n: number) {
    this.stepLine = null;
    if (n < this.index || (n === this.index && this.t > 0)) this.reset();
    while (this.index < n) {
      const m = this.motions[this.index];
      if (m.kind === 'stop') this.index++;
      else this.finish(m);
    }
  }

  private finish(m: TurningMotion) {
    this.moveTo(m, m.dur);
    this.done += m.dur;
    this.index++;
    this.t = 0;
  }

  private moveTo(m: TurningMotion, t1: number) {
    const c = m.cum,
      t0 = this.t;
    if (m.kind !== 'dwell' && m.kind !== 'stop') {
      let a = motionPos(m, t0),
        i = 1;
      while (i < c.length - 1 && c[i] <= t0) i++;
      for (;;) {
        const tt = Math.min(t1, c[i]),
          b = motionPos(m, tt);
        sweepMotion(this.stock, m, a, b, this.env.tools, (amount) => {
          if (m.kind === 'rapid' && amount > 0.02) this.hit(m.line, '급속 이송(G00) 중 소재와 충돌합니다!');
        });
        a = b;
        if (tt >= t1 - 1e-12 || i >= c.length - 1) break;
        i++;
      }
      const j = this.env.jaw;
      if (m.tool && a.z < j.z && Math.abs(a.r) < j.r + 12 && Math.abs(a.r) > j.r - 1)
        this.hit(m.line, '공구가 척(조)과 충돌할 위험이 있습니다!');
    }
    this.t = t1;
    this.pos = motionPos(m, t1);
  }

  private hit(line: number, msg: string) {
    if (!this.hits.some((h) => h.line === line && h.msg === msg)) this.hits.push({ line, msg });
  }
}
