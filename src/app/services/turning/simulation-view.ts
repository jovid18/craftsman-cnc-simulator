import { maxDiaIn } from './profile';
import type { TurningProject, TurningToolKey } from '@/app/models/turning-project';
import type { fitCanvas } from '@/app/libs/canvas';
import { GROOVE_W, type Prim, primPts, type Pt } from './geometry';
import type { TurningMotion } from './nc-runner';
import { motionPos, type TurningSimulation } from './simulation';

type Canvas = NonNullable<ReturnType<typeof fitCanvas>>;

const COLS = ['#9aa8ba', '#ffb347', '#5ee0ff', '#8ce99a', '#e599f7'];
export interface SimulationView {
  sc: number;
  sc0: number;
  ox: number;
  oy: number;
}
export interface SimulationDrawOptions {
  path: boolean;
  design: Prim[] | null;
}

// 소재와 척이 모두 보이게 맞춘다
export function fitView(w: number, h: number, prj: TurningProject): SimulationView {
  const s = prj.s,
    R = s.stockD / 2,
    zL = -(s.stockL + 6),
    zR = 40,
    rT = R + 36,
    rB = -R - 8;
  const sc = Math.min((w - 20) / (zR - zL), (h - 20) / (rT - rB));
  return { sc, sc0: sc, ox: 10 + (w - 20 - (zR - zL) * sc) / 2 - zL * sc, oy: 10 + rT * sc };
}

