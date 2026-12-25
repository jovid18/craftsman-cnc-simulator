import type { TurningProject } from '@/app/models/turning-project';
import { fitCanvas } from '@/app/libs/canvas';
import { type GeneratedPrograms, generate, thrData } from './gcode';
import { fmt, GROOVE_SAFE, primPts, THREAD_Z } from './geometry';
import { maxDiaIn } from './profile';

type Geometry = GeneratedPrograms['geo'];

// 완성 형상의 외형선: Z마다 반지름 (형상이 없는 곳은 -1)
function designColumns(prj: TurningProject, g: Geometry, dz: number) {
  const s = prj.s,
    Lp = s.partL,
    L1 = s.chuckL;
  const zmin = -Lp - 2,
    zmax = 2,
    n = Math.round((zmax - zmin) / dz) + 1,
    r = new Float32Array(n).fill(-1);
  const idx = (z: number) => Math.round((z - zmin) / dz);
  const put = (z: number, v: number, arr: Float32Array) => {
    const i = idx(z);
    if (i >= 0 && i < n && v > arr[i]) arr[i] = v;
  };
  const c2 = new Float32Array(n).fill(-1),
    c1 = new Float32Array(n).fill(-1);
  let zE2 = 0;
  g.g2.prims.forEach((p) => {
    [p.a, ...primPts(p, dz / 2)].forEach((q) => put(q.z, q.r, c2));
    zE2 = Math.min(zE2, p.b.z);
  });
  g.g1.prims.forEach((p) =>
    [p.a, ...primPts(p, dz / 2)].forEach((q) => {
      if (q.z >= -L1 - dz) put(-Lp - q.z, q.r, c1);
    }),
  );
  for (let i = 0; i < n; i++) {
    const z = zmin + i * dz;
    if (z >= zE2 - 1e-9 && c2[i] >= 0) r[i] = c2[i];
    else if (c1[i] >= 0) r[i] = c1[i];
    else if (c2[i] >= 0) r[i] = c2[i];
  }
  // 빈 칸 메우기
  for (let i = 1; i < n - 1; i++) if (r[i] < 0 && r[i - 1] >= 0 && r[i + 1] >= 0) r[i] = Math.min(r[i - 1], r[i + 1]);
  const notch = (z0: number, z1: number, d: number) => {
    for (let i = Math.max(0, Math.ceil((z0 - zmin) / dz)); i <= Math.min(n - 1, Math.floor((z1 - zmin) / dz)); i++)
      if (r[i] > d / 2) r[i] = d / 2;
  };
  prj.op2.grooves.forEach((q) => {
    if (isFinite(+q.zl) && +q.w > 0 && +q.d > 0) notch(+q.zl, +q.zl + +q.w, +q.d);
  });
  prj.op1.grooves.forEach((q) => {
    if (isFinite(+q.zl) && +q.w > 0 && +q.d > 0) notch(-Lp - (+q.zl + +q.w), -Lp - +q.zl, +q.d);
  });
  return { zmin, dz, n, r };
}
export function drawPreview(cv: HTMLCanvasElement, prj: TurningProject, geo: Geometry) {
  const fit = fitCanvas(cv);
  if (!fit) return;
  const { ctx, w, h } = fit;
  ctx.clearRect(0, 0, w, h);
  const s = prj.s,
    Lp = s.partL,
    L1 = s.chuckL,
    R = s.stockD / 2;
  const zL = -Lp - 8,
    zR = 13,
    rT = R + 11,
    rB = -R - 17;
  const sc = Math.min((w - 30) / (zR - zL), (h - 20) / (rT - rB));
  const ox = 15 + (w - 30 - (zR - zL) * sc) / 2 - zL * sc,
    oy = 10 + rT * sc;
  const X = (z: number) => ox + z * sc,
    Y = (r: number) => oy - r * sc;
  const C = designColumns(prj, geo, 0.02);
  // 소재 외곽(점선)
  ctx.setLineDash([4, 4]);
  ctx.strokeStyle = '#b9c3d2';
  ctx.lineWidth = 1;
  ctx.strokeRect(X(-(s.stockL - (s.stockL - Lp) / 2)), Y(R), s.stockL * sc, 2 * R * sc);
  ctx.setLineDash([]);
  // 영역 표시
  ctx.fillStyle = 'rgba(31,99,214,.05)';
  ctx.fillRect(X(-(Lp - L1)), Y(R + 6), (Lp - L1) * sc, (2 * R + 12) * sc);
  ctx.fillStyle = 'rgba(217,119,6,.06)';
  ctx.fillRect(X(-Lp), Y(R + 6), L1 * sc, (2 * R + 12) * sc);
  // 형상
  ctx.beginPath();
  let started = false;
  const top: [number, number][] = [];
  for (let i = 0; i < C.n; i++) if (C.r[i] >= 0) top.push([C.zmin + i * C.dz, C.r[i]]);
  if (top.length) {
    ctx.moveTo(X(top[0][0]), Y(0));
    top.forEach((p) => ctx.lineTo(X(p[0]), Y(p[1])));
    ctx.lineTo(X(top[top.length - 1][0]), Y(0));
    for (let i = top.length - 1; i >= 0; i--) ctx.lineTo(X(top[i][0]), Y(-top[i][1]));
    ctx.lineTo(X(top[0][0]), Y(0));
    ctx.fillStyle = '#e3e9f1';
    ctx.fill();
    ctx.strokeStyle = '#1b2230';
    ctx.lineWidth = 1.4;
    ctx.stroke();
    started = true;
  }
  // 나사 골지름 (가는 선)
  prj.op2.threads.forEach((t) => {
    if (!(+t.m > 0 && +t.p > 0)) return;
    const rr = (+t.m - 2 * thrData(+t.p).h) / 2;
    ctx.strokeStyle = '#5b6b85';
    ctx.lineWidth = 0.8;
    [1, -1].forEach((sg) => {
      ctx.beginPath();
      ctx.moveTo(X(+t.zs - 1.5), Y(sg * rr));
      ctx.lineTo(X(+t.ze), Y(sg * rr));
      ctx.stroke();
    });
    ctx.fillStyle = '#5b6b85';
    ctx.font = '11px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(`M${fmt(+t.m)}×${fmt(+t.p)}`, X((+t.zs + +t.ze) / 2), Y(-+t.m / 2) + 14);
  });
  // 중심선
  ctx.strokeStyle = '#d9485f';
  ctx.lineWidth = 0.8;
  ctx.setLineDash([14, 3, 3, 3]);
  ctx.beginPath();
  ctx.moveTo(X(zL + 2), Y(0));
  ctx.lineTo(X(zR - 2), Y(0));
  ctx.stroke();
  ctx.setLineDash([]);
  // 점 번호 · 치수
  ctx.font = '11px sans-serif';
  ctx.textAlign = 'center';
  const verts2 = geo.g2.verts;
  const dimY = Y(-R - 6);
  const zs = new Set<number>();
  verts2.forEach((v, i) => {
    if (i === 0) return;
    ctx.fillStyle = '#1f63d6';
    ctx.beginPath();
    ctx.arc(X(v.z), Y(v.r), 2.5, 0, 7);
    ctx.fill();
    const lx = X(v.z) + (i % 2 ? -9 : 9),
      ly = Y(v.r) - 9;
    ctx.beginPath();
    ctx.arc(lx, ly, 7, 0, 7);
    ctx.fillStyle = '#1f63d6';
    ctx.fill();
    ctx.fillStyle = '#fff';
    ctx.font = 'bold 9px sans-serif';
    ctx.fillText(String(i), lx, ly + 3);
    ctx.font = '11px sans-serif';
    zs.add(Math.round(v.z * 1000) / 1000);
  });
  // 지름 라벨 (수평 구간)
  const seg2 = prj.op2.segs;
  for (let i = 1; i < verts2.length; i++) {
    const a = verts2[i - 1],
      b = verts2[i];
    if (seg2[i - 1].t === 'G01' && Math.abs(a.r - b.r) < 1e-9 && Math.abs(a.z - b.z) > 4 && b.r > 0) {
      ctx.fillStyle = '#334';
      ctx.fillText('∅' + fmt(b.r * 2), X((a.z + b.z) / 2), Y(b.r) - 20);
    }
  }
  // Z 좌표 눈금
  ctx.strokeStyle = '#9aa6b8';
  ctx.fillStyle = '#55627a';
  ctx.lineWidth = 0.7;
  [...zs]
    .sort((a, b) => b - a)
    .forEach((z, k) => {
      ctx.beginPath();
      ctx.moveTo(X(z), Y(-R - 1));
      ctx.lineTo(X(z), dimY + (k % 2) * 12 + 2);
      ctx.stroke();
      ctx.save();
      ctx.translate(X(z), dimY + (k % 2) * 12 + 12);
      ctx.fillText('Z' + fmt(z), 0, 0);
      ctx.restore();
    });
  // 영역 라벨
  ctx.fillStyle = '#1f63d6';
  ctx.font = 'bold 12px sans-serif';
  ctx.fillText(`2차 가공 ${fmt(Lp - L1)}  (원점: 오른쪽 끝)`, X(-(Lp - L1) / 2), Y(R + 8));
  ctx.fillStyle = '#b45309';
  ctx.fillText(`1차 가공 척킹부 ${fmt(L1)}  (원점: 왼쪽 끝)`, X(-Lp + L1 / 2), Y(R + 8));
  // 원점 표시
  const org = (z: number, label: string, col: string) => {
    ctx.strokeStyle = col;
    ctx.fillStyle = col;
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.arc(X(z), Y(0), 5, 0, 7);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(X(z), Y(0));
    ctx.arc(X(z), Y(0), 5, -Math.PI / 2, 0);
    ctx.closePath();
    ctx.fill();
    ctx.font = '11px sans-serif';
    ctx.fillText(label, X(z), Y(0) + 18);
  };
  org(0, '2차 Z0', '#1f63d6');
  org(-Lp, '1차 Z0', '#b45309');
  // 시작점 마커
  const sx = s.stockD + 5;
  ctx.fillStyle = '#111';
  const dia = (z: number, r: number) => {
    ctx.beginPath();
    ctx.moveTo(X(z), Y(r) - 6);
    ctx.lineTo(X(z) + 6, Y(r));
    ctx.lineTo(X(z), Y(r) + 6);
    ctx.lineTo(X(z) - 6, Y(r));
    ctx.closePath();
    ctx.fill();
  };
  dia(s.startZ, sx / 2);
  ctx.font = '11px sans-serif';
  ctx.textAlign = 'left';
  ctx.fillText(`X${fmt(sx)} Z${fmt(s.startZ)}`, X(s.startZ) + 8, Y(sx / 2) + 4);
  prj.op2.grooves.forEach((g) => {
    if (!isFinite(+g.zl)) return;
    const ax = Math.max(maxDiaIn(geo.g2.prims, +g.zl, 0), +g.d) + GROOVE_SAFE;
    ctx.fillStyle = '#111';
    ctx.beginPath();
    ctx.arc(X(+g.zl), Y(ax / 2), 4.5, 0, 7);
    ctx.fill();
  });
  prj.op2.threads.forEach((t) => {
    if (!(+t.m > 0)) return;
    const z = THREAD_Z,
      r = (+t.m + 2) / 2;
    ctx.fillStyle = '#111';
    ctx.beginPath();
    ctx.moveTo(X(z), Y(r) - 6);
    ctx.lineTo(X(z) + 6, Y(r) + 4);
    ctx.lineTo(X(z) - 6, Y(r) + 4);
    ctx.closePath();
    ctx.fill();
  });
  prj.op1.grooves.forEach((g) => {
    if (!isFinite(+g.zl)) return;
    const z = -Lp - (+g.zl + +g.w),
      ax = Math.max(maxDiaIn(geo.g1.prims, +g.zl, 0) || s.stockD, +g.d) + GROOVE_SAFE;
    ctx.fillStyle = '#b45309';
    ctx.beginPath();
    ctx.arc(X(z + +g.w), Y(ax / 2), 4.5, 0, 7);
    ctx.fill();
  });
  if (!started) {
    ctx.fillStyle = '#8892a3';
    ctx.textAlign = 'center';
    ctx.font = '14px sans-serif';
    ctx.fillText('왼쪽 표에 2차 가공 형상을 입력하면 완성 형상이 표시됩니다.', w / 2, h / 2);
  }
}

// 공개도면 번호판에 그릴 외형선 (SVG path)
export const outlinePath = (prj: TurningProject) => shapePath(prj, generate(prj).geo, 0.25);

export function shapePath(prj: TurningProject, geo: Geometry, dz: number): string {
  const C = designColumns(prj, geo, dz),
    top: [number, number][] = [];
  for (let i = 0; i < C.n; i++) if (C.r[i] >= 0) top.push([C.zmin + i * C.dz, C.r[i]]);
  const line = (k: number, pts: [number, number][]) =>
    pts.map(([z, r]) => `${+z.toFixed(2)} ${+(k * r).toFixed(2)}`).join('L');
  return `M${line(-1, top)}L${line(1, top.toReversed())}Z`;
}
