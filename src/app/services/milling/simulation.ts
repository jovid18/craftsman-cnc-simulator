import type { Simulation } from '../simulation';
import type { MillingProgram } from './build';
import { type CutTool, type Motion, posAt, type Position } from './nc-parser';
import { cutMotion, type HeightMap, makeStock } from './stock';

const RAPID_SPEEDUP = 6;

export class MillingSimulation implements Simulation {
  stock!: HeightMap;
  pos!: Position;
  tool: CutTool | null = null;
  private index = 0;
  private t = 0;

  constructor(readonly program: MillingProgram) {
    this.reset();
  }

  get motions(): Motion[] {
    return this.program.parsed.mot;
  }
  get total() {
    return this.motions.length;
  }
  get progress() {
    return this.index;
  }
  get finished() {
    return this.index >= this.total;
  }
  // 지금 하고 있거나 방금 끝낸 동작
  private get current(): number {
    return this.t > 0 ? this.index : this.index - 1;
  }
  get line() {
    return this.motions[this.current]?.line ?? null;
  }

  reset() {
    this.stock = makeStock(this.program.project);
    this.pos = { x: 0, y: 0, z: 150 };
    this.tool = null;
    this.index = 0;
    this.t = 0;
  }

  advance(amount: number) {
    let budget = amount;
    while (budget > 0 && !this.finished) {
      const m = this.motions[this.index];
      this.useTool(m);
      const k = m.type === 'rapid' ? RAPID_SPEEDUP : 1,
        rest = ((1 - this.t) * m.len) / k;
      if (budget >= rest) {
        this.finish(m);
        budget -= rest;
      } else {
        const t1 = this.t + (budget * k) / m.len;
        cutMotion(this.stock, m, this.t, t1, this.program.tools);
        this.t = t1;
        this.pos = posAt(m, t1);
        budget = 0;
      }
    }
    return !this.finished;
  }

  // 동작 n개를 끝낸 위치로 간다. 뒤로 갈 때는 처음부터 다시 깎는다
  seek(n: number) {
    if (n < this.index || (n === this.index && this.t > 0)) this.reset();
    while (this.index < Math.min(n, this.total)) {
      const m = this.motions[this.index];
      this.useTool(m);
      this.finish(m);
    }
  }

  seekLine(line: number) {
    const n = this.motions.findIndex((m) => m.line > line);
    this.seek(n < 0 ? this.total : n);
  }

  // 공구를 갈아 끼운 직후
  seekTool(tool: number) {
    const i = this.motions.findIndex((m) => m.tool === tool);
    if (i < 0) return;
    this.seek(i);
    this.useTool(this.motions[i]);
  }

  stepBack() {
    const m = this.motions[this.current];
    if (m) this.seekLine(m.line - 1);
  }

  stepForward() {
    if (!this.finished) this.seekLine(this.motions[this.index].line);
    return false;
  }

  end() {
    this.seek(this.total);
  }

  // 한 줄 실행이 바로 끝나므로 멈출 것이 없다
  pause() {}

  private useTool(m: Motion) {
    if (this.tool?.no !== m.tool) this.tool = this.program.tools[m.tool] ?? null;
  }

  private finish(m: Motion) {
    cutMotion(this.stock, m, this.t, 1, this.program.tools);
    this.index++;
    this.t = 0;
    this.pos = m.to;
  }
}
