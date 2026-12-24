import ClipperLib from 'clipper-lib';
import type { ArcPrim, EllipsePrim, MillingOuter, Point, Prim } from '@/app/models/milling-project';

export const PI = Math.PI,
  D2R = PI / 180;

export interface IntPoint {
  X: number;
  Y: number;
}
export type IntPath = IntPoint[];
export interface Circle {
  x: number;
  y: number;
  r: number;
}
export type FitSegment = { t: 'L'; p: Point } | { t: 'A'; p: Point; c: Circle; r: number; dir: number };

export const dist = (a: Point, b: Point) => Math.hypot(a[0] - b[0], a[1] - b[1]);
// 타원호 ["E",[중심],[장축 끝점],[단축 끝점],[시작점],[끝점],방향]  (SolidWorks CreateEllipticalArc와 같은 순서)
// 외곽 보스 고리들: prims(주 보스) + extra(떨어진 섬들)
export const outerLoops = (o?: MillingOuter | null): Prim[][] => (o ? [o.prims, ...(o.extra || [])] : []);
export const pStart = (p: Prim): Point => (p[0] === 'L' ? p[1] : p[0] === 'A' ? p[2] : p[4]),
  pEnd = (p: Prim): Point => (p[0] === 'L' ? p[2] : p[0] === 'A' ? p[3] : p[5]);
export function arcInfo(p: ArcPrim) {
  const c = p[1],
    a = p[2],
    b = p[3],
    d = p[4];
  const a0 = Math.atan2(a[1] - c[1], a[0] - c[0]),
    a1 = Math.atan2(b[1] - c[1], b[0] - c[0]);
  let sw = a1 - a0;
  if (d > 0 && sw <= 1e-12) sw += 2 * PI;
  if (d < 0 && sw >= -1e-12) sw -= 2 * PI;
  return { a0, sw, r: dist(c, a) };
}
export function ellInfo(p: EllipsePrim) {
  const c = p[1],
    a = dist(c, p[2]),
    b = dist(c, p[3]),
    rot = Math.atan2(p[2][1] - c[1], p[2][0] - c[0]),
    cr = Math.cos(rot),
    sr = Math.sin(rot);
  const loc = (q: Point): Point => {
    const x = q[0] - c[0],
      y = q[1] - c[1];
    return [(x * cr + y * sr) / a, (-x * sr + y * cr) / b];
  };
  const par = (q: Point) => {
    const u = loc(q);
    return Math.atan2(u[1], u[0]);
  };
  const t0 = par(p[4]);
  let sw = par(p[5]) - t0;
  if (p[6] > 0 && sw <= 1e-12) sw += 2 * PI;
  if (p[6] < 0 && sw >= -1e-12) sw -= 2 * PI;
  const at = (t: number): Point => [
    c[0] + a * Math.cos(t) * cr - b * Math.sin(t) * sr,
    c[1] + a * Math.cos(t) * sr + b * Math.sin(t) * cr,
  ];
  return { c, a, b, rot, t0, sw, at, loc };
}
export function samplePrims(prims: Prim[], stepDeg = 0.5): Point[] {
  const pts: Point[] = [];
  for (const p of prims) {
    if (p[0] === 'L') {
      pts.push([...p[1]]);
      continue;
    }
    if (p[0] === 'E') {
      const e = ellInfo(p),
        n = Math.max(4, Math.ceil(Math.abs(e.sw) / D2R / stepDeg) * 2);
      for (let i = 0; i < n; i++) pts.push(e.at(e.t0 + (e.sw * i) / n));
      continue;
    }
    const { a0, sw, r } = arcInfo(p),
      c = p[1],
      n = Math.max(2, Math.ceil(Math.abs(sw) / D2R / stepDeg));
    for (let i = 0; i < n; i++) {
      const t = a0 + (sw * i) / n;
      pts.push([c[0] + r * Math.cos(t), c[1] + r * Math.sin(t)]);
    }
  }
  return pts;
}
export function checkChain(prims: Prim[], name: string): string[] {
  const er: string[] = [];
  if (!Array.isArray(prims) || prims.length < 2) {
    er.push(`${name}: 요소가 없음`);
    return er;
  }
  prims.forEach((p, i) => {
    if (!['L', 'A', 'E'].includes(p[0])) {
      er.push(`${name} ${i + 1}번 요소 종류 "${p[0]}" 모름 (L/A/E)`);
      return;
    }
    const q = prims[(i + 1) % prims.length];
    if (dist(pEnd(p), pStart(q)) > 1e-6)
      er.push(`${name} ${i + 1}→${((i + 1) % prims.length) + 1}번 요소가 이어지지 않음 (${pEnd(p)} / ${pStart(q)})`);
    if (p[0] === 'A' && Math.abs(dist(p[1], p[2]) - dist(p[1], p[3])) > 1e-6)
      er.push(
        `${name} ${i + 1}번 원호: 중심~시작점(${dist(p[1], p[2]).toFixed(6)})과 중심~끝점(${dist(p[1], p[3]).toFixed(6)}) 반지름이 다름 → SolidWorks 스케치가 열림 (소수 6자리 이상으로 입력)`,
      );
    if (p[0] === 'E') {
      const e = ellInfo(p);
      for (const [k, q2] of [
        ['시작점', p[4]],
        ['끝점', p[5]],
      ] as const) {
        const u = e.loc(q2);
        if (Math.abs(Math.hypot(u[0], u[1]) - 1) > 1e-6)
          er.push(`${name} ${i + 1}번 타원호: ${k}이 타원 위에 있지 않음`);
      }
      const m = [p[2][0] - p[1][0], p[2][1] - p[1][1]],
        n = [p[3][0] - p[1][0], p[3][1] - p[1][1]];
      if (Math.abs(m[0] * n[0] + m[1] * n[1]) > 1e-6 * e.a * e.b)
        er.push(`${name} ${i + 1}번 타원호: 장축·단축 끝점이 직각이 아님`);
    }
  });
  return er;
}
export const polyArea = (pts: Point[]) => {
  let a = 0;
  for (let i = 0; i < pts.length; i++) {
    const p = pts[i],
      q = pts[(i + 1) % pts.length];
    a += p[0] * q[1] - q[0] * p[1];
  }
  return a / 2;
};
export function pointInPoly(x: number, y: number, pts: Point[]) {
  let ins = false;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    const a = pts[i],
      b = pts[j];
    if (a[1] > y !== b[1] > y && x < ((b[0] - a[0]) * (y - a[1])) / (b[1] - a[1]) + a[0]) ins = !ins;
  }
  return ins;
}

