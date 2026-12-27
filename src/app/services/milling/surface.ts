import { type ArcMotion, arcSw, type CutTool, type Motion, posAt } from './nc-parser';
import type { CutTools } from './stock';

// 칸으로 나누지 않고 공구가 지나간 길에서 한 점의 높이를 바로 구한다.
// 칸(0.25mm)의 가운데만 보면 곧은 옆면이 0.1mm 틀려도 놓칠 수 있다

const BUCKET_MM = 5;
const MAX_GROW = 0.1;
// 높이가 바뀌는 원호는 짧은 직선으로 나눈다
const HELIX_MM = 0.5;

interface Piece {
  m: Motion;
  tool: CutTool;
  /** 드릴 끝의 기울기. 바닥이 평평하면 0 */
  slope: number;
  /** 가장 낮은 높이 */
  low: number;
}
export interface Reach {
  /** 공구 옆면까지의 거리(mm). 공구 안쪽이면 음수 */
  gap: number;
  line: number | null;
}

function arcDistance(m: ArcMotion, x: number, y: number) {
  const dx = x - m.c[0],
    dy = y - m.c[1],
    { a0, sw } = arcSw(m),
    turn = (((Math.atan2(dy, dx) - a0) * Math.sign(sw)) % (2 * Math.PI)) + 0,
    along = turn < 0 ? turn + 2 * Math.PI : turn;
  if (along <= Math.abs(sw)) return Math.abs(Math.hypot(dx, dy) - m.r);
  return Math.min(Math.hypot(x - m.from.x, y - m.from.y), Math.hypot(x - m.to.x, y - m.to.y));
}

// 공구 중심의 길에서 (x, y)까지 가장 가까운 거리와, 반지름 r 안에 있는 동안의 가장 낮은 높이
function nearest(m: Motion, x: number, y: number, r: number): { d: number; z: number } {
  if (m.type === 'arc') return { d: arcDistance(m, x, y), z: m.from.z };
  const dx = m.to.x - m.from.x,
    dy = m.to.y - m.from.y,
    l2 = dx * dx + dy * dy;
  if (l2 < 1e-12) return { d: Math.hypot(x - m.from.x, y - m.from.y), z: Math.min(m.from.z, m.to.z) };
  const t0 = ((x - m.from.x) * dx + (y - m.from.y) * dy) / l2,
    t = Math.max(0, Math.min(1, t0)),
    d = Math.hypot(x - m.from.x - dx * t, y - m.from.y - dy * t);
  if (Math.abs(m.to.z - m.from.z) < 1e-9 || d > r) return { d, z: Math.min(m.from.z, m.to.z) };
  const off = Math.hypot(x - m.from.x - dx * t0, y - m.from.y - dy * t0),
    half = Math.sqrt(Math.max(0, r * r - off * off) / l2),
    at = (k: number) => m.from.z + (m.to.z - m.from.z) * Math.max(0, Math.min(1, k));
  return { d, z: Math.min(at(t0 - half), at(t0 + half)) };
}

export class Surface {
  readonly pieces: Piece[] = [];
  private buckets = new Map<number, Piece[]>();

  constructor(
    motions: Motion[],
    tools: CutTools,
    readonly top: number,
    readonly thick: number,
  ) {
    for (const m of motions) {
      const tool = tools[m.tool];
      if (!tool || Math.min(m.from.z, m.to.z) >= top) continue;
      const { kind, ang = 0 } = tool,
        slope = (kind === 'cd' || kind === 'dr') && ang > 0 && ang < 180 ? 1 / Math.tan((ang * Math.PI) / 360) : 0;
      const piece = (part: Motion): Piece => ({ m: part, tool, slope, low: Math.min(part.from.z, part.to.z) });
      if (m.type === 'arc' && Math.abs(m.to.z - m.from.z) > 1e-9) {
        const n = Math.ceil(m.len / HELIX_MM);
        for (let i = 0; i < n; i++) {
          const { tool: no, line, feed, rpm, coolant } = m,
            base = { tool: no, line, feed, rpm, coolant, len: 0, dur: 0 };
          this.pieces.push(piece({ ...base, type: 'feed', from: posAt(m, i / n), to: posAt(m, (i + 1) / n) }));
        }
      } else this.pieces.push(piece(m));
    }
    // 낮은 것부터 보면 높이를 찾자마자 멈출 수 있다
    this.pieces.sort((a, b) => a.low - b.low);
    for (const p of this.pieces) this.add(p);
  }

