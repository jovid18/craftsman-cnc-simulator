import { useMemo } from 'react';
import type { MillingProject } from '@/app/models/milling-project';
import { millingSheet, type Ordinate, round, spread } from '@/app/services/milling/drawing-sheet';

const FONT = 2.3;
const GAP = 2.6;
const MARGIN = 13;
const POCKET_COLORS = ['#cfe2ff', '#8fb8f5', '#5f95e6'];

// 형상의 치수로 그린 연습용 도면. 치수는 모두 왼쪽 아래 원점에서 잰다
export function DrawingSheet({ project }: { project: MillingProject }) {
  const sheet = useMemo(() => millingSheet(project), [project]);
  const { w, h, t } = project.stock,
    { dims } = sheet;
  const legend = [
    ...(project.outer ? [{ color: '#fff', text: `외곽 깊이 ${round(project.outer.depth)}` }] : []),
    ...sheet.pockets.map((p, i) => ({ color: POCKET_COLORS[i % 3], text: `포켓 깊이 ${round(p.depth)}` })),
    ...sheet.holes.slice(0, 1).map((q) => ({ color: '#f7d9d4', text: `Ø${round(q.d)} 관통` })),
  ];
  return (
    <svg
      className="sheet"
      viewBox={`${-MARGIN} ${-h - MARGIN} ${w + 2 * MARGIN} ${h + 2 * MARGIN + 5}`}
      role="img"
      aria-label="연습용 도면"
      fontSize={FONT}
    >
      <rect x={0} y={-h} width={w} height={h} className="stock" />
      {sheet.bosses.map((d) => (
        <path key={d} d={d} className="body" />
      ))}
      {sheet.pockets.map(({ path }, i) => (
        <path key={path} d={path} className="body" style={{ fill: POCKET_COLORS[i % 3] }} />
      ))}
      {sheet.holes.map(({ x, y, d }) => (
        <g key={`${x} ${y}`}>
          <circle cx={x} cy={-y} r={d / 2} className="hole" />
          <path d={`M${x - d / 2 - 1.5} ${-y}h${d + 3}M${x} ${-y - d / 2 - 1.5}v${d + 3}`} className="axis" />
        </g>
      ))}
      <Dims list={dims.bottom} edge={0} out={1} />
      <Dims list={dims.top} edge={-h} out={-1} pocket />
      <Dims list={dims.left} edge={0} out={-1} vertical />
      <Dims list={dims.right} edge={w} out={1} vertical pocket />
      {sheet.radii.map(({ x, y, text, pocket }, i) => (
        <text key={i} x={x} y={-y + FONT / 3} className={pocket ? 'pocket' : undefined}>
          {text}
        </text>
      ))}
      <circle cx={0} cy={0} r={0.9} className="origin" />
      {legend.map(({ color, text }, i) => (
        <g key={text} transform={`translate(${-MARGIN + 2 + i * 23} ${MARGIN + 2.5})`}>
          <rect y={-2} width={3} height={2.4} style={{ fill: color }} className="swatch" />
          <text x={4} className="note">
            {text}
          </text>
        </g>
      ))}
      <text x={-MARGIN + 2 + legend.length * 23} y={MARGIN + 2.5} className="note">
        소재 {round(w)}×{round(h)}×{round(t)}
      </text>
    </svg>
  );
}

// 한 변에 늘어놓은 치수. vertical이면 Y 치수다
function Dims({
  list,
  edge,
  out,
  vertical = false,
  pocket = false,
}: {
  list: Ordinate[];
  edge: number;
  out: 1 | -1;
  vertical?: boolean;
  pocket?: boolean;
}) {
  const places = spread(
    list.map((d) => d.value),
    GAP,
  );
  return list.map(({ value, from }, i) => {
    const near = edge + out * 1.5,
      far = edge + out * 5,
      label = edge + out * 5.6,
      place = places[i],
      anchor = out > 0 === vertical ? 'start' : 'end';
    return (
      <g key={value} className={pocket ? 'pocket' : undefined}>
        <path
          d={vertical ? `M${from} ${-value}H${near}L${far} ${-place}` : `M${value} ${-from}V${near}L${place} ${far}`}
          className="ext"
        />
        <text
          transform={
            vertical
              ? `translate(${label} ${-place + FONT / 3})`
              : `translate(${place + FONT / 3} ${label}) rotate(-90)`
          }
          style={{ textAnchor: anchor }}
        >
          {value}
        </text>
      </g>
    );
  });
}
