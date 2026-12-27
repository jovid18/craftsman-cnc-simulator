import type { MillingProject, Point } from '@/app/models/milling-project';
import { D2R, outerLoops, samplePrims } from './geometry';
import { type CutTool, type Motion, posAt } from './nc-parser';

export interface HeightMap {
  W: number;
  H: number;
  T: number;
  top: number;
  nx: number;
  ny: number;
  h: Float32Array;
  tid: Uint8Array;
  /** 칸마다 마지막으로 깎은 G코드 줄 */
  line: Int32Array;
  /** 지금까지 깎아 낸 부피(mm³) */
  removed: number;
  rapidHits: number;
  rapidLines: Set<number>;
}
export interface TargetMap {
  tg: Float32Array;
  feat: Uint8Array;
}
export type CutTools = Record<number, CutTool>;

export const RES_MM = 0.25;
// stock.top = 소재 윗면 여유(Z0 위로 남은 높이, 예: 산업기사 소재 25 − 완성 23 = 2) → 페이스 밀로 Z0까지 깎아야 함
export function makeStock(prj: MillingProject): HeightMap {
  const W = prj.stock.w,
    H = prj.stock.h,
    nx = Math.round(W / RES_MM),
    ny = Math.round(H / RES_MM),
    top = Math.max(0, +prj.stock.top! || 0);
  return {
    W,
    H,
    T: prj.stock.t,
    top,
    nx,
    ny,
    h: new Float32Array(nx * ny).fill(top),
    tid: new Uint8Array(nx * ny),
    line: new Int32Array(nx * ny).fill(-1),
    removed: 0,
    rapidHits: 0,
    rapidLines: new Set(),
  };
}
export function raster(pts: Point[], S: HeightMap) {
  const m = new Uint8Array(S.nx * S.ny),
    n = pts.length;
  for (let j = 0; j < S.ny; j++) {
    const y = (j + 0.5) * RES_MM,
      xs: number[] = [];
    for (let i = 0, k = n - 1; i < n; k = i++) {
      const a = pts[i],
        b = pts[k];
      if (a[1] > y !== b[1] > y) xs.push(((b[0] - a[0]) * (y - a[1])) / (b[1] - a[1]) + a[0]);
    }
    xs.sort((p, q) => p - q);
    for (let q = 0; q + 1 < xs.length; q += 2) {
      const i0 = Math.max(0, Math.ceil(xs[q] / RES_MM - 0.5)),
        i1 = Math.min(S.nx - 1, Math.floor(xs[q + 1] / RES_MM - 0.5));
      for (let i = i0; i <= i1; i++) m[j * S.nx + i] = 1;
    }
  }
  return m;
}
export function targetMap(prj: MillingProject, S: HeightMap): TargetMap {
  const N = S.nx * S.ny,
    tg = new Float32Array(N),
    feat = new Uint8Array(N);
  if (prj.outer) {
    const os = outerLoops(prj.outer).map((pr) => raster(samplePrims(pr, 1), S));
    for (let k = 0; k < N; k++)
      if (!os.some((o) => o[k])) {
        tg[k] = -prj.outer.depth;
        feat[k] = 1;
      }
  }
  // 포켓마다 번호(4,5,…): 포켓 안의 더 깊은 포켓(단)은 깊은 쪽이 이김, 경계 검사는 포켓별로
  (prj.pockets || []).forEach((pk, pi) => {
    const o = raster(samplePrims(pk.prims, 1), S);
    for (let k = 0; k < N; k++)
      if (o[k] && (!feat[k] || (feat[k] >= 4 && -pk.depth < tg[k]))) {
        tg[k] = -pk.depth;
        feat[k] = 4 + pi;
      }
  });
  for (const h of prj.holes || [])
    for (let j = 0; j < S.ny; j++)
      for (let i = 0; i < S.nx; i++)
        if (Math.hypot((i + 0.5) * RES_MM - h.x, (j + 0.5) * RES_MM - h.y) <= h.d / 2) {
          tg[j * S.nx + i] = -S.T;
          feat[j * S.nx + i] = 3;
        }
  return { tg, feat };
}
export function stamp(S: HeightMap, x: number, y: number, z: number, tool: CutTool, rapid: boolean, line: number) {
  const R = tool.d / 2,
    i0 = Math.max(0, Math.floor((x - R) / RES_MM)),
    i1 = Math.min(S.nx - 1, Math.ceil((x + R) / RES_MM)),
    j0 = Math.max(0, Math.floor((y - R) / RES_MM)),
    j1 = Math.min(S.ny - 1, Math.ceil((y + R) / RES_MM));
  if (z >= (S.top || 0) + 0.001 && tool.kind === 'em') return;
  const tn =
      tool.kind === 'em' || tool.kind === 'fl' || !(tool.ang! > 0 && tool.ang! < 180)
        ? 0
        : 1 / Math.tan((tool.ang! / 2) * D2R),
    R2 = R * R;
  let hit = false;
  for (let j = j0; j <= j1; j++) {
    const cy = (j + 0.5) * RES_MM - y;
    for (let i = i0; i <= i1; i++) {
      const cx = (i + 0.5) * RES_MM - x,
        d2 = cx * cx + cy * cy;
      if (d2 > R2) continue;
      const zz = tn ? z + Math.sqrt(d2) * tn : z,
        k = j * S.nx + i;
      if (zz < S.h[k] - 1e-4) {
        if (rapid && S.h[k] - zz > 0.05 && S.h[k] > -S.T) hit = true;
        S.removed += (S.h[k] - Math.max(zz, -S.T)) * RES_MM * RES_MM;
        S.h[k] = zz;
        S.tid[k] = tool.no;
        S.line[k] = line;
      }
    }
  }
  if (hit) {
    S.rapidHits++;
    S.rapidLines.add(line + 1);
  }
}
export function cutMotion(S: HeightMap, m: Motion, t0: number, t1: number, tools: CutTools) {
  const tool = tools[m.tool];
  if (!tool) return;
  const L = m.len * (t1 - t0),
    n = Math.max(1, Math.ceil(L / 0.2));
  for (let i = 0; i <= n; i++) {
    const q = posAt(m, t0 + ((t1 - t0) * i) / n);
    if (q.z < 0.001 || tool.kind !== 'em') stamp(S, q.x, q.y, q.z, tool, m.type === 'rapid', m.line);
  }
}