export function drawSimulation(
  canvas: Canvas,
  sim: TurningSimulation,
  view: SimulationView,
  opt: SimulationDrawOptions,
) {
  const { ctx, w, h } = canvas,
    { sc, ox, oy } = view,
    X = (z: number) => ox + z * sc,
    Y = (r: number) => oy - r * sc;
  ctx.fillStyle = '#0e1726';
  ctx.fillRect(0, 0, w, h);
  // 격자
  ctx.strokeStyle = 'rgba(255,255,255,.05)';
  ctx.lineWidth = 1;
  const z0 = Math.floor(-ox / sc / 10) * 10,
    z1 = (w - ox) / sc;
  for (let z = z0; z <= z1; z += 10) {
    ctx.beginPath();
    ctx.moveTo(X(z), 0);
    ctx.lineTo(X(z), h);
    ctx.stroke();
  }
  const r0 = Math.floor((oy - h) / sc / 10) * 10,
    r1 = oy / sc;
  for (let r = r0; r <= r1; r += 10) {
    ctx.beginPath();
    ctx.moveTo(0, Y(r));
    ctx.lineTo(w, Y(r));
    ctx.stroke();
  }
  const env = sim.env,
    S = sim.stock;
  // 척
  const j = env.jaw;
  ctx.fillStyle = '#3b4a63';
  ctx.strokeStyle = '#5c6f8f';
  [1, -1].forEach((sg) => {
    const y1 = Y(sg * j.r),
      y2 = Y(sg * (j.r + 12));
    ctx.fillRect(X(j.z - 28), Math.min(y1, y2), 28 * sc, Math.abs(y2 - y1));
    ctx.strokeRect(X(j.z - 28), Math.min(y1, y2), 28 * sc, Math.abs(y2 - y1));
  });
  ctx.fillStyle = '#26334a';
  ctx.fillRect(X(j.z - 60), Y(j.r + 22), 32 * sc, (2 * j.r + 44) * sc);
  // 소재
  const pts: number[] = [];
  for (let i = 0; i < S.n; i++) if (S.r[i] > 0) pts.push(i);
  if (pts.length) {
    ctx.beginPath();
    let segStart: number | null = null;
    const flush = (a: number, b: number) => {
      ctx.moveTo(X(S.zmin + a * S.dz), Y(0));
      for (let i = a; i <= b; i++) ctx.lineTo(X(S.zmin + i * S.dz), Y(S.r[i]));
      ctx.lineTo(X(S.zmin + b * S.dz), Y(0));
      for (let i = b; i >= a; i--) ctx.lineTo(X(S.zmin + i * S.dz), Y(-S.r[i]));
      ctx.closePath();
    };
    let prev = -2;
    pts.forEach((i) => {
      if (i !== prev + 1) {
        if (segStart != null) flush(segStart, prev);
        segStart = i;
      }
      prev = i;
    });
    flush(segStart!, prev);
    const gr = ctx.createLinearGradient(0, Y(S.maxR), 0, Y(-S.maxR));
    gr.addColorStop(0, '#c9d3df');
    gr.addColorStop(0.45, '#8996a8');
    gr.addColorStop(0.55, '#7c899c');
    gr.addColorStop(1, '#aab5c4');
    ctx.fillStyle = gr;
    ctx.fill();
    // 가공면 색
    ctx.lineWidth = 2;
    let i = 0;
    while (i < S.n) {
      if (S.r[i] <= 0) {
        i++;
        continue;
      }
      const c = S.c[i];
      let k = i;
      while (k + 1 < S.n && S.c[k + 1] === c && S.r[k + 1] > 0) k++;
      ctx.strokeStyle = COLS[c];
      [1, -1].forEach((sg) => {
        ctx.beginPath();
        ctx.moveTo(X(S.zmin + i * S.dz), Y(sg * S.r[i]));
        for (let q = i + 1; q <= k; q++) ctx.lineTo(X(S.zmin + q * S.dz), Y(sg * S.r[q]));
        ctx.stroke();
      });
      i = k + 1;
    }
  }
  // 중심선
  ctx.strokeStyle = 'rgba(255,120,120,.6)';
  ctx.lineWidth = 1;
  ctx.setLineDash([12, 3, 3, 3]);
  ctx.beginPath();
  ctx.moveTo(0, Y(0));
  ctx.lineTo(w, Y(0));
  ctx.stroke();
  ctx.setLineDash([]);
  // 도면 형상
  const prims = opt.design;
  if (prims) {
    ctx.strokeStyle = '#ff6b6b';
    ctx.lineWidth = 1.2;
    ctx.setLineDash([5, 3]);
    [1, -1].forEach((sg) => {
      ctx.beginPath();
      ctx.moveTo(X(0), Y(0));
      prims.forEach((p) => primPts(p, 0.2).forEach((q) => ctx.lineTo(X(q.z), Y(sg * q.r))));
      // 홈은 형상과 따로 적혀 있다
      for (const g of sim.project[`op${sim.op}`].grooves) {
        const z0 = +g.zl,
          z1 = z0 + +g.w,
          r = maxDiaIn(prims, z0, z1) / 2;
        ctx.moveTo(X(z1), Y(sg * r));
        for (const [z, at] of [
          [z1, +g.d / 2],
          [z0, +g.d / 2],
          [z0, r],
        ])
          ctx.lineTo(X(z), Y(sg * at));
      }
      ctx.stroke();
    });
    ctx.setLineDash([]);
  }
  // 원점
  ctx.strokeStyle = '#ffd43b';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.arc(X(0), Y(0), 5, 0, 7);
  ctx.stroke();
  ctx.fillStyle = '#ffd43b';
  ctx.font = '11px sans-serif';
  ctx.textAlign = 'left';
  ctx.fillText('Z0', X(0) + 7, Y(0) - 7);
  // 경로
  if (opt.path) {
    const drawM = (m: TurningMotion, upto?: number) => {
      if (m.kind === 'stop' || m.kind === 'dwell') return;
      ctx.strokeStyle = m.kind === 'rapid' ? '#8c94a1' : m.kind === 'thread' ? '#da77f2' : '#4dabf7';
      ctx.setLineDash(m.kind === 'rapid' ? [4, 4] : []);
      ctx.lineWidth = m.kind === 'rapid' ? 1 : 1.3;
      ctx.beginPath();
      ctx.moveTo(X(m.pts[0].z), Y(m.pts[0].r));
      if (upto == null) {
        for (let i = 1; i < m.pts.length; i++) ctx.lineTo(X(m.pts[i].z), Y(m.pts[i].r));
      } else {
        for (let i = 1; i < m.pts.length && m.cum[i] <= upto; i++) ctx.lineTo(X(m.pts[i].z), Y(m.pts[i].r));
        const p = motionPos(m, upto);
        ctx.lineTo(X(p.z), Y(p.r));
      }
      ctx.stroke();
    };
    ctx.globalAlpha = 0.85;
    for (let k = 0; k < sim.index && k < sim.motions.length; k++) drawM(sim.motions[k]);
    if (sim.index < sim.motions.length && sim.t > 0) drawM(sim.motions[sim.index], sim.t);
    ctx.globalAlpha = 1;
    ctx.setLineDash([]);
  }
  // 공구
  const cur = sim.current ?? sim.motions[0];
  const T = cur ? cur.tool : 0,
    type = env.tools[T];
  if (T) drawTool(ctx, type, sim.pos, X, Y, sim.hits.at(-1)?.line === cur.line);
  // 정보
  ctx.fillStyle = 'rgba(255,255,255,.75)';
  ctx.font = '12px sans-serif';
  ctx.textAlign = 'left';
  ctx.fillText(
    sim.op === 1 ? '1차 가공 – 척킹부 (도면 왼쪽을 돌려 물림)' : '2차 가공 – 1차 가공 결과를 돌려 물림',
    12,
    18,
  );
}
type Scale = (v: number) => number;
function drawTool(
  ctx: CanvasRenderingContext2D,
  type: TurningToolKey | undefined,
  p: Pt,
  X: Scale,
  Y: Scale,
  hit: boolean,
) {
  const poly = (arr: number[][], fill: string, stroke: string) => {
    ctx.beginPath();
    arr.forEach((q, i) => {
      const x = X(p.z + q[0]),
        y = Y(p.r + q[1]);
      if (i) ctx.lineTo(x, y);
      else ctx.moveTo(x, y);
    });
    ctx.closePath();
    ctx.fillStyle = fill;
    ctx.fill();
    ctx.strokeStyle = stroke;
    ctx.lineWidth = 1;
    ctx.stroke();
  };
  const dir = (deg: number, L: number) => [Math.cos((deg * Math.PI) / 180) * L, Math.sin((deg * Math.PI) / 180) * L];
  const ins = hit ? '#ff4d4f' : '#ffd43b',
    body = '#5f6f89';
  if (type === 'groove') {
    const w = GROOVE_W;
    poly(
      [
        [-1, 14],
        [w + 5, 14],
        [w + 5, 40],
        [-1, 40],
      ],
      body,
      '#8aa0c0',
    );
    poly(
      [
        [0, 0],
        [w, 0],
        [w, 14],
        [0, 14],
      ],
      ins,
      '#222',
    );
  } else if (type === 'thread') {
    poly(
      [
        [-3, 8],
        [5, 8],
        [5, 40],
        [-3, 40],
      ],
      body,
      '#8aa0c0',
    );
    poly(
      [
        [0, 0],
        [1.9, 3.3],
        [2.6, 8],
        [-2.6, 8],
        [-1.9, 3.3],
      ],
      ins,
      '#222',
    );
  } else if (type === 'finish') {
    const a = dir(87, 9),
      b = dir(52, 9);
    poly(
      [
        [1, 10],
        [10, 10],
        [10, 40],
        [1, 40],
      ],
      body,
      '#8aa0c0',
    );
    poly([[0, 0], a, [a[0] + b[0], a[1] + b[1]], b], ins, '#222');
  } else {
    const a = dir(85, 8),
      b = dir(5, 8);
    poly(
      [
        [1, 7],
        [13, 7],
        [13, 40],
        [1, 40],
      ],
      body,
      '#8aa0c0',
    );
    poly([[0, 0], a, [a[0] + b[0], a[1] + b[1]], b], ins, '#222');
  }
  ctx.fillStyle = '#fff';
  ctx.beginPath();
  ctx.arc(X(p.z), Y(p.r), 2, 0, 7);
  ctx.fill();
}