// Clipper 래퍼 (정수 배율 10000 = 0.0001 mm)
export const CS = 10000,
  CL = ClipperLib;
export const toPath = (pts: Point[]): IntPath =>
  pts.map((p) => ({ X: Math.round(p[0] * CS), Y: Math.round(p[1] * CS) }));
export const fromPath = (p: IntPath): Point[] => p.map((q) => [q.X / CS, q.Y / CS]);
export function offsetPaths(paths: IntPath[], d: number): IntPath[] {
  const co = new CL.ClipperOffset(2, 0.0005 * CS);
  co.AddPaths(paths, CL.JoinType.jtRound, CL.EndType.etClosedPolygon);
  const s = new CL.Paths();
  co.Execute(s, d * CS);
  return s;
}
export function clipDiff(a: IntPath[], b: IntPath[]): IntPath[] {
  const c = new CL.Clipper();
  c.AddPaths(a, CL.PolyType.ptSubject, true);
  c.AddPaths(b, CL.PolyType.ptClip, true);
  const s = new CL.Paths();
  c.Execute(CL.ClipType.ctDifference, s, CL.PolyFillType.pftNonZero, CL.PolyFillType.pftNonZero);
  return s;
}
export const netArea = (ps: IntPath[]) => ps.reduce((s, p) => s + CL.Clipper.Area(p), 0) / CS / CS;

