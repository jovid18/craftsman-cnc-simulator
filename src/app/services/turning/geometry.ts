import type { Cell, SegmentType } from '@/app/models/turning-project';

// 좌표: z(가로, 오른쪽 +), r(반경, 위 +). X(지름) = 2r
// G03 = (z,r) 평면에서 반시계, G02 = 시계 (볼록 모서리 X45→X49 Z-2 R2 = G03)
export interface Pt {
  z: number;
  r: number;
}
export type ArcDir = Exclude<SegmentType, 'G01'>;
interface PrimBase {
  a: Pt;
  b: Pt;
  src?: number;
  corner?: 'C' | 'R';
  cv?: number;
  pocketFill?: boolean;
  bad?: boolean;
}
export type LinePrim = PrimBase & { k: 'L' };
export type ArcPrim = PrimBase & { k: 'A'; c: Pt; dir: ArcDir; R: number };
export type Prim = LinePrim | ArcPrim;

export const EPS = 1e-7;
export const CHUCK_Z = -40; // 1차 가공: 척킹부 바깥지름은 Z-40까지 고정 가공
export const GROOVE_W = 4; // 홈 바이트 폭 4mm 고정 (기준점: 공구 왼쪽 모서리)
export const GROOVE_SAFE = 5; // 홈 시작점(급속 이송 안전높이): 홈 왼쪽 Z, X = 홈 왼쪽 구간의 지름 + 5 (1차·2차 공통, 예: ∅49 → X54., 왼쪽 ∅34 → X39.)
export const THREAD_Z = 5; // 나사 시작점: G00 X(M+2) Z5 T0707 M08 (자료 1·3쪽)
export function fmt(v: number): string {
  if (!isFinite(v)) return 'NaN';
  let r = Math.round(v * 1000) / 1000;
  if (Math.abs(r) < 0.0005) r = 0;
  let s = r.toFixed(3).replace(/0+$/, '').replace(/\.$/, '');
  return s === '-0' ? '0' : s;
}
export function nz(v: Cell, d: number): number {
  const n = parseFloat(String(v));
  return isFinite(n) ? n : d;
}
export const V = {
  sub: (a: Pt, b: Pt) => ({ z: a.z - b.z, r: a.r - b.r }),
  add: (a: Pt, b: Pt) => ({ z: a.z + b.z, r: a.r + b.r }),
  mul: (a: Pt, k: number) => ({ z: a.z * k, r: a.r * k }),
  len: (a: Pt) => Math.hypot(a.z, a.r),
  dot: (a: Pt, b: Pt) => a.z * b.z + a.r * b.r,
  cross: (a: Pt, b: Pt) => a.z * b.r - a.r * b.z,
  norm: (a: Pt) => {
    const l = Math.hypot(a.z, a.r) || 1;
    return { z: a.z / l, r: a.r / l };
  },
};
export function arcCenter(S: Pt, E: Pt, R: number, dir: ArcDir): Pt | null {
  const v = V.sub(E, S),
    d = V.len(v),
    Ra = Math.abs(R);
  if (!(Ra > 0) || d < 1e-9 || d > 2 * Ra + 1e-6) return null;
  const h = Math.sqrt(Math.max(0, Ra * Ra - (d * d) / 4));
  const M = { z: (S.z + E.z) / 2, r: (S.r + E.r) / 2 };
  const left = { z: -v.r / d, r: v.z / d };
  let s = dir === 'G03' ? 1 : -1;
  if (R < 0) s = -s;
  return { z: M.z + s * h * left.z, r: M.r + s * h * left.r };
}
export function arcInfo(S: Pt, E: Pt, C: Pt, dir: ArcDir) {
  const R = Math.hypot(S.z - C.z, S.r - C.r);
  const a0 = Math.atan2(S.r - C.r, S.z - C.z),
    a1 = Math.atan2(E.r - C.r, E.z - C.z);
  let sw = a1 - a0;
  if (dir === 'G03') {
    while (sw <= 1e-9) sw += 2 * Math.PI;
  } else {
    while (sw >= -1e-9) sw -= 2 * Math.PI;
  }
  return { R, a0, sw, C };
}
export function primPts(p: Pick<LinePrim, 'k' | 'a' | 'b'> | Omit<ArcPrim, 'R'>, step: number): Pt[] {
  const out: Pt[] = [];
  if (p.k === 'L') {
    const d = V.len(V.sub(p.b, p.a));
    const n = Math.max(1, Math.ceil(d / step));
    for (let i = 1; i <= n; i++)
      out.push({ z: p.a.z + ((p.b.z - p.a.z) * i) / n, r: p.a.r + ((p.b.r - p.a.r) * i) / n });
  } else {
    const ai = arcInfo(p.a, p.b, p.c, p.dir);
    const n = Math.max(2, Math.ceil((Math.abs(ai.sw) * ai.R) / step));
    for (let i = 1; i <= n; i++) {
      const a = ai.a0 + (ai.sw * i) / n;
      out.push({ z: ai.C.z + ai.R * Math.cos(a), r: ai.C.r + ai.R * Math.sin(a) });
    }
    out[out.length - 1] = { z: p.b.z, r: p.b.r };
  }
  return out;
}
