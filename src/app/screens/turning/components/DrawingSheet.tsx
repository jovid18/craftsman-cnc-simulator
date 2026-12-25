import { useMemo } from 'react';
import type { TurningProject } from '@/app/models/turning-project';
import { drawingSheet } from '@/app/services/turning/drawing-sheet';
import type { GeneratedPrograms } from '@/app/services/turning/gcode';
import { fmt } from '@/app/services/turning/geometry';

const FONT = 2.7;
const ROW = 5.5;
const widthOf = (text: string) => text.length * FONT * 0.6;

// 형상의 치수로 그린 연습용 도면
export function DrawingSheet({ project, geometry }: { project: TurningProject; geometry: GeneratedPrograms['geo'] }) {
  const sheet = useMemo(() => drawingSheet(project, geometry), [project, geometry]);
  const { length, radius } = sheet,
    top = -radius - 11,
    first = radius + 6;
  // 위쪽 글자는 왼쪽부터 놓고, 겹치면 오른쪽으로 민다
  let edge = -Infinity;
  const labels = sheet.labels.map((q) => {
    const half = widthOf(q.text) / 2,
      x = Math.max(q.z, edge + half + 1.5);
    edge = x + half;
    return { ...q, x };
  });
  const right = Math.max(5, edge + 2);
  return (
    <svg
      className="sheet"
      viewBox={`${-length - 6} ${top - 4} ${length + 6 + right} ${first + 2 * ROW + 11 - top}`}
      role="img"
      aria-label="연습용 도면"
      fontSize={FONT}
    >
      <path d={sheet.outline} className="body" />
      {sheet.edges.map(({ z, r }, i) => (
        <path key={i} d={`M${z} ${-r}V${r}`} className="edge" />
      ))}
      {sheet.threads.map(({ from, to, r }, i) => (
        <path key={i} d={`M${from} ${-r}H${to}M${from} ${r}H${to}`} className="edge" />
      ))}
      <path d={`M${-length - 4} 0H4`} className="axis" />
      {sheet.diameters.map(({ z, d }, i) => {
        // 이웃한 지름 글자가 겹치지 않게 중심선 위아래로 번갈아 적는다
        const order = sheet.diameters.filter((q) => q.z < z).length,
          text = `∅${fmt(d)}`,
          y = Math.min(d / 2 - widthOf(text) / 2, widthOf(text) / 2 + 1.5) * (order % 2 ? 1 : -1);
        return (
          <g key={i}>
            <path d={`M${z} ${-d / 2}V${d / 2}`} className="dim" />
            <Arrow x={z} y={-d / 2} turn={0} />
            <Arrow x={z} y={d / 2} turn={180} />
            <text transform={`translate(${z - 0.5} ${y}) rotate(-90)`}>{text}</text>
          </g>
        );
      })}
      {sheet.lengths.map(({ from, to, row }, i) => {
        const y = first + row * ROW,
          tight = from - to < 4;
        return (
          <g key={i}>
            <path d={`M${from} ${y + 1}V${radius + 1}M${to} ${y + 1}V${radius + 1}`} className="ext" />
            <path d={`M${from} ${y}H${to}`} className="dim" />
            {!tight && <Arrow x={from} y={y} turn={90} />}
            {!tight && <Arrow x={to} y={y} turn={-90} />}
            <text x={(from + to) / 2} y={y - 0.7}>
              {fmt(from - to)}
            </text>
          </g>
        );
      })}
      {labels.map(({ z, r, x, text }, i) => (
        <g key={i}>
          <path d={`M${x} ${top + 1}L${z} ${-r}`} className="dim" />
          <text x={x} y={top}>
            {text}
          </text>
        </g>
      ))}
      <text x={-length} y={first + 2 * ROW + 5} className="note">
        {sheet.notes.join(' · ')}
      </text>
    </svg>
  );
}

const Arrow = ({ x, y, turn }: { x: number; y: number; turn: number }) => (
  <path d="M0 0L.45 1.6H-.45Z" transform={`translate(${x} ${y}) rotate(${turn})`} className="arrow" />
);