  private key = (i: number, j: number) => i * 10_000 + j;

  private add(piece: Piece) {
    const { m, tool } = piece,
      r = tool.d / 2 + MAX_GROW,
      cell = (v: number) => Math.floor(v / BUCKET_MM);
    let [x0, x1] = [Math.min(m.from.x, m.to.x), Math.max(m.from.x, m.to.x)],
      [y0, y1] = [Math.min(m.from.y, m.to.y), Math.max(m.from.y, m.to.y)];
    if (m.type === 'arc') [x0, x1, y0, y1] = [m.c[0] - m.r, m.c[0] + m.r, m.c[1] - m.r, m.c[1] + m.r];
    // 소재보다 훨씬 먼 곳은 보지 않는다
    for (let i = Math.max(-1, cell(x0 - r)); i <= Math.min(200, cell(x1 + r)); i++)
      for (let j = Math.max(-1, cell(y0 - r)); j <= Math.min(200, cell(y1 + r)); j++) {
        const k = this.key(i, j),
          list = this.buckets.get(k);
        if (list) list.push(piece);
        else this.buckets.set(k, [piece]);
      }
  }

  /** 다 깎은 뒤 (x, y)의 높이. grow만큼 공구 반지름을 키우거나 줄여서 본다 */
  height(x: number, y: number, grow = 0): number {
    const near = this.buckets.get(this.key(Math.floor(x / BUCKET_MM), Math.floor(y / BUCKET_MM))) ?? [];
    let h = this.top;
    for (const { m, tool, slope, low } of near) {
      if (low >= h || h <= -this.thick) break;
      const r = tool.d / 2 + grow,
        { d, z } = nearest(m, x, y, r);
      if (d <= r) h = Math.min(h, z + d * slope);
    }
    return Math.max(h, -this.thick);
  }

  /** z보다 깊게 깎는 공구 가운데 (x, y)에 가장 가까이 온 것 */
  reach(x: number, y: number, z: number): Reach {
    let best: Reach = { gap: Infinity, line: null };
    for (const { m, tool, slope } of this.pieces) {
      const r = tool.d / 2,
        { d, z: low } = nearest(m, x, y, r);
      if (Math.max(low + Math.min(d, r) * slope, -this.thick) <= z && d - r < best.gap)
        best = { gap: d - r, line: m.line };
    }
    return best;
  }

  /** 옆면과 구멍의 가장자리에서 by만큼 안쪽과 바깥쪽의 점들 */
  *edges(by: number): Generator<[number, number]> {
    for (const { m, tool } of this.pieces) {
      const flat = Math.hypot(m.to.x - m.from.x, m.to.y - m.from.y),
        length = m.type === 'arc' ? m.len : flat,
        n = Math.ceil(length / 0.5);
      for (const r of [tool.d / 2 - by, tool.d / 2 + by]) {
        for (let i = 0; i <= n && n; i++) {
          const p = posAt(m, i / n);
          let nx = -(m.to.y - m.from.y) / (flat || 1),
            ny = (m.to.x - m.from.x) / (flat || 1);
          if (m.type === 'arc') [nx, ny] = [(p.x - m.c[0]) / m.r, (p.y - m.c[1]) / m.r];
          yield [p.x + nx * r, p.y + ny * r];
          yield [p.x - nx * r, p.y - ny * r];
        }
        for (let a = 0; a < 24; a++) {
          const w = (a * Math.PI) / 12;
          yield [m.to.x + r * Math.cos(w), m.to.y + r * Math.sin(w)];
        }
      }
    }
  }
}
