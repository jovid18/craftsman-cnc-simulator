import type { MillingSettings, MillingToolKind } from '@/app/models/milling-project';
import { compensate, type Programmed } from './cutter-comp';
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

// 기계 원점. G28로 돌아가는 높이
const HOME_Z = 150;
const WORD = /([A-Z])([-+]?(?:\d+\.?\d*|\.\d+))/g;
// 소수점이 없으면 0.001mm 단위로 읽는 기계가 있다. 0은 어느 쪽이든 같고, G83의 Q는 원래 그렇게 쓴다
const needsPoint = (letter: string, value: string) =>
  'XYZRIJ'.includes(letter) && !value.includes('.') && Number(value) !== 0;
const two = (no: number) => String(no).padStart(2, '0');

// 길이와 시간을 채운다
export function finishMotion<T extends Motion>(m: T): T {
  m.len = m.type === 'arc' ? arcLen(m) : Math.hypot(m.to.x - m.from.x, m.to.y - m.from.y, m.to.z - m.from.z);
  const rate = m.type === 'rapid' ? RAPID_FEED : m.feed;
  m.dur = rate > 0 ? (m.len / rate) * 60 : 0;
  return m;
}

type PartialPosition = { x: number | null; y: number | null; z: number };

export function parseNC(text: string, set: MillingSettings): ParsedNc {
  const tools: Record<number, CutTool> = {};
  toolList(set).forEach((x) => {
    if (tools[x.t.no] && x.t.use === false) return;
    tools[x.t.no] = { no: x.t.no, kind: x.kind, name: x.name, d: x.t.d, ang: x.t.ang || 0 };
  });
  const mot: Programmed[] = [],
    warn: string[] = [],
    say = (li: number, text: string) => warn.push(`${li + 1}행: ${text}`),
    noPoint: { li: number; from: string; to: string }[] = [];
  let p: PartialPosition = { x: null, y: null, z: HOME_Z },
    g = 0,
    tool: CutTool | null = null,
    cyc: { g: number; z: number; r: number; q: number } | null = null,
    initZ = HOME_Z,
    speed = 0,
    feed = 0,
    spindle = false,
    coolant = false,
    noFeed = false,
    calledTool: number | null = null,
    relative = false,
    returnToR = false,
    side: 0 | 1 | -1 = 0,
    radiusNo: number | null = null,
    lengthNo: number | null = null;
  // 공구를 바꾸거나 고칠 때까지 한 번만 알린다
  const told = new Set<string>();
  const once = (li: number, key: string, text: string) => {
    if (!told.has(key)) say(li, text);
    told.add(key);
  };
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
    const m = finishMotion(
      Object.assign(
        { type, from, to: end, tool: tool ? tool.no : 0, line: li, len: 0, ...state },
        extra || {},
      ) as Programmed,
    );
    if (type !== 'rapid' && !feed && !noFeed) {
      noFeed = true;
      warn.push(`${li + 1}행: 이송 속도(F)가 없습니다`);
    }
    if (type !== 'rapid') {
      const no = tool && two(tool.no);
      if (!no) once(li, 'tool', '공구를 부르지 않았습니다 (예: T05 M06)');
      else {
        if (!spindle || !speed) once(li, 'spindle', '주축이 멈춘 채로 깎습니다 (S와 M03이 필요합니다)');
        if (lengthNo == null) once(li, 'length', `공구 길이 보정이 없습니다 (G43 H${no})`);
        else if (lengthNo !== tool!.no)
          once(li, 'length', `공구 길이 보정 번호가 H${two(lengthNo)}입니다. T${no}에는 H${no}을 씁니다`);
      }
    }
    if (side && tool) {
      const no = two(tool.no);
      if (radiusNo == null) once(li, 'radius', `공구경 보정 번호가 없습니다 (D${no})`);
      else if (radiusNo !== tool.no)
        once(li, 'radius', `공구경 보정 번호가 D${two(radiusNo)}입니다. T${no}에는 D${no}을 씁니다`);
      m.comp = { side, r: tool.d / 2 };
    }
    if (m.len > 1e-9) mot.push(m);
    p = { ...to };
  };
  lines.forEach((raw, li) => {
    const s = raw
      .replace(/\(.*?\)/g, '')
      .replace(/;.*/, '')
      .toUpperCase();
    if (!s.trim() || s.trim() === '%') return;
    const words = s
      .trim()
      .replace(/^\//, '')
      .replace(/([A-Z])\s+(?=[-+.\d])/g, '$1')
      .split(/\s+/);
    const unknown = words.filter((word) => word.replace(WORD, ''));
    if (unknown.length) say(li, `읽을 수 없는 글자가 있습니다: ${unknown.join(' ')}`);
    const short = [...words.join(' ').matchAll(WORD)].filter(([, letter, value]) => needsPoint(letter, value));
    if (short.length)
      noPoint.push({ li, from: short.map(([t]) => t).join(' '), to: short.map(([t]) => t + '.').join(' ') });
    const w: Record<string, number> = {};
    const gs: number[] = [];
    for (const m of s.matchAll(/([A-Z])\s*([-+]?(?:\d+\.?\d*|\.\d+))/g)) {
      if (m[1] === 'G') gs.push(+m[2]);
      else if (m[1] === 'M') {
        if (+m[2] === 3 || +m[2] === 4) spindle = true;
        if (+m[2] === 5) spindle = false;
        if (+m[2] === 8) coolant = true;
        if (+m[2] === 9) coolant = false;
      } else w[m[1]] = +m[2];
    }
    if ('T' in w) calledTool = w.T;
    if (/M0?6(?!\d)/.test(s) && calledTool != null) {
      const no = calledTool;
      if (!tools[no]) say(li, `T${two(no)}는 ⚙ 엣지캠 설정에 없는 공구입니다`);
      tool = tools[no] || { no, kind: 'em', name: 'T' + no, d: 10 };
      spindle = /M0?[34](?!\d)/.test(s);
      lengthNo = null;
      told.clear();
    }
    if (/M9[89](?!\d)/.test(s)) say(li, '하위 프로그램(M98·M99)은 검사하지 못합니다. 한 프로그램에 이어서 쓰세요');
    if ('S' in w) speed = w.S;
    if ('F' in w) feed = w.F;
    if ('D' in w) radiusNo = w.D;
    let cycNow: number | null = null;
    for (const G of gs) {
      if ([0, 1, 2, 3].includes(G)) g = G;
      if (G === 80) cyc = null;
      if (G === 90 || G === 91) relative = G === 91;
      if (G === 98 || G === 99) returnToR = G === 99;
      if (G === 40) side = 0;
      if (G === 41 || G === 42) side = G === 41 ? 1 : -1;
      if (G === 49) lengthNo = null;
      if (G === 43 && 'H' in w) lengthNo = w.H;
      if ([73, 81, 82, 83, 84, 85, 86].includes(G)) {
        cycNow = G;
      }
    }
    if (cycNow) {
      if (!('Z' in w && 'R' in w)) {
        say(li, `G${cycNow}에는 깊이 Z와 시작 높이 R이 모두 있어야 합니다`);
        return;
      }
      // Q를 소수점 없이 쓰면 0.001mm 단위다 (Q3000 = 3mm)
      const q = w.Q || 0;
      cyc = { g: cycNow, z: w.Z, r: w.R, q: q >= 100 ? q / 1000 : q };
      initZ = p.z;
    }
    // 기계 원점 복귀. 높이만 본다
    if (gs.includes(28)) {
      if ('Z' in w) push('rapid', { ...p, z: HOME_Z }, li);
      return;
    }
    const move = (letter: 'X' | 'Y' | 'Z', now: number | null) =>
      !(letter in w) ? now : relative ? (now ?? 0) + w[letter] : w[letter];
    const to: PartialPosition = { x: move('X', p.x), y: move('Y', p.y), z: move('Z', p.z)! };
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
      push('rapid', { x: to.x, y: to.y, z: returnToR ? cyc.r : initZ }, li);
      return;
    }
    if (!('X' in w || 'Y' in w || 'Z' in w)) return;
    if (gs.includes(49) && !('Z' in w)) return;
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
      if (!R && ('I' in w || 'J' in w)) {
        const cx = px + (w.I ?? 0),
          cy = py + (w.J ?? 0),
          r = Math.hypot(px - cx, py - cy);
        if (Math.abs(Math.hypot(tx - cx, ty - cy) - r) > 0.02)
          say(li, '원호의 끝점이 I·J로 정한 원 위에 있지 않습니다');
        push('arc', to, li, { c: [cx, cy], dir, r });
        return;
      }
      if (!R || c < 1e-9) {
        warn.push(`${li + 1}행: 원호 R 없음`);
        push('feed', to, li);
        return;
      }
      const h2 = R * R - (c * c) / 4;
      if (c / 2 - Math.abs(R) > 0.02) warn.push(`${li + 1}행: R${R}이 현 길이보다 작음`);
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
  const out = compensate(mot, say);
  if (noPoint.length === 1) say(noPoint[0].li, `소수점이 없습니다: ${noPoint[0].from} → ${noPoint[0].to}`);
  if (noPoint.length > 1) {
    const rows = noPoint.map(({ li }) => li + 1),
      shown = rows.slice(0, 8).join(', ') + (rows.length > 8 ? ' …' : '');
    warn.push(`${rows.length}개 줄에 소수점이 없습니다 (${shown}행). 첫 줄은 ${noPoint[0].from} → ${noPoint[0].to}`);
  }
  return { mot: out, warn, lines };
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
