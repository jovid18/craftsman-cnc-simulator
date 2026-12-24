import type { MillingProject, Prim } from '@/app/models/milling-project';
import { samplePrims } from '@/app/services/milling/geometry';

export function PresetThumbnail({ project: { stock, outer, pockets, holes } }: { project: MillingProject }) {
  const path = (prims: Prim[]) =>
    `M${samplePrims(prims, 10)
      .map(([x, y]) => `${+x.toFixed(1)} ${+(stock.h - y).toFixed(1)}`)
      .join('L')}Z`;
  return (
    <svg viewBox={`-1 -1 ${stock.w + 2} ${stock.h + 2}`} stroke="#1b2230" strokeWidth=".9" aria-hidden="true">
      <rect width={stock.w} height={stock.h} fill="#eef1f5" stroke="#9aa6b8" />
      {outer && <path d={path(outer.prims)} fill="#c9d6e8" />}
      {pockets?.map((p, i) => (
        <path key={i} d={path(p.prims)} fill="#8fb8f5" />
      ))}
      {holes?.map((h, i) => (
        <circle key={i} cx={h.x} cy={stock.h - h.y} r={h.d / 2} fill="#fff" stroke="#d8452f" />
      ))}
    </svg>
  );
}
