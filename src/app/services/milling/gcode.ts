import type { ExtraTool, MillingProject, MillingSettings, Point, ToolValues } from '@/app/models/milling-project';
import { D2R, dist, fitLoop, pointInPoly, rotateAt } from './geometry';
import { orderList, pkTool, XTYPES } from './settings';
import { segInside, toolpaths, type Toolpaths } from './toolpaths';

export interface GcodeBlock {
  tool: number;
  name: string;
  desc: string;
  start: number;
  end: number;
}
export interface GeneratedNc {
  text: string;
  lines: string[];
  blocks: GcodeBlock[];
  tp: Toolpaths;
  warn: string[];
}
type Coord = number | null;
interface Pass {
  z: number;
  k: 'o' | 'p';
  i: number;
}
interface Job {
  no: number;
  pri?: number;
  run: () => void;
}

export function num(v: number): string {
  v = Math.round((v + 0) * 1000) / 1000;
  if (Math.abs(v) < 0.0005) v = 0;
  let s = v.toFixed(3).replace(/0+$/, '');
  return s.endsWith('.') ? s + '0' : s;
}
export const tip = (t: ToolValues) => t.d / 2 / Math.tan((t.ang! / 2) * D2R);
export function levels(depth: number, sd: number): number[] {
  const z: number[] = [];
  let c = 0;
  while (c - sd > -depth + 1e-9) {
    c -= sd;
    z.push(c);
  }
  z.push(-depth);
  return z;
}
export function generate(prj: MillingProject, set: MillingSettings): GeneratedNc {
  const TP = toolpaths(prj, set),
    L = ['%', 'O' + prj.prog, 'G40 G49 G80'],
    st: Partial<Record<'X' | 'Y' | 'Z' | 'g', string>> = {},
    blocks: GcodeBlock[] = [];
  function mv(g: string, x: Coord, y?: Coord, z?: Coord, extra?: string) {
    const w: string[] = [],
      pg = st.g;
    if (st.g !== g) {
      w.push(g);
      st.g = g;
    }
    for (const [k, v] of [
      ['X', x],
      ['Y', y],
      ['Z', z],
    ] as const)
      if (v != null && st[k] !== num(v)) {
        w.push(k + num(v));
        st[k] = num(v);
      }
    if (extra) w.push(extra);
    let line = w.join(' ');
    if (!line.startsWith('G')) line = ' ' + line;
    if (line.trim() && !['G0', 'G1', 'G2', 'G3'].includes(line.trim())) L.push(line);
    else st.g = pg;
  }
  const holes = prj.holes || [],
    pad = (n: number) => String(n).padStart(2, '0');
  function holeTool(t: ToolValues, name: string, cyc: string, desc: string) {
    if (!holes.length || t.use === false) return;
    const b = { tool: t.no, name, desc, start: L.length, end: 0 };
    L.push(
      `T${pad(t.no)} M06`,
      `S${t.S} M3`,
      `G90 G54 G0  X${num(holes[0].x)} Y${num(holes[0].y)}`,
      `G43 Z${num(set.safe)} H${pad(t.no)} M8`,
      cyc,
    );
    holes.slice(1).forEach((h) => L.push(` X${num(h.x)} Y${num(h.y)}`));
    L.push('G80', 'G00 Z100.', 'M5', 'M9', 'G49 Z150.');
    b.end = L.length - 1;
    blocks.push(b);
  }
  // 공구 작업 목록 → 공구 번호 순서로 출력 (기본 T01 → T03 → T05)
  const jobs: Job[] = [
    {
      no: set.t1.no,
      run: () =>
        holeTool(
          set.t1,
          '센터드릴',
          `G98 G81 Z${num(-set.t1.depth)} R${num(set.appr)} F${num(set.t1.F)}`,
          '센터드릴 G81',
        ),
    },
    {
      no: set.t3.no,
      run: () =>
        holeTool(
          set.t3,
          '드릴',
          `G98 G83 Z${num(-(set.t3.depth + tip(set.t3)))} Q${num(set.t3.q)} R${num(set.appr)} F${num(set.t3.F)}`,
          '펙드릴 G83',
        ),
    },
    { no: set.t5.no, run: () => roughBlock() },
  ];
  (set.extra || []).forEach((e) => {
    if (e.use === false) return;
    const R = `R${num(set.appr)}`;
    const cyc: Partial<Record<ExtraTool['type'], () => string>> = {
      spot: () => `G98 G81 Z${num(-e.depth!)} ${R} F${num(e.F)}`,
      drill: () =>
        +e.q! > 0
          ? `G98 G83 Z${num(-(e.depth! + tip(e)))} Q${num(e.q!)} ${R} F${num(e.F)}`
          : `G98 G81 Z${num(-(e.depth! + tip(e)))} ${R} F${num(e.F)}`,
      tap: () => `G98 G84 Z${num(-e.depth!)} ${R} F${num(e.S * e.pitch!)}`,
      ream: () => `G98 G85 Z${num(-e.depth!)} ${R} F${num(e.F)}`,
      cbore: () => `G98 G82 Z${num(-e.depth!)} ${R} P${Math.round(e.dwell || 0)} F${num(e.F)}`,
    };
    const X = XTYPES[e.type];
    if (e.type === 'fin') jobs.push({ no: e.no, run: () => finBlock(e) });
    else if (e.type === 'face') jobs.push({ no: e.no, pri: -1, run: () => faceBlock(e) }); // 페이스 밀은 번호와 상관없이 맨 먼저 (윗면 기준)
    else if (e.type === 'pk') jobs.push({ no: e.no, run: () => pocketBlock(e) });
    else
      jobs.push({
        no: e.no,
        run: () =>
          holeTool(
            e,
            X.name,
            cyc[e.type]!(),
            X.name + ' ' + X.cyc + (e.type === 'tap' ? ` (F=S×피치 ${e.pitch})` : ''),
          ),
      });
  });
  // 엔드밀 블록 공통: 공구 교환, 첫 위치 G43, 모달 상태 초기화
  let first = true,
    H5 = '',
    F = '',
    S = 0;
  function startMill(t: ToolValues) {
    for (const k in st) delete st[k as keyof typeof st];
    H5 = 'H' + pad(t.no);
    F = num(t.F);
    S = t.S;
    first = true;
    L.push(`T${pad(t.no)} M06`, `S${S} M3`);
  }
  const position = (x: number, y: number) => {
    if (first) {
      L.push(`G90 G54 G0  X${num(x)} Y${num(y)}`);
      Object.assign(st, { X: num(x), Y: num(y), g: 'G0' });
      L.push(`G43 Z${num(set.safe)} ${H5} M8`);
      st.Z = num(set.safe);
      first = false;
    } else mv('G0', x, y);
  };
  const emit = (pts: Point[]) => {
    for (const s of fitLoop(pts)) {
      if (s.t === 'L') mv('G1', s.p[0], s.p[1]);
      else mv(s.dir < 0 ? 'G2' : 'G3', s.p[0], s.p[1], null, 'R' + num(s.r));
    }
  };
  const ORD = orderList(set),
    oi = (j: Job) => {
      const i = ORD.indexOf(+j.no);
      return i < 0 ? 1000 + (j.pri || 0) * 500 + j.no : i;
    };
  jobs.sort((a, b) => (ORD.length ? oi(a) - oi(b) : (a.pri || 0) - (b.pri || 0) || a.no - b.no));
  for (const j of jobs) j.run();
  L.push('M02', '%');
  if (blocks.length) blocks[blocks.length - 1].end = L.length - 1;
  return { text: L.join('\n') + '\n', lines: L, blocks, tp: TP, warn: TP.warn };
  // 페이스 밀: 소재 윗면을 오른쪽 → 왼쪽 한 방향으로 (Z = t.z). 줄마다 소재 오른쪽 밖(공구 반지름 + XY회피거리)에서 내려가
  // 왼쪽 밖까지 절삭 → 접근높이(R점)로 올라가 다음 줄 오른쪽으로 급속 복귀
  function faceBlock(t: ToolValues) {
    const W = prj.stock.w,
      H = prj.stock.h,
      r = t.d / 2,
      step = (t.d * Math.min(100, Math.max(1, +t.ov! || 70))) / 100,
      m = Math.min(0.1 * t.d, r * 0.5),
      z = +t.z! || 0;
    const b = {
      tool: t.no,
      name: '페이스 밀',
      desc: `윗면 평면 가공 Z${num(z)} (오른쪽→왼쪽)`,
      start: L.length,
      end: 0,
    };
    startMill(t);
    const ytop = H - r + m,
      ybot = r - m,
      ys: number[] = [];
    // 공구가 소재 세로보다 양쪽 2 이상 크면(예: Ø80 / 70) 가운데 한 줄
    if (ytop <= ybot || t.d - H >= 4) ys.push(H / 2);
    else {
      const n = Math.ceil((ytop - ybot) / step - 1e-9) + 1;
      for (let i = 0; i < n; i++) ys.push(ytop - ((ytop - ybot) * i) / (n - 1));
    }
    const xs = -(r + set.lead),
      xe = W + r + set.lead;
    ys.forEach((y, i) => {
      if (i) {
        mv('G0', null, null, set.appr);
        mv('G0', xe, y);
      } else position(xe, y);
      mv('G1', null, null, z, i ? '' : 'F' + F);
      mv('G1', xs);
    });
    mv('G0', null, null, set.safe);
    L.push('G49 Z150.', 'M9', 'M05');
    b.end = L.length - 1;
    blocks.push(b);
  }
  // 정삭 엔드밀: 외곽(소재 밖 진입) → 섬·안쪽 고리 → 포켓, 깊이 한 번에
  function finBlock(t: ToolValues) {
    const FN = TP.fin;
    if (!FN) return;
    const b = { tool: t.no, name: '정삭 엔드밀', desc: '정삭 외곽·포켓 (한 바퀴)', start: L.length, end: 0 };
    startMill(t);
    let fOut = false;
    const down = (z: number) => {
      mv('G1', null, null, z, fOut ? '' : 'F' + F);
      fOut = true;
    };
    if (FN.outer && FN.outer.loops.length) {
      const z = -prj.outer!.depth,
        W = prj.stock.w,
        H = prj.stock.h,
        rf = t.d / 2;
      const outside = (p: Point) =>
        p[0] <= -rf + 1e-3 || p[1] <= -rf + 1e-3 || p[0] >= W + rf - 1e-3 || p[1] >= H + rf - 1e-3;
      for (const l of FN.outer.loops) {
        if (l.main) {
          const ys = prj.outer!.entryY,
            sx = l.pts[0][0] - set.lead;
          position(sx, ys);
          down(z);
          mv('G1', l.pts[0][0], l.pts[0][1]);
          emit(l.pts);
          mv('G1', l.pts[0][0] - set.lead, ys);
          mv('G0', null, null, set.safe);
          continue;
        }
        let k = l.pts.findIndex(outside);
        if (k < 0) {
          let m = 1e9;
          l.pts.forEach((p, i) => {
            for (const h of holes) {
              const dd = dist(p, [h.x, h.y]);
              if (dd < m) {
                m = dd;
                k = i;
              }
            }
          });
          if (k < 0) k = 0;
        }
        const pts = rotateAt(l.pts, k);
        position(pts[0][0], pts[0][1]);
        down(z);
        emit(pts);
        mv('G0', null, null, set.safe);
      }
    }
    FN.pockets.forEach((pk) => {
      if (!pk.loops.length) return;
      let cur = pk.entry;
      position(cur[0], cur[1]);
      down(-pk.depth);
      for (const l of pk.loops) {
        let k = 0;
        l.pts.forEach((p, i) => {
          if (dist(p, cur) < dist(l.pts[k], cur)) k = i;
        });
        const pts = rotateAt(l.pts, k);
        if (dist(cur, pts[0]) < 1e-6) {
        } else if (segInside(cur, pts[0], pk.allowed)) mv('G1', pts[0][0], pts[0][1]);
        else {
          mv('G0', null, null, set.safe);
          mv('G0', pts[0][0], pts[0][1]);
          mv('G1', null, null, -pk.depth);
        }
        emit(pts);
        cur = pts[pts.length - 1];
      }
      mv('G0', null, null, set.safe);
    });
    L.push('G49 Z150.', 'M9', 'M05');
    b.end = L.length - 1;
    blocks.push(b);
  }
  // 황삭 엔드밀 (기본 T05)
  function roughBlock() {
    const PT = pkTool(set);
    const b5 = {
      tool: set.t5.no,
      name: '엔드밀',
      desc: PT ? '황삭(동심원) 외곽' : '황삭(동심원) 외곽·포켓',
      start: L.length,
      end: 0,
    };
    if (PT && !TP.outer) return;
    startMill(set.t5);
    const ops: Pass[] = [];
    if (TP.outer) for (const z of levels(prj.outer!.depth, set.stepDown)) ops.push({ z, k: 'o', i: 0 });
    if (!PT)
      TP.pockets.forEach((pk, i) => {
        for (const z of levels(pk.depth, set.stepDown)) ops.push({ z, k: 'p', i });
      });
    runOps(ops);
    L.push('G49 Z150.', 'M9', 'M05');
    b5.end = L.length - 1;
    blocks.push(b5);
  }
  // 포켓 엔드밀: 포켓만 (드릴점 진입, 열린 홈은 깎인 외곽 쪽에서 옆으로 진입)
  function pocketBlock(t: ToolValues) {
    if (!TP.pockets.length) return;
    const b = { tool: t.no, name: '포켓 엔드밀', desc: '황삭(동심원) 포켓', start: L.length, end: 0 };
    startMill(t);
    const ops: Pass[] = [];
    TP.pockets.forEach((pk, i) => {
      for (const z of levels(pk.depth, set.stepDown)) ops.push({ z, k: 'p', i });
    });
    runOps(ops);
    L.push('G49 Z150.', 'M9', 'M05');
    b.end = L.length - 1;
    blocks.push(b);
  }
  function runOps(ops: Pass[]) {
    ops.sort((a, b) => b.z - a.z || (a.k === 'o' ? -1 : 1));
    for (const op of ops) {
      if (op.k === 'o') {
        const lp = TP.outer!.loops,
          ys = prj.outer!.entryY,
          sx = lp[0].pts[0][0] - set.lead;
        position(sx, ys);
        mv('G1', null, null, op.z, 'F' + F);
        for (const l of lp) {
          mv('G1', l.pts[0][0], l.pts[0][1]);
          emit(l.pts);
        }
        mv('G1', lp[lp.length - 1].pts[0][0] - set.lead, ys);
        mv('G0', null, null, set.safe);
        // 떨어진 섬 둘레: 가까운 고리부터, 보스를 안 긁으면 G1로 잇고 아니면 올라갔다가 (소재 밖 > 드릴 구멍 > 가까운 점)에서 진입
        {
          const ex = TP.outer!.extras.slice(),
            DL = TP.outer!.bossDil,
            hs = prj.holes || [],
            r = set.t5.d / 2,
            W = prj.stock.w,
            H = prj.stock.h;
          let cur: Point | null = null,
            down = false;
          const clear = (a: Point, b: Point) => {
            const n = Math.max(2, Math.ceil(dist(a, b) / 0.2));
            for (let i = 0; i <= n; i++) {
              const t = i / n,
                x = a[0] + (b[0] - a[0]) * t,
                y = a[1] + (b[1] - a[1]) * t;
              let c = 0;
              for (const pl of DL) if (pointInPoly(x, y, pl)) c++;
              if (c % 2) return false;
            }
            return true;
          };
          const outside = (p: Point) =>
            p[0] <= -r + 1e-3 || p[1] <= -r + 1e-3 || p[0] >= W + r - 1e-3 || p[1] >= H + r - 1e-3; // 공구가 소재에 안 닿는 점 (경계 포함)
          while (ex.length) {
            let bi = 0,
              bk = 0,
              bd = 1e9;
            ex.forEach((l, i) =>
              l.pts.forEach((p, k) => {
                const dd = cur ? dist(p, cur) : outside(p) ? 0 : 1e6;
                if (dd < bd) {
                  bd = dd;
                  bi = i;
                  bk = k;
                }
              }),
            );
            const l = ex.splice(bi, 1)[0];
            let k = bk;
            if (!(cur && down && clear(cur, l.pts[k]))) {
              let kk = l.pts.findIndex(outside),
                how = '밖';
              if (kk < 0 && hs.length) {
                let m = 1e9;
                l.pts.forEach((p, i) => {
                  for (const h of hs) {
                    const dd = dist(p, [h.x, h.y]);
                    if (dd < m) {
                      m = dd;
                      kk = i;
                    }
                  }
                });
                how = m <= hs[0].d / 2 ? '드릴' : '위';
              }
              if (kk < 0) {
                kk = k;
                how = '위';
              }
              if (how === '위')
                if (
                  !TP.warn.includes(
                    '섬 둘레 경로: 소재 위에서 수직 진입하는 곳이 있습니다 (드릴 구멍·소재 밖이 아닌 곳)',
                  )
                )
                  TP.warn.push('섬 둘레 경로: 소재 위에서 수직 진입하는 곳이 있습니다 (드릴 구멍·소재 밖이 아닌 곳)');
              k = kk;
              if (down) mv('G0', null, null, set.safe);
              mv('G0', l.pts[k][0], l.pts[k][1]);
              mv('G1', null, null, op.z);
              down = true;
            } else mv('G1', l.pts[k][0], l.pts[k][1]);
            const pts = rotateAt(l.pts, k);
            emit(pts);
            cur = pts[pts.length - 1];
          }
          if (down) mv('G0', null, null, set.safe);
        }
        for (const g of TP.outer!.regions) {
          let cur = g.entry;
          mv('G0', cur[0], cur[1]);
          mv('G1', null, null, op.z);
          for (const l of g.loops) {
            let k = 0;
            l.pts.forEach((p, i) => {
              if (dist(p, cur) < dist(l.pts[k], cur)) k = i;
            });
            const pts = rotateAt(l.pts, k);
            if (dist(cur, pts[0]) < 1e-6) {
            } // 진입점 = 경로 시작점: 다시 올라갔다 내려가지 않음
            else if (segInside(cur, pts[0], g.allowed)) mv('G1', pts[0][0], pts[0][1]);
            else {
              mv('G0', null, null, set.safe);
              mv('G0', pts[0][0], pts[0][1]);
              mv('G1', null, null, op.z);
            }
            emit(pts);
            cur = pts[pts.length - 1];
          }
          mv('G0', null, null, set.safe);
        }
      } else {
        const pk = TP.pockets[op.i];
        let cur = pk.entry;
        const needF = first; // 블록 첫 절삭이면 F (position()이 first를 끔)
        position(cur[0], cur[1]);
        mv('G1', null, null, op.z, needF ? 'F' + F : '');
        for (const l of pk.loops) {
          let k = 0;
          l.pts.forEach((p, i) => {
            if (dist(p, cur) < dist(l.pts[k], cur)) k = i;
          });
          const pts = rotateAt(l.pts, k);
          if (dist(cur, pts[0]) < 1e-6) {
          } else if (pk.seg(cur, pts[0])) mv('G1', pts[0][0], pts[0][1]);
          else {
            mv('G0', null, null, set.safe);
            mv('G0', pts[0][0], pts[0][1]);
            mv('G1', null, null, op.z);
          }
          emit(pts);
          cur = pts[pts.length - 1];
        }
        mv('G0', null, null, set.safe);
      }
    }
  }
}
