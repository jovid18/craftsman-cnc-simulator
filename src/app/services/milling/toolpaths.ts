import type { MillingProject, MillingSettings, Point } from '@/app/models/milling-project';
import {
  CL,
  clipDiff,
  CS,
  dedupe,
  dist,
  fromPath,
  type IntPath,
  netArea,
  offsetPaths,
  outerLoops,
  pointInPoly,
  polyArea,
  samplePrims,
  startAtY,
  toPath,
} from './geometry';
import { finTool, pkTool } from './settings';

export interface Loop {
  d: number;
  pts: Point[];
}
interface Region {
  bound: Point[];
  loops: Loop[];
  entry: Point;
  allowed: Point[][];
}
export interface OuterPath {
  offs: number[];
  loops: Loop[];
  regions: Region[];
  extras: Loop[];
  bossDil: Point[][];
}
export interface PocketPath {
  depth: number;
  offs: number[];
  loops: Loop[];
  allowed: Point[][];
  seg: (a: Point, b: Point) => boolean;
  entry: Point;
  open?: boolean;
}
export interface FinishPath {
  outer: { loops: { main?: boolean; pts: Point[] }[] } | null;
  pockets: { depth: number; loops: { pts: Point[] }[]; allowed: Point[][]; entry: Point }[];
}
export interface Toolpaths {
  outer: OuterPath | null;
  pockets: PocketPath[];
  warn: string[];
  fin: FinishPath | null;
}

