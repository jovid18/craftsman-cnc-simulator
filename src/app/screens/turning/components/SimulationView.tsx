import { type PointerEvent, useEffect, useRef, useState } from 'react';
import { useCanvas } from '@/app/hooks/use-canvas';
import { fitCanvas } from '@/app/libs/canvas';
import type { Prim } from '@/app/services/turning/geometry';
import type { TurningSimulation } from '@/app/services/turning/simulation';
import { drawSimulation, fitView, type SimulationView as View } from '@/app/services/turning/simulation-view';

const MIN_ZOOM = 0.5;
const MAX_ZOOM = 20;

// 단면 그림. view가 null이면 소재 전체가 보이게 맞춘다
export function SimulationView({
  sim,
  view,
  onView,
  path,
  design,
}: {
  sim: TurningSimulation;
  view: View | null;
  onView: (view: View | null) => void;
  path: boolean;
  design: Prim[] | null;
}) {
  const shown = useRef<View | null>(null);
  const [drag, setDrag] = useState<{ x: number; y: number; view: View } | null>(null);
  const canvas = useCanvas((cv) => {
    const fit = fitCanvas(cv);
    if (!fit) return;
    shown.current = view ?? fitView(fit.w, fit.h, sim.project);
    drawSimulation(fit, sim, shown.current, { path, design });
  });

  // 화면이 함께 굴러가지 않게 하려면 직접 붙여야 한다 (React의 onWheel은 막지 못한다)
  useEffect(() => {
    const cv = canvas.current;
    const zoom = (e: WheelEvent) => {
      const v = shown.current;
      e.preventDefault();
      if (!cv || !v) return;
      const r = cv.getBoundingClientRect(),
        x = e.clientX - r.left,
        y = e.clientY - r.top,
        wheel = Math.max(-60, Math.min(60, e.deltaY)),
        sc = Math.max(v.sc0 * MIN_ZOOM, Math.min(v.sc0 * MAX_ZOOM, v.sc * Math.exp(-wheel * 0.003))),
        f = sc / v.sc;
      shown.current = { ...v, sc, ox: x - (x - v.ox) * f, oy: y - (y - v.oy) * f };
      onView(shown.current);
    };
    cv?.addEventListener('wheel', zoom, { passive: false });
    return () => cv?.removeEventListener('wheel', zoom);
  }, [canvas, onView]);

  const startDrag = (e: PointerEvent<HTMLCanvasElement>) => {
    if (!shown.current) return;
    setDrag({ x: e.clientX, y: e.clientY, view: shown.current });
    e.currentTarget.setPointerCapture(e.pointerId);
  };
  const move = (e: PointerEvent) => {
    if (drag) onView({ ...drag.view, ox: drag.view.ox + e.clientX - drag.x, oy: drag.view.oy + e.clientY - drag.y });
  };
  return (
    <canvas
      className={`section simcanvas${drag ? ' dragging' : ''}`}
      ref={canvas}
      onPointerDown={startDrag}
      onPointerMove={move}
      onPointerUp={() => setDrag(null)}
      onPointerCancel={() => setDrag(null)}
      onDoubleClick={() => onView(null)}
    />
  );
}
