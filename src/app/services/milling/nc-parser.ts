import type { MillingSettings, MillingToolKind } from '@/app/models/milling-project';
import { PI } from './geometry';
import { toolList } from './settings';

export interface Position {
  x: number;
  y: number;
  z: number;
}
export interface CutTool {
  no: number;
  kind: MillingToolKind;
  name?: string;
  d: number;
  ang?: number;
}
interface MotionBase {
  from: Position;
  to: Position;
  tool: number;
  line: number;
  len: number;
  /** 걸리는 시간(초) */
  dur: number;
  /** 분당 이송 mm/min */
  feed: number;
  /** 주축 회전수. 멈춰 있으면 0 */
  rpm: number;
  coolant: boolean;
}
interface ArcGeometry {
  c: [number, number];
  dir: number;
  r: number;
}
export type LinearMotion = MotionBase & { type: 'rapid' | 'feed' };
export type ArcMotion = MotionBase & ArcGeometry & { type: 'arc' };
export type Motion = LinearMotion | ArcMotion;
export interface ParsedNc {
  mot: Motion[];
  warn: string[];
  lines: string[];
}
// 급속 이송 속도 mm/min. 가공 시간을 어림하는 데만 쓴다
const RAPID_FEED = 8000;

type PartialPosition = { x: number | null; y: number | null; z: number };