export function toolpaths(prj: MillingProject, set: MillingSettings): Toolpaths {
  const r = set.t5.d / 2,
    step = (set.t5.d * set.pitch) / 100,
    fp = set.finPitch,
    W = prj.stock.w,
    H = prj.stock.h,
    warn: string[] = [];
  const FT = finTool(set),
    al = FT ? Math.max(0, +set.finAllow || 0) : 0; // 정삭 엔드밀이 있으면 황삭은 옆면 여유 al을 남김
  const res: Toolpaths = { outer: null, pockets: [], warn, fin: null };
  if (prj.outer) {
    // 보스(남는 섬)는 여러 개일 수 있음: outer.prims + outer.extra[] — 모두 반시계 방향 경로로 맞춰 합집합 오프셋
    const ops = outerLoops(prj.outer).map((pr) => {
        const p = samplePrims(pr);
        if (polyArea(p) < 0) p.reverse();
        return toPath(p);
      }),
      sp = toPath([
        [0, 0],
        [W, 0],
        [W, H],
        [0, H],
      ]);
    const offs = [r + al, r + al + fp];
    let d = r + al + fp;
    const rough = ops.map((p) => CL.Clipper.CleanPolygon(p, 0.002 * CS)); // 끝났는지만 볼 때는 점을 줄인 윤곽으로
    for (;;) {
      d += step;
      offs.push(d);
      if (netArea(clipDiff([sp], offsetPaths(rough, d + r))) < 0.01 || d > 60) break;
    }
    offs.sort((a, b) => b - a);
    const holes: Loop[] = []; // 좁은 통로가 오프셋으로 막혀 생긴 안쪽 고리 (바깥과 이어진 홈의 안쪽) → 포켓처럼 따로 가공
    let extras: Loop[] = []; // 다른 섬 둘레 고리 (큰 보스와 떨어진 섬)
    // 주 고리 = 소재 왼쪽(진입 쪽)에 가장 가까운 바깥 고리 (폭 = 2×오프셋 통로에서 고리가 맞닿아 넓은 고리가 안쪽을 돌 때 대비), 같으면 넓은 것
    const minX = (p: IntPath) => p.reduce((m, q) => Math.min(m, q.X), Infinity);
    const loops = offs.map((d) => {
      const sol = offsetPaths(ops, d);
      let best: IntPath | null = null;
      for (const p of sol) {
        if (CL.Clipper.Area(p) <= 0) continue;
        if (!best) {
          best = p;
          continue;
        }
        const a = minX(p),
          b = minX(best);
        if (a < b - 0.01 * CS || (Math.abs(a - b) <= 0.01 * CS && CL.Clipper.Area(p) > CL.Clipper.Area(best))) best = p;
      }
      sol.forEach((p) => {
        if (p === best || Math.abs(CL.Clipper.Area(p)) <= 0.05 * CS * CS) return;
        let q = dedupe(fromPath(p));
        if (CL.Clipper.Area(p) > 0) {
          if (polyArea(q) > 0) q.reverse();
          extras.push({ d, pts: q });
        } // 섬 둘레: 시계(하향)
        else {
          if (polyArea(q) < 0) q.reverse();
          holes.push({ d, pts: q });
        }
      }); // 안쪽: 반시계(하향)
      let pts = dedupe(fromPath(best!));
      if (polyArea(pts) > 0) pts.reverse(); // 시계방향(하향)
      return { d, pts: startAtY(pts, prj.outer!.entryY) };
    });
    // 공구가 지나가는 띠(반지름 r)로 이미 깎이는 곳은 빼고, 실제로 남는 살이 있는 고리만 남김
    const bandOf = (ls: Loop[]): IntPath[] => {
      const b = new CL.ClipperOffset(2, 0.003 * CS);
      b.AddPaths(
        ls.map((l) => CL.Clipper.CleanPolygon(toPath(l.pts), 0.003 * CS)),
        CL.JoinType.jtRound,
        CL.EndType.etClosedLine,
      );
      const o = new CL.Paths();
      b.Execute(o, (r - 0.02) * CS);
      return o;
    }; // 덮인 넓이만 보므로 촘촘한 점은 줄인다
    const inter = (a: IntPath[], b: IntPath[]): IntPath[] => {
      const c = new CL.Clipper();
      c.AddPaths(a, CL.PolyType.ptSubject, true);
      c.AddPaths(b, CL.PolyType.ptClip, true);
      const o = new CL.Paths();
      c.Execute(CL.ClipType.ctIntersection, o, CL.PolyFillType.pftNonZero, CL.PolyFillType.pftNonZero);
      return o;
    };
    const uni = (a: IntPath[], b: IntPath[]): IntPath[] => {
      const c = new CL.Clipper();
      c.AddPaths(a, CL.PolyType.ptSubject, true);
      c.AddPaths(b, CL.PolyType.ptClip, true);
      const o = new CL.Paths();
      c.Execute(CL.ClipType.ctUnion, o, CL.PolyFillType.pftNonZero, CL.PolyFillType.pftNonZero);
      return o;
    };
    let cov = bandOf(loops);
    extras = extras.filter((e) => {
      const bd = bandOf([e]);
      if (netArea(clipDiff(inter(bd, [sp]), cov)) > 0.05) {
        cov = uni(cov, bd);
        return true;
      }
      return false;
    });
    // 안쪽 고리를 영역별로 묶기: 가장 얕은 오프셋 고리가 영역 경계, 그 안의 고리들을 안쪽→바깥 순서로
    let regions: Region[] = [];
    holes.sort((a, b) => a.d - b.d);
    for (const h of holes) {
      const rg = regions.find((g) => pointInPoly(h.pts[0][0], h.pts[0][1], g.bound));
      if (rg) rg.loops.push(h);
      else regions.push({ bound: h.pts, loops: [h], entry: h.pts[0], allowed: [h.pts] });
    }
    // 바깥 고리들이 이미 깎는 영역(공구 지나간 띠)과 소재 밖은 빼고, 실제로 남는 살이 있는 영역만 가공
    if (regions.length) regions = regions.filter((g) => netArea(clipDiff(inter([toPath(g.bound)], [sp]), cov)) > 0.05);
    regions.forEach((g, gi) => {
      g.loops.sort((a, b) => b.d - a.d);
      let e: { x: number; y: number } | undefined = (prj.holes || []).find((hh) => pointInPoly(hh.x, hh.y, g.bound));
      if (!e) {
        warn.push(`외곽 안쪽 영역 ${gi + 1}: 드릴 점이 없어 첫 경로 위에서 수직 진입합니다`);
        e = { x: g.loops[0].pts[0][0], y: g.loops[0].pts[0][1] };
      }
      g.entry = [e.x, e.y];
      g.allowed = [g.bound];
    });
    // 섬 고리 사이 이동이 보스를 긁지 않는지 볼 때 쓰는 '보스+공구반지름' 경계 (홀짝 규칙)
    const bossDil = offsetPaths(ops, r - 0.01).map(fromPath);
    res.outer = { offs, loops, regions, extras, bossDil };
  }
  // 포켓: 포켓 엔드밀(pk)이 있으면 그 공구 지름으로 (외곽을 다 깎은 뒤 가공)
  const PT = pkTool(set),
    rp = PT ? PT.d / 2 : r,
    stepP = PT ? (PT.d * set.pitch) / 100 : step;
  const bossOps = prj.outer
    ? outerLoops(prj.outer).map((pr) => {
        const p = samplePrims(pr);
        if (polyArea(p) < 0) p.reverse();
        return toPath(p);
      })
    : [];
  (prj.pockets || []).forEach((pk, pi) => {
    const pp = toPath(samplePrims(pk.prims)),
      offs = [rp + al, rp + al + fp];
    let d = rp + al + fp;
    const memo = new Map<number, IntPath[]>(),
      off = (q: number) => {
        if (!memo.has(q)) memo.set(q, offsetPaths([pp], -q));
        return memo.get(q)!;
      };
    for (;;) {
      d += stepP;
      if (!off(d).length || d > 100) break;
      offs.push(d);
    }
    offs.sort((a, b) => b - a);
    const loops: Loop[] = [];
    for (const d of offs)
      for (const p of off(d)) {
        if (CL.Clipper.Area(p) <= 0 || Math.abs(CL.Clipper.Area(p)) < 1e-4 * CS * CS) continue;
        let pts = dedupe(fromPath(p));
        if (polyArea(pts) < 0) pts.reverse();
        loops.push({ d, pts });
      } // 반시계(하향)
    if (!loops.length)
      for (const p of offsetPaths([pp], -(rp - 0.02))) {
        if (CL.Clipper.Area(p) <= 0) continue;
        let pts = dedupe(fromPath(p));
        if (pts.length < 2) continue;
        if (polyArea(pts) < 0) pts.reverse();
        loops.push({ d: rp - 0.02, pts });
      } // 폭이 공구 지름과 같은 홈: 가운데를 한 번 지나간다
    if (!loops.length)
      throw Error(`포켓 ${pi + 1}: 지름 ${2 * rp}mm 엔드밀이 들어갈 자리가 없습니다. 더 가는 포켓 엔드밀을 고르세요.`);
    const allowed = offsetPaths([pp], -(rp - (loops[0].d < rp ? 0.03 : 0.01))).map(fromPath);
    const pkPts = samplePrims(pk.prims);
    const rec: PocketPath = {
      depth: pk.depth,
      offs,
      loops,
      allowed,
      seg: (a, b) => segInside(a, b, allowed),
      entry: loops[0].pts[0],
    };
    let entry: { x: number; y: number } | undefined = (prj.holes || []).find((h) => pointInPoly(h.x, h.y, pkPts));
    // 열린 홈(보스 밖으로 이어진 포켓) + 외곽을 먼저 다 깎음(포켓 엔드밀) + 외곽이 더 깊음 → 소재 밖(깎인 외곽 쪽)에서 진입해 옆으로 들어감
    if (!entry && PT && prj.outer && prj.outer.depth >= pk.depth - 1e-9 && loops.length) {
      const F = offsetPaths(clipDiff(bossOps, [pp]), rp - 0.01).map(fromPath); // 이 깊이에서 공구 중심이 들어가면 안 되는 곳 (남는 보스 + 반지름)
      const free = (p: Point) => {
        let c = 0;
        for (const pl of F) if (pointInPoly(p[0], p[1], pl)) c++;
        return c % 2 === 0;
      };
      const segFree = (a: Point, b: Point) => {
        const n = Math.max(2, Math.ceil(dist(a, b) / 0.2));
        for (let i = 0; i <= n; i++) {
          const t = i / n;
          if (!free([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t])) return false;
        }
        return true;
      };
      const cands: Point[] = [];
      offsetPaths(bossOps, rp + 0.5).forEach((p) => {
        const q = fromPath(p);
        q.forEach((a, i) => {
          const b = q[(i + 1) % q.length],
            n = Math.max(1, Math.ceil(dist(a, b) / 0.5));
          for (let k = 0; k < n; k++) cands.push([a[0] + ((b[0] - a[0]) * k) / n, a[1] + ((b[1] - a[1]) * k) / n]);
        });
      });
      const tgt = loops.flatMap((l) => l.pts);
      let best: { c: Point; d: number } | null = null;
      for (const c of cands) {
        let qb: Point = tgt[0],
          qd = 1e9;
        for (const q of tgt) {
          const dd = dist(c, q);
          if (dd < qd) {
            qd = dd;
            qb = q;
          }
        }
        if ((!best || qd < best.d) && qd < 4 * rp + 20 && segFree(c, qb)) best = { c, d: qd };
      }
      if (best) {
        entry = { x: Math.round(best.c[0] * 1000) / 1000, y: Math.round(best.c[1] * 1000) / 1000 };
        rec.open = true;
        rec.seg = segFree;
      }
    }
    if (!entry) {
      warn.push(`포켓 ${pi + 1}: 안에 드릴점이 없어 첫 경로 위에서 수직 진입합니다`);
      entry = { x: loops[0].pts[0][0], y: loops[0].pts[0][1] };
    }
    rec.entry = [entry.x, entry.y];
    res.pockets.push(rec);
  });
  // 정삭 엔드밀: 형상에서 공구 반지름만큼 떨어진 고리 한 바퀴씩 (깊이 한 번에), 외곽 시계·포켓 반시계(하향)
  if (FT) {
    const rf = FT.d / 2,
      fin: FinishPath = { outer: null, pockets: [] };
    if (prj.outer) {
      const ops = outerLoops(prj.outer).map((pr) => {
        const p = samplePrims(pr);
        if (polyArea(p) < 0) p.reverse();
        return toPath(p);
      });
      const sol = offsetPaths(ops, rf).filter((p) => Math.abs(CL.Clipper.Area(p)) > 0.05 * CS * CS);
      const minX = (p: IntPath) => p.reduce((m, q) => Math.min(m, q.X), Infinity);
      let main: IntPath | null = null;
      for (const p of sol) if (CL.Clipper.Area(p) > 0 && (!main || minX(p) < minX(main))) main = p;
      const loops: { main?: boolean; pts: Point[] }[] = [];
      if (main) {
        let pts = dedupe(fromPath(main));
        if (polyArea(pts) > 0) pts.reverse();
        loops.push({ main: true, pts: startAtY(pts, prj.outer.entryY) });
      }
      sol.forEach((p) => {
        if (p === main) return;
        let q = dedupe(fromPath(p));
        if (CL.Clipper.Area(p) > 0) {
          if (polyArea(q) > 0) q.reverse();
        } else if (polyArea(q) < 0) q.reverse();
        loops.push({ pts: q });
      });
      fin.outer = { loops };
    }
    (prj.pockets || []).forEach((pk, pi) => {
      const pp = toPath(samplePrims(pk.prims)),
        loops: { pts: Point[] }[] = [];
      for (const p of offsetPaths([pp], -rf)) {
        if (CL.Clipper.Area(p) <= 0 || Math.abs(CL.Clipper.Area(p)) < 1e-4 * CS * CS) continue;
        let pts = dedupe(fromPath(p));
        if (polyArea(pts) < 0) pts.reverse();
        loops.push({ pts });
      }
      if (!loops.length) warn.push(`정삭: 포켓 ${pi + 1}에 Ø${FT.d} 정삭 공구가 들어가지 않습니다`);
      fin.pockets.push({
        depth: pk.depth,
        loops,
        allowed: offsetPaths([pp], -(rf - 0.01)).map(fromPath),
        entry: res.pockets[pi].entry,
      });
    });
    res.fin = fin;
  }
  return res;
}
export const inAllowed = (p: Point, polys: Point[][]) => polys.some((pl) => pointInPoly(p[0], p[1], pl));
export function segInside(a: Point, b: Point, polys: Point[][]) {
  const n = Math.max(2, Math.ceil(dist(a, b) / 0.2));
  for (let i = 0; i <= n; i++) {
    const t = i / n;
    if (!inAllowed([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t], polys)) return false;
  }
  return true;
}
