import type { Segment } from '@/app/models/turning-project';
import { arcCenter, type ArcDir, arcInfo, EPS, fmt, nz, type Prim, primPts, type Pt, V } from './geometry';

export interface Profile {
  prims: Prim[];
  errs: string[];
  warns: string[];
  verts: Pt[];
  end: Pt;
}
export interface ConcavePocket {
  L: number;
  start: Pt;
  end: Pt;
  prims: Prim[];
}
export interface Envelope {
  rough: Prim[];
  pockets: ConcavePocket[];
  errs: string[];
}
interface Corner {
  type: 'C' | 'R';
  v: number;
  t: number;
  dir: ArcDir;
}

export function expandProfile(segs: Segment[]): Profile {
  const errs: string[] = [],
    warns: string[] = [];
  const Vx = [{ z: 0, r: 0 }];
  segs.forEach((s) => Vx.push({ z: nz(s.z, 0), r: nz(s.x, 0) / 2 }));
  const n = segs.length;
  const inPt = Vx.map((p) => ({ ...p })),
    outPt = Vx.map((p) => ({ ...p })),
    corner: (Corner | null)[] = Array.from({ length: n + 1 }, () => null);
  for (let i = 1; i <= n; i++) {
    const s = segs[i - 1];
    const cv = nz(s.cv, 0);
    if (!s.ct || !(cv > 0)) continue;
    if (s.t !== 'G01') {
      errs.push(`${i}번 점: 원호의 끝점에는 C/R을 지정할 수 없습니다 (직선-직선 모서리만 가능).`);
      continue;
    }
    const nx = segs[i];
    if (nx && nx.t !== 'G01') {
      errs.push(`${i}번 점: 다음 구간이 원호이므로 C/R을 지정할 수 없습니다.`);
      continue;
    }
    const d1 = V.sub(Vx[i], Vx[i - 1]);
    if (V.len(d1) < 1e-9) continue;
    const u1 = V.norm(d1);
    const u2 = nx ? V.norm(V.sub(Vx[i + 1], Vx[i])) : { z: -1, r: 0 };
    const dt = Math.max(-1, Math.min(1, V.dot(u1, u2)));
    const phi = Math.acos(dt);
    if (phi < 1e-6) {
      warns.push(`${i}번 점: 직선이 일직선이라 모서리 처리를 생략했습니다.`);
      continue;
    }
    const t = s.ct === 'C' ? cv : cv * Math.tan(phi / 2);
    corner[i] = { type: s.ct, v: cv, t, dir: V.cross(u1, u2) > 0 ? 'G03' : 'G02' };
    inPt[i] = { z: Vx[i].z - t * u1.z, r: Vx[i].r - t * u1.r };
    outPt[i] = { z: Vx[i].z + t * u2.z, r: Vx[i].r + t * u2.r };
  }
  for (let i = 1; i <= n; i++) {
    if (segs[i - 1].t !== 'G01') continue;
    const L = V.len(V.sub(Vx[i], Vx[i - 1]));
    const used = (corner[i - 1]?.t ?? 0) + (corner[i]?.t ?? 0);
    if (used > L + 1e-6) errs.push(`${i}번 구간(길이 ${fmt(L)})이 모서리 C/R 크기보다 짧습니다.`);
  }
  const prims: Prim[] = [];
  let cur = outPt[0];
  for (let i = 1; i <= n; i++) {
    const s = segs[i - 1];
    if (s.t === 'G01') {
      const end = inPt[i];
      if (V.len(V.sub(end, cur)) > 1e-9) prims.push({ k: 'L', a: cur, b: end, src: i });
    } else {
      const R = nz(s.r, 0);
      const C = arcCenter(cur, Vx[i], R, s.t);
      if (!C) {
        errs.push(`${i}번 원호: R${fmt(R)}이(가) 너무 작거나 없습니다 (두 점 거리 ${fmt(V.len(V.sub(Vx[i], cur)))}).`);
        prims.push({ k: 'L', a: cur, b: Vx[i], src: i, bad: true });
      } else prims.push({ k: 'A', a: cur, b: Vx[i], R: Math.abs(R), dir: s.t, c: C, src: i });
    }
    const c = corner[i];
    if (c) {
      if (c.type === 'C') prims.push({ k: 'L', a: inPt[i], b: outPt[i], src: i, corner: 'C', cv: c.v });
      else
        prims.push({
          k: 'A',
          a: inPt[i],
          b: outPt[i],
          R: c.v,
          dir: c.dir,
          c: arcCenter(inPt[i], outPt[i], c.v, c.dir)!,
          src: i,
          corner: 'R',
          cv: c.v,
        });
    }
    cur = outPt[i];
  }
  // 검사
  for (let i = 1; i <= n; i++) {
    if (Vx[i].z > Vx[i - 1].z + 1e-9)
      warns.push(`${i}번 점: Z가 증가합니다(언더컷). G71 Type I에서는 가공할 수 없습니다.`);
  }
  if (n && Math.abs(Vx[1].z) > 1e-9 && segs[0].t === 'G01') warns.push('1번 점: 첫 구간은 보통 단면(Z0)입니다.');
  return { prims, errs, warns, verts: Vx, end: cur };
}
export function crossUp(p: Prim, L: number): { f: number; pt: Pt } | null {
  if (p.k === 'L') {
    const dr = p.b.r - p.a.r;
    if (Math.abs(dr) < EPS) return null;
    const f = (L - p.a.r) / dr;
    if (f <= 1e-9 || f > 1 + 1e-9) return null;
    return { f: Math.min(f, 1), pt: { z: p.a.z + (p.b.z - p.a.z) * Math.min(f, 1), r: L } };
  }
  const ai = arcInfo(p.a, p.b, p.c, p.dir);
  const N = 2000;
  let prev = p.a.r;
  for (let i = 1; i <= N; i++) {
    const r = ai.C.r + ai.R * Math.sin(ai.a0 + (ai.sw * i) / N);
    if (prev < L - 1e-9 && r >= L - 1e-9) {
      let lo = (i - 1) / N,
        hi = i / N;
      for (let k = 0; k < 50; k++) {
        const m = (lo + hi) / 2;
        if (ai.C.r + ai.R * Math.sin(ai.a0 + ai.sw * m) >= L) hi = m;
        else lo = m;
      }
      const am = ai.a0 + ai.sw * hi;
      return { f: hi, pt: { z: ai.C.z + ai.R * Math.cos(am), r: L } };
    }
    prev = r;
  }
  return null;
}
export function splitPrim(p: Prim, c: { f: number; pt: Pt }): [Prim, Prim | null] {
  if (c.f >= 1 - 1e-9) return [p, null];
  const q1 = { ...p, b: c.pt },
    q2 = { ...p, a: c.pt };
  return [q1, q2];
}
export function splitEnvelope(prims: Prim[]): Envelope {
  const rough: Prim[] = [],
    pockets: ConcavePocket[] = [],
    errs: string[] = [];
  let level = 0;
  const tol = 1e-4;
  const list = prims.slice();
  let i = 0;
  while (i < list.length) {
    const p = list[i];
    const pts = [p.a, ...primPts(p, 0.05)];
    let mn = Infinity,
      mx = -Infinity;
    pts.forEach((q) => {
      mn = Math.min(mn, q.r);
      mx = Math.max(mx, q.r);
    });
    if (mn >= level - tol) {
      rough.push(p);
      level = Math.max(level, mx);
      i++;
      continue;
    }
    const Lv = level,
      start = p.a,
      pk = [];
    let j = i,
      closed = null;
    while (j < list.length) {
      const q = list[j];
      if (q.b.r >= Lv - tol) {
        if (q.b.r <= Lv + tol) {
          pk.push(q);
          closed = { pt: q.b, rest: null };
          j++;
          break;
        }
        const c = crossUp(q, Lv) || { f: 1, pt: q.b };
        const [q1, q2] = splitPrim(q, c);
        if (q1) pk.push(q1);
        closed = { pt: c.pt, rest: q2 };
        j++;
        break;
      }
      pk.push(q);
      j++;
    }
    if (!closed) {
      errs.push(
        `Z${fmt(start.z)} 이후 지름이 다시 커지지 않습니다. G71(Type I)은 왼쪽으로 갈수록 지름이 같거나 커져야 합니다.`,
      );
      for (let k = i; k < list.length; k++) rough.push(list[k]);
      break;
    }
    rough.push({ k: 'L', a: start, b: { z: closed.pt.z, r: Lv }, pocketFill: true });
    pockets.push({ L: Lv, start, end: closed.pt, prims: pk });
    i = j;
    if (closed.rest) list.splice(i, 0, closed.rest);
  }
  return { rough, pockets, errs };
}
export function mergeLines(prims: Prim[]): Prim[] {
  const out: Prim[] = [];
  prims.forEach((p) => {
    const q = out[out.length - 1];
    if (q && q.k === 'L' && p.k === 'L' && !q.corner && !p.corner) {
      const d1 = V.sub(q.b, q.a),
        d2 = V.sub(p.b, p.a);
      if (Math.abs(V.cross(V.norm(d1), V.norm(d2))) < 1e-9 && V.dot(d1, d2) > 0) {
        out[out.length - 1] = { ...q, b: p.b, pocketFill: q.pocketFill || p.pocketFill };
        return;
      }
    }
    out.push(p);
  });
  return out;
}
export function pocketPasses(pk: ConcavePocket, maxStep: number): { passes: Prim[][]; depth: number; n: number } {
  let mn = Infinity;
  pk.prims.forEach((p) => [p.a, ...primPts(p, 0.05)].forEach((q) => (mn = Math.min(mn, q.r))));
  const depth = pk.L - mn;
  const p = pk.prims[0];
  const single = pk.prims.length === 1 && p.k === 'A' && Math.abs(p.a.r - pk.L) < 1e-4 && Math.abs(p.b.r - pk.L) < 1e-4;
  if (!(maxStep > 0) || depth <= maxStep + 1e-9 || !single) return { passes: [pk.prims], depth, n: 1 };
  const n = Math.ceil(depth / maxStep - 1e-9),
    passes: Prim[][] = [];
  for (let k = 1; k <= n; k++) {
    const off = depth * (1 - k / n);
    if (off < 1e-9) {
      passes.push([p]);
      continue;
    }
    const C = { z: p.c.z, r: p.c.r + off };
    const dv = C.r - pk.L;
    const h = Math.sqrt(Math.max(0, p.R * p.R - dv * dv));
    const sa = Math.sign(p.a.z - p.c.z) || 1,
      sb = Math.sign(p.b.z - p.c.z) || -1;
    passes.push([
      { k: 'A', a: { z: C.z + sa * h, r: pk.L }, b: { z: C.z + sb * h, r: pk.L }, R: p.R, dir: p.dir, c: C },
    ]);
  }
  return { passes, depth, n };
}
export function maxDiaIn(prims: Prim[], zlo: number, zhi: number) {
  let mx = 0;
  prims.forEach((p) =>
    [p.a, ...primPts(p, 0.05)].forEach((q) => {
      if (q.z > zlo + 1e-6 && q.z <= zhi + 1e-6) mx = Math.max(mx, q.r * 2);
    }),
  );
  return mx;
}
export function diaAt(prims: Prim[], z: number): number | null {
  let best: number | null = null,
    bd = Infinity;
  for (const p of prims)
    for (const q of [p.a, ...primPts(p, 0.05)]) {
      const d = Math.abs(q.z - z);
      if (d < bd - 1e-9 || (Math.abs(d - bd) < 1e-9 && q.r * 2 > best!)) {
        bd = d;
        best = q.r * 2;
      }
    }
  return best;
}