export function parseNC(text: string, set: MillingSettings): ParsedNc {
  const tools: Record<number, CutTool> = {};
  toolList(set).forEach((x) => {
    if (tools[x.t.no] && x.t.use === false) return;
    tools[x.t.no] = { no: x.t.no, kind: x.kind, name: x.name, d: x.t.d, ang: x.t.ang || 0 };
  });
  const mot: Motion[] = [],
    warn: string[] = [];
  let p: PartialPosition = { x: null, y: null, z: 150 },
    g = 0,
    tool: CutTool | null = null,
    cyc: { g: number; z: number; r: number; q: number } | null = null,
    initZ = 150,
    speed = 0,
    feed = 0,
    spindle = false,
    coolant = false,
    noFeed = false;
  const lines = text.split(/\r?\n/);
  const push = (type: Motion['type'], to: PartialPosition, li: number, extra?: ArcGeometry) => {
    if (p.x == null || p.y == null) {
      p = { x: to.x == null ? 0 : to.x, y: to.y == null ? 0 : to.y, z: p.z };
      if (to.x == null) to.x = p.x;
      if (to.y == null) to.y = p.y;
    }
    const from = { ...p } as Position,
      end = { ...to } as Position;
    const state = { feed, rpm: spindle ? speed : 0, coolant, dur: 0 };
    const m = Object.assign(
      { type, from, to: end, tool: tool ? tool.no : 0, line: li, len: 0, ...state },
      extra || {},
    ) as Motion;
    m.len = m.type === 'arc' ? arcLen(m) : Math.hypot(end.x - from.x, end.y - from.y, end.z - from.z);
    if (type !== 'rapid' && !feed && !noFeed) {
      noFeed = true;
      warn.push(`${li + 1}행: 이송 속도(F)가 없습니다`);
    }
    const rate = type === 'rapid' ? RAPID_FEED : feed;
    m.dur = rate > 0 ? (m.len / rate) * 60 : 0;
    if (m.len > 1e-9) mot.push(m);
    p = { ...to };
  };
  lines.forEach((raw, li) => {
    const s = raw.replace(/\(.*?\)/g, '').toUpperCase();
    if (!s.trim() || s.trim() === '%') return;
    const w: Record<string, number> = {};
    const gs: number[] = [];
    for (const m of s.matchAll(/([A-Z])\s*(-?\d*\.?\d*)/g)) {
      if (m[1] === 'G') gs.push(+m[2]);
      else if (m[1] === 'M') {
        if (+m[2] === 3 || +m[2] === 4) spindle = true;
        if (+m[2] === 5) spindle = false;
        if (+m[2] === 8) coolant = true;
        if (+m[2] === 9) coolant = false;
      } else w[m[1]] = +m[2];
    }
    if ('T' in w && /M0?6/.test(s)) {
      tool = tools[w.T] || { no: w.T, kind: 'em', name: 'T' + w.T, d: 10 };
    }
    if ('S' in w) speed = w.S;
    if ('F' in w) feed = w.F;
    let cycNow: number | null = null;
    for (const G of gs) {
      if ([0, 1, 2, 3].includes(G)) g = G;
      if (G === 80) cyc = null;
      if ([73, 81, 82, 83, 84, 85, 86].includes(G)) {
        cycNow = G;
      }
    }
    if (cycNow) {
      cyc = { g: cycNow, z: w.Z, r: w.R, q: w.Q || 0 };
      initZ = p.z;
    }
    const to = { x: 'X' in w ? w.X : p.x, y: 'Y' in w ? w.Y : p.y, z: 'Z' in w ? w.Z : p.z };
    if (cyc && !gs.includes(80) && (cycNow || 'X' in w || 'Y' in w)) {
      if (cycNow && 'Z' in w) to.z = p.z;
      push('rapid', { x: to.x, y: to.y, z: p.z }, li);
      push('rapid', { x: to.x, y: to.y, z: cyc.r }, li);
      if ((cyc.g === 83 || cyc.g === 73) && cyc.q > 0) {
        let d = cyc.r;
        while (d > cyc.z + 1e-9) {
          const nd = Math.max(cyc.z, d === cyc.r ? Math.min(0, cyc.r) - cyc.q : d - cyc.q);
          push('feed', { x: to.x, y: to.y, z: nd }, li);
          d = nd;
          if (d > cyc.z + 1e-9) {
            push('rapid', { x: to.x, y: to.y, z: cyc.r }, li);
            push('rapid', { x: to.x, y: to.y, z: d + 0.5 }, li);
          }
        }
      } else push('feed', { x: to.x, y: to.y, z: cyc.z }, li);
      push('rapid', { x: to.x, y: to.y, z: initZ }, li);
      return;
    }
    if (!('X' in w || 'Y' in w || 'Z' in w)) return;
    if (gs.includes(28) || (gs.includes(49) && !('Z' in w))) return;
    if (g === 0) push('rapid', to, li);
    else if (g === 1) push('feed', to, li);
    else {
      const R = w.R,
        dir = g === 2 ? -1 : 1;
      const px = p.x ?? 0,
        py = p.y ?? 0,
        tx = to.x ?? 0,
        ty = to.y ?? 0;
      const dx = tx - px,
        dy = ty - py,
        c = Math.hypot(dx, dy);
      if (!R || c < 1e-9) {
        warn.push(`${li + 1}행: 원호 R 없음`);
        push('feed', to, li);
        return;
      }
      const h2 = R * R - (c * c) / 4;
      if (h2 < -1e-4) warn.push(`${li + 1}행: R${R}이 현 길이보다 작음`);
      const h = Math.sqrt(Math.max(0, h2)) * (R > 0 ? 1 : -1);
      const mx = (px + tx) / 2,
        my = (py + ty) / 2,
        nx = -dy / c,
        ny = dx / c,
        cx = mx + dir * h * nx,
        cy = my + dir * h * ny;
      push('arc', to, li, { c: [cx, cy], dir, r: Math.abs(R) });
    }
  });
  return { mot, warn, lines };
}
export function arcSw(m: ArcMotion) {
  const a0 = Math.atan2(m.from.y - m.c[1], m.from.x - m.c[0]),
    a1 = Math.atan2(m.to.y - m.c[1], m.to.x - m.c[0]);
  let sw = a1 - a0;
  if (m.dir > 0 && sw <= 0) sw += 2 * PI;
  if (m.dir < 0 && sw >= 0) sw -= 2 * PI;
  return { a0, sw };
}
export function arcLen(m: ArcMotion) {
  const { sw } = arcSw(m);
  return Math.hypot(Math.abs(sw) * m.r, m.to.z - m.from.z);
}
export function posAt(m: Motion, t: number): Position {
  if (m.type !== 'arc')
    return {
      x: m.from.x + (m.to.x - m.from.x) * t,
      y: m.from.y + (m.to.y - m.from.y) * t,
      z: m.from.z + (m.to.z - m.from.z) * t,
    };
  const { a0, sw } = arcSw(m),
    a = a0 + sw * t;
  return { x: m.c[0] + m.r * Math.cos(a), y: m.c[1] + m.r * Math.sin(a), z: m.from.z + (m.to.z - m.from.z) * t };
}
