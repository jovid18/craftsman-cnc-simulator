import { COLORS, type Mesh, RED } from '../milling/gl-view';
import type { TurningGap } from './grade';
import type { RadialStock } from './stock';

const SEGMENTS = 64;

// 깎은 모양을 중심선 둘레로 돌려 3D로 만든다. 정답과 다른 곳은 빨갛다
export function revolve(stock: RadialStock, gaps: TurningGap[]): Mesh {
  const { n, r, c, dz, zmin, zmax } = stock,
    NX = SEGMENTS + 1,
    // 양 끝은 막는다
    NY = n + 2,
    pos = new Float32Array(NX * NY * 3),
    nrm = new Float32Array(NX * NY * 3),
    col = new Float32Array(NX * NY * 3);
  for (let j = 0; j < NY; j++) {
    const i = Math.min(n - 1, Math.max(0, j - 1)),
      z = zmin + i * dz,
      cap = j === 0 || j === NY - 1,
      radius = cap ? 0 : r[i],
      a = Math.max(0, i - 1),
      b = Math.min(n - 1, i + 1),
      slope = (r[b] - r[a]) / ((b - a) * dz),
      size = Math.hypot(1, slope),
      along = cap ? (j ? 1 : -1) : -slope / size,
      out = cap ? 0 : 1 / size,
      color = gaps.some((g) => z >= g.from - dz && z <= g.to + dz) ? RED : c[i] ? COLORS[5] : COLORS[0];
    for (let k = 0; k < NX; k++) {
      const turn = (k / SEGMENTS) * 2 * Math.PI,
        cos = Math.cos(turn),
        sin = Math.sin(turn),
        at = (j * NX + k) * 3;
      pos.set([z, radius * cos, radius * sin], at);
      nrm.set([along, out * cos, out * sin], at);
      col.set(color, at);
    }
  }
  return { NX, NY, pos, nrm, col, center: [(zmin + zmax) / 2, 0, 0] };
}