// 폴리라인 → 직선/원호 맞춤 (EdgeCAM 출력처럼 G2/G3 R, 원호 1개 ≤120°)
export function circ3(a: Point, b: Point, c: Point): Circle | null {
  const d = 2 * (a[0] * (b[1] - c[1]) + b[0] * (c[1] - a[1]) + c[0] * (a[1] - b[1]));
  if (Math.abs(d) < 1e-12) return null;
  const A = a[0] * a[0] + a[1] * a[1],
    B = b[0] * b[0] + b[1] * b[1],
    C = c[0] * c[0] + c[1] * c[1];
  const x = (A * (b[1] - c[1]) + B * (c[1] - a[1]) + C * (a[1] - b[1])) / d,
    y = (A * (c[0] - b[0]) + B * (a[0] - c[0]) + C * (b[0] - a[0])) / d;
  return { x, y, r: Math.hypot(a[0] - x, a[1] - y) };
}
export function lsqCircle(pts: Point[], i0: number, i1: number): Circle | null {
  let mx = 0,
    my = 0;
  const n = i1 - i0 + 1;
  for (let k = i0; k <= i1; k++) {
    mx += pts[k][0];
    my += pts[k][1];
  }
  mx /= n;
  my /= n;
  let suu = 0,
    suv = 0,
    svv = 0,
    suuu = 0,
    svvv = 0,
    suvv = 0,
    svuu = 0;
  for (let k = i0; k <= i1; k++) {
    const u = pts[k][0] - mx,
      v = pts[k][1] - my;
    suu += u * u;
    suv += u * v;
    svv += v * v;
    suuu += u * u * u;
    svvv += v * v * v;
    suvv += u * v * v;
    svuu += v * u * u;
  }
  const det = suu * svv - suv * suv;
  if (Math.abs(det) < 1e-14) return null;
  const b1 = (suuu + suvv) / 2,
    b2 = (svvv + svuu) / 2;
  const uc = (b1 * svv - b2 * suv) / det,
    vc = (suu * b2 - suv * b1) / det;
  return { x: uc + mx, y: vc + my, r: Math.sqrt(uc * uc + vc * vc + (suu + svv) / n) };
}
export function fitLoop(pts: Point[], tol = 0.0015): FitSegment[] {
  const out: FitSegment[] = [],
    n = pts.length;
  let i = 0;
  while (i < n - 1) {
    let best: { j: number; c: Circle; dir: number; sw: number } | null = null;
    for (let j = i + 2; j < n; j++) {
      const c = circ3(pts[i], pts[(i + j) >> 1], pts[j]);
      if (!c || c.r > 300) break;
      let ok = true;
      for (let k = i; k <= j && ok; k++)
        if (Math.abs(Math.hypot(pts[k][0] - c.x, pts[k][1] - c.y) - c.r) > tol) ok = false;
      for (let k = i; k < j && ok; k++) {
        const mx = (pts[k][0] + pts[k + 1][0]) / 2,
          my = (pts[k][1] + pts[k + 1][1]) / 2;
        if (Math.abs(Math.hypot(mx - c.x, my - c.y) - c.r) > tol || dist(pts[k], pts[k + 1]) > 2.5) ok = false;
      }
      if (!ok) break;
      let sg = 0,
        sw = 0;
      for (let k = i; k < j; k++) {
        const ax = pts[k][0] - c.x,
          ay = pts[k][1] - c.y,
          bx = pts[k + 1][0] - c.x,
          by = pts[k + 1][1] - c.y,
          cr = ax * by - ay * bx,
          s = cr > 0 ? 1 : -1;
        if (cr === 0 || (sg && s !== sg)) {
          ok = false;
          break;
        }
        sg = s;
        sw += Math.abs(Math.atan2(cr, ax * bx + ay * by));
      }
      if (!ok || sw > 350 * D2R) break;
      best = { j, c, dir: sg, sw };
    }
    if (best && best.j - i >= 3 && best.c.r * (1 - Math.cos(best.sw / 2)) >= 0.01) {
      best.c = lsqCircle(pts, i, best.j) || best.c;
      const { c, dir } = best,
        nsp = Math.ceil(best.sw / D2R / 120 - 1e-9),
        tg = best.sw / nsp;
      let acc = 0;
      for (let k = i; k < best.j; k++) {
        const ax = pts[k][0] - c.x,
          ay = pts[k][1] - c.y,
          bx = pts[k + 1][0] - c.x,
          by = pts[k + 1][1] - c.y;
        acc += Math.abs(Math.atan2(ax * by - ay * bx, ax * bx + ay * by));
        if (acc >= tg - 1e-9 && k + 1 < best.j) {
          out.push({ t: 'A', p: pts[k + 1], c, r: c.r, dir });
          acc = 0;
        }
      }
      out.push({ t: 'A', p: pts[best.j], c, r: c.r, dir });
      i = best.j;
    } else {
      out.push({ t: 'L', p: pts[i + 1] });
      i++;
    }
  }
  const m: FitSegment[] = [];
  for (const s of out) {
    if (s.t === 'L' && m.length >= 2 && m[m.length - 1].t === 'L') {
      const pa = m[m.length - 2].p,
        pb = m[m.length - 1].p,
        pc = s.p;
      const cr = (pb[0] - pa[0]) * (pc[1] - pa[1]) - (pb[1] - pa[1]) * (pc[0] - pa[0]);
      if (Math.abs(cr) / Math.max(dist(pa, pc), 1e-9) < 0.001) {
        m[m.length - 1] = s;
        continue;
      }
    }
    m.push(s);
  }
  return m;
}
export function dedupe(pts: Point[]): Point[] {
  const o: Point[] = [];
  for (const p of pts) if (!o.length || dist(o[o.length - 1], p) > 1e-6) o.push(p);
  while (o.length > 1 && dist(o[0], o[o.length - 1]) < 1e-6) o.pop();
  return o;
}
export function startAtY(pts: Point[], ys: number): Point[] {
  let best: { x: number; i: number } | null = null;
  const n = pts.length;
  for (let i = 0; i < n; i++) {
    const a = pts[i],
      b = pts[(i + 1) % n];
    if (a[1] === b[1]) continue;
    if ((a[1] - ys) * (b[1] - ys) <= 0) {
      const t = (ys - a[1]) / (b[1] - a[1]),
        x = a[0] + t * (b[0] - a[0]);
      if (!best || x < best.x) best = { x, i };
    }
  }
  if (!best) {
    let k = 0;
    pts.forEach((p, i) => {
      if (p[0] < pts[k][0]) k = i;
    });
    return [...pts.slice(k), ...pts.slice(0, k), pts[k]];
  }
  const q: Point = [best.x, ys];
  return [q, ...dedupe([...pts.slice(best.i + 1), ...pts.slice(0, best.i + 1)]).filter((p) => dist(p, q) > 1e-6), q];
}
export const rotateAt = (pts: Point[], k: number): Point[] => [...pts.slice(k), ...pts.slice(0, k), pts[k]];
// 외곽 진입 Y (도면에 맞게): Y=def에서 소재 왼쪽에서 처음 닿는 벽이 곧은 세로 직선이고 양 끝에서 clr(공구 반지름) 이상 떨어져 있으면 def,
// 아니면 왼쪽에서 보이는 가장 긴 세로 직선의 가운데(0.5 단위)
export function autoEntryY(prims: Prim[], def = 15, clr = 5) {
  const pts = samplePrims(prims, 2),
    n = pts.length;
  const leftX = (y: number) => {
    let m = Infinity;
    for (let i = 0; i < n; i++) {
      const a = pts[i],
        b = pts[(i + 1) % n];
      if (a[1] === b[1]) continue;
      if ((a[1] - y) * (b[1] - y) <= 0) {
        const x = a[0] + ((y - a[1]) / (b[1] - a[1])) * (b[0] - a[0]);
        if (x < m) m = x;
      }
    }
    return m;
  };
  const vs = prims
    .filter((p) => p[0] === 'L' && Math.abs(p[1][0] - p[2][0]) < 1e-6)
    .map((p) => ({ x: p[1][0], lo: Math.min(p[1][1], p[2][1]), hi: Math.max(p[1][1], p[2][1]) }))
    .filter((v) => v.hi - v.lo > 1e-6 && Math.abs(leftX((v.lo + v.hi) / 2) - v.x) < 1e-3);
  if (vs.some((v) => v.lo + clr <= def && def <= v.hi - clr && Math.abs(leftX(def) - v.x) < 1e-3)) return def;
  if (!vs.length) return def;
  const v = vs.sort((a, b) => b.hi - b.lo - (a.hi - a.lo))[0];
  return Math.round(v.lo + v.hi) / 2;
}
