import type { TurningToolKey } from '@/app/models/turning-project';
import { GROOVE_W } from './geometry';

export interface RadialStock {
  zmin: number;
  zmax: number;
  dz: number;
  n: number;
  r: Float32Array;
  c: Uint8Array;
  maxR: number;
}
export interface ToolSpec {
  type: TurningToolKey;
  z0: number;
  z1: number;
  low: (d: number) => number;
}

export function makeStock(zmin: number, zmax: number, dz: number): RadialStock {
  const n = Math.round((zmax - zmin) / dz) + 1;
  return { zmin, zmax, dz, n, r: new Float32Array(n), c: new Uint8Array(n), maxR: 0 };
}
export function stockFill(S: RadialStock, z0: number, z1: number, r: number) {
  const i0 = Math.max(0, Math.ceil((z0 - S.zmin) / S.dz - 1e-9)),
    i1 = Math.min(S.n - 1, Math.floor((z1 - S.zmin) / S.dz + 1e-9));
  for (let i = i0; i <= i1; i++) {
    S.r[i] = r;
    S.c[i] = 0;
  }
  S.maxR = Math.max(S.maxR, r);
}
export const TOOLCOL = { rough: 1, finish: 2, groove: 3, thread: 4 };
export function toolSpec(type: TurningToolKey): ToolSpec {
  switch (type) {
    case 'finish': {
      const k = Math.tan((52 * Math.PI) / 180);
      return { type, z0: 0, z1: 5, low: (d) => d * k };
    }
    case 'groove': {
      return { type, z0: 0, z1: GROOVE_W, low: () => 0 };
    }
    case 'thread':
      return { type, z0: -1.8, z1: 1.8, low: (d) => Math.abs(d) * 1.732 };
    default: {
      const k = Math.tan((5 * Math.PI) / 180);
      return { type: 'rough', z0: 0, z1: 8, low: (d) => d * k };
    }
  }
}
export function cutAt(S: RadialStock, tool: ToolSpec, z: number, r: number) {
  if (r > S.maxR + 1e-3) return 0;
  const i0 = Math.max(0, Math.ceil((z + tool.z0 - S.zmin) / S.dz - 1e-6)),
    i1 = Math.min(S.n - 1, Math.floor((z + tool.z1 - S.zmin) / S.dz + 1e-6));
  let rem = 0;
  const col = TOOLCOL[tool.type] || 1;
  for (let i = i0; i <= i1; i++) {
    const zz = S.zmin + i * S.dz,
      low = r + tool.low(zz - z);
    if (S.r[i] > low + 1e-4) {
      const nl = Math.max(0, low);
      rem += S.r[i] - nl;
      S.r[i] = nl;
      S.c[i] = col;
    }
  }
  return rem * S.dz;
}
