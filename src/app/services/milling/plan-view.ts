import type { MillingProject, Point } from '@/app/models/milling-project';
import { outerLoops, PI, samplePrims } from './geometry';
import { colHex } from './gl-view';
import { arcSw, type Motion } from './nc-parser';
import type { ToolColorKey } from './settings';

export interface PlanViewOptions {
  ext?: [number, number, number, number];
  mot?: Motion[];
  tool?: number;
  noRapid?: boolean;
  /** 형상을 그리지 않고 소재만 그린다 */
  hideShape?: boolean;
  pos?: { x: number; y: number } | null;
  posD?: number;
  colKey?: (no: number) => ToolColorKey;
}
export type CanvasToPart = (px: number, py: number) => Point;

const PATH_COLOR: Record<ToolColorKey, string> = { 1: '#c79500', 3: '#d8452f', 5: '#1d5fd0' };

// 그린 뒤 화면 좌표를 도면 좌표로 바꾸는 함수를 돌려준다

export function view2d(cv: HTMLCanvasElement, prj: MillingProject, opt: PlanViewOptions): CanvasToPart | null {
  const ctx = cv.getContext('2d');
  if (!ctx) return null;
  const dpr = window.devicePixelRatio || 1,
    w = Math.round(cv.clientWidth * dpr) || cv.width,
    h = Math.round(cv.clientHeight * dpr) || cv.height;
  if (cv.width !== w || cv.height !== h) {
    cv.width = w;
    cv.height = h;
  }
  const ext = opt.ext || [-8, -8, prj.stock.w + 8, prj.stock.h + 8],
    sc = Math.min(w / (ext[2] - ext[0]), h / (ext[3] - ext[1])) * 0.95,
    ox = (w - (ext[2] - ext[0]) * sc) / 2 - ext[0] * sc,
    oy = (h + (ext[3] - ext[1]) * sc) / 2 + ext[1] * sc;
  const X = (x: number) => ox + x * sc,
    Y = (y: number) => oy - y * sc;
  ctx.clearRect(0, 0, w, h);
  ctx.lineJoin = 'round';
  ctx.strokeStyle = '#eef1f5';
  ctx.lineWidth = 1;
  for (let g = Math.ceil(ext[0] / 10) * 10; g <= ext[2]; g += 10) {
    ctx.beginPath();
    ctx.moveTo(X(g), Y(ext[1]));
    ctx.lineTo(X(g), Y(ext[3]));
    ctx.stroke();
  }
  for (let g = Math.ceil(ext[1] / 10) * 10; g <= ext[3]; g += 10) {
    ctx.beginPath();
    ctx.moveTo(X(ext[0]), Y(g));
    ctx.lineTo(X(ext[2]), Y(g));
    ctx.stroke();
  }
  const poly = (pts: Point[], fill: string, stroke: string, lw: number) => {
    ctx.beginPath();
    pts.forEach((p, i) => (i ? ctx.lineTo(X(p[0]), Y(p[1])) : ctx.moveTo(X(p[0]), Y(p[1]))));
    ctx.closePath();
    if (fill) {
      ctx.fillStyle = fill;
      ctx.fill();
    }
    if (stroke) {
      ctx.strokeStyle = stroke;
      ctx.lineWidth = lw * dpr;
      ctx.stroke();
    }
  };
  poly(
    [
      [0, 0],
      [prj.stock.w, 0],
      [prj.stock.w, prj.stock.h],
      [0, prj.stock.h],
    ],
    '#e9edf3',
    '#7d8798',
    1,
  );
  if (prj.outer && !opt.hideShape)
    outerLoops(prj.outer).forEach((pr) => poly(samplePrims(pr, 2), '#c9d5e6', '#2a3a55', 1.6));
  for (const pk of (!opt.hideShape && prj.pockets) || []) poly(samplePrims(pk.prims, 2), '#a9c9f7', '#1f4f9a', 1.4);
  for (const hh of (!opt.hideShape && prj.holes) || []) {
    ctx.beginPath();
    ctx.arc(X(hh.x), Y(hh.y), (hh.d / 2) * sc, 0, 2 * PI);
    ctx.fillStyle = '#fff';
    ctx.fill();
    ctx.strokeStyle = '#d8452f';
    ctx.lineWidth = 1.5 * dpr;
    ctx.stroke();
  }
  if (opt.mot) {
    for (const m of opt.mot) {
      if (opt.tool && m.tool !== opt.tool) continue;
      const rap = m.type === 'rapid';
      if (rap && opt.noRapid) continue;
      const key = opt.colKey?.(m.tool) ?? 5;
      ctx.strokeStyle = rap ? 'rgba(120,130,145,.6)' : (PATH_COLOR[key] ?? colHex(key));
      ctx.lineWidth = (rap ? 0.8 : 1.1) * dpr;
      ctx.setLineDash(rap ? [4 * dpr, 3 * dpr] : []);
      ctx.beginPath();
      ctx.moveTo(X(m.from.x), Y(m.from.y));
      if (m.type === 'arc') {
        const { a0, sw } = arcSw(m);
        ctx.arc(X(m.c[0]), Y(m.c[1]), m.r * sc, -a0, -(a0 + sw), sw > 0);
      } else ctx.lineTo(X(m.to.x), Y(m.to.y));
      ctx.stroke();
    }
    ctx.setLineDash([]);
  }
  if (opt.pos) {
    const r = ((opt.posD || 10) / 2) * sc;
    ctx.beginPath();
    ctx.arc(X(opt.pos.x), Y(opt.pos.y), r, 0, 2 * PI);
    ctx.fillStyle = 'rgba(255,170,0,.35)';
    ctx.fill();
    ctx.strokeStyle = '#e08a00';
    ctx.lineWidth = 1.5 * dpr;
    ctx.stroke();
  }
  ctx.strokeStyle = '#c62a2f';
  ctx.lineWidth = 2 * dpr;
  ctx.beginPath();
  ctx.moveTo(X(0), Y(0));
  ctx.lineTo(X(8), Y(0));
  ctx.moveTo(X(0), Y(0));
  ctx.lineTo(X(0), Y(8));
  ctx.stroke();
  ctx.fillStyle = '#c62a2f';
  ctx.font = `${11 * dpr}px sans-serif`;
  ctx.fillText('X', X(9), Y(-1));
  ctx.fillText('Y', X(-2.5), Y(9.5));
  ctx.fillText('원점(0,0)', X(0.5), Y(-3.5));
  return (px, py) => [(px * dpr - ox) / sc, (oy - py * dpr) / sc];
}
