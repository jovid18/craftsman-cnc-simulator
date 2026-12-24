// @ts-nocheck 기존 HTML의 판독 계산을 그대로 옮긴 파일이다. 결과는 tests/run.py 채점으로 확인한다
import * as DR from '../drawing/drawing-reader';
import { autoEntryY, D2R, dist, PI, polyArea, samplePrims } from './geometry';
// 폴리라인(mm) → 직선/원호 (CAD가 잘게 나눈 원호를 다시 원호로)
const PT = 72 / 25.4;
function fitCircle(pts) {
  const n = pts.length;
  let mx = 0,
    my = 0;
  for (const p of pts) {
    mx += p[0];
    my += p[1];
  }
  mx /= n;
  my /= n;
  let suu = 0,
    suv = 0,
    svv = 0,
    suuu = 0,
    svvv = 0,
    suvv = 0,
    svuu = 0;
  for (const p of pts) {
    const u = p[0] - mx,
      v = p[1] - my;
    suu += u * u;
    suv += u * v;
    svv += v * v;
    suuu += u * u * u;
    svvv += v * v * v;
    suvv += u * v * v;
    svuu += v * u * u;
  }
  const det = suu * svv - suv * suv;
  if (Math.abs(det) < 1e-12) return null;
  const b1 = (suuu + suvv) / 2,
    b2 = (svvv + svuu) / 2,
    uc = (b1 * svv - b2 * suv) / det,
    vc = (suu * b2 - suv * b1) / det;
  const c = [uc + mx, vc + my],
    r = Math.sqrt(uc * uc + vc * vc + (suu + svv) / n);
  let res = 0;
  for (const p of pts) res = Math.max(res, Math.abs(dist(c, p) - r));
  return { c, r, res };
}
// 축이 가로·세로인 타원호
function fitEllipse(p) {
  const n = p.length,
    mx = p.reduce((s, q) => s + q[0], 0) / n,
    my = p.reduce((s, q) => s + q[1], 0) / n,
    M = Array.from({ length: 4 }, () => new Float64Array(5));
  for (const q of p) {
    const u = (q[0] - mx) / 10,
      v = (q[1] - my) / 10,
      f = [u * u, v * v, u, v, 1];
    for (let i = 0; i < 4; i++) for (let j = 0; j < 5; j++) M[i][j] += f[i] * f[j];
  }
  for (let i = 0; i < 4; i++) {
    let k = i;
    for (let j = i + 1; j < 4; j++) if (Math.abs(M[j][i]) > Math.abs(M[k][i])) k = j;
    [M[i], M[k]] = [M[k], M[i]];
    if (Math.abs(M[i][i]) < 1e-9) return null;
    for (let j = 0; j < 4; j++)
      if (j !== i) {
        const t = M[j][i] / M[i][i];
        for (let h = i; h < 5; h++) M[j][h] -= t * M[i][h];
      }
  }
  const [A, B, C, D] = M.map((r, i) => r[4] / r[i]);
  if (!(A * B > 0)) return null;
  const cu = -C / 2 / A,
    cv = -D / 2 / B,
    g = 1 + A * cu * cu + B * cv * cv;
  if (!(g / A > 0 && g / B > 0)) return null;
  const ra = Math.sqrt(g / A) * 10,
    rb = Math.sqrt(g / B) * 10,
    c = [mx + cu * 10, my + cv * 10];
  if (ra > 80 || rb > 80 || ra < 2 || rb < 2) return null;
  let sw = 0,
    pt = null;
  for (const q of p) {
    const u = (q[0] - c[0]) / ra,
      v = (q[1] - c[1]) / rb;
    if (Math.abs(Math.hypot(u, v) - 1) * Math.min(ra, rb) > 0.09) return null;
    const t = Math.atan2(v, u);
    if (pt != null) {
      let d = t - pt;
      if (d > PI) d -= 2 * PI;
      if (d < -PI) d += 2 * PI;
      sw += d;
    }
    pt = t;
  }
  return Math.abs(sw) < 40 * D2R ? null : { c, ra, rb, r: (ra + rb) / 2, sw, d: sw > 0 ? 1 : -1 };
}
function sweepOf(c, pts) {
  let tot = 0,
    sg = 0;
  for (let k = 0; k + 1 < pts.length; k++) {
    const ax = pts[k][0] - c[0],
      ay = pts[k][1] - c[1],
      bx = pts[k + 1][0] - c[0],
      by = pts[k + 1][1] - c[1],
      d = Math.atan2(ax * by - ay * bx, ax * bx + ay * by);
    if (Math.abs(d) > 0.3 * D2R) {
      const s = d > 0 ? 1 : -1;
      if (sg && s !== sg) return null;
      sg = s;
    }
    tot += d;
  }
  return tot;
}
const VTOL = 0.06;
function toElems(p0) {
  const p = p0.filter((q, k) => k === 0 || dist(q, p0[k - 1]) > 1e-4);
  const n = p.length,
    out = [];
  if (n > 3 && dist(p[0], p[n - 1]) < 1e-3) {
    const fc = fitCircle(p.slice(0, -1));
    if (fc && fc.res < VTOL) {
      const sw = sweepOf(fc.c, p);
      if (sw != null && Math.abs(Math.abs(sw) - 2 * PI) < 0.05)
        return [{ t: 'A', c: fc.c, a: p[0], b: p[n - 1], d: sw > 0 ? 1 : -1, r: fc.r, sw }];
    }
  }
  // 경로 하나 = CAD 요소 하나: 점이 여럿이면 통째로 원호인지 먼저 본다 (좌표가 0.04mm로 반올림된 PDF에서 잘게 쪼개지지 않게)
  if (n >= 5) {
    const fc = fitCircle(p);
    if (fc && fc.res < 0.09 && fc.r < 250) {
      let sw = 0;
      for (let k = 0; k + 1 < n; k++) {
        const u = [p[k][0] - fc.c[0], p[k][1] - fc.c[1]],
          v = [p[k + 1][0] - fc.c[0], p[k + 1][1] - fc.c[1]];
        sw += Math.atan2(u[0] * v[1] - u[1] * v[0], u[0] * v[0] + u[1] * v[1]);
      }
      if (Math.abs(sw) > 3 * D2R && fc.r * (1 - Math.cos(Math.min(PI, Math.abs(sw)) / 2)) > 0.02)
        return [{ t: 'A', c: fc.c, a: p[0], b: p[n - 1], d: sw > 0 ? 1 : -1, r: fc.r, sw }];
    }
  }
  if (n >= 12) {
    const el = fitEllipse(p);
    if (el) return [{ t: 'E', ...el, a: p[0], b: p[n - 1] }];
  }
  let i = 0;
  while (i < n - 1) {
    let best = null;
    for (let j = i + 3; j < n; j++) {
      const pts = p.slice(i, j + 1);
      let mx = 0;
      for (let k = 0; k + 1 < pts.length; k++) mx = Math.max(mx, dist(pts[k], pts[k + 1]));
      if (mx > 4) break;
      const fc = fitCircle(pts);
      if (!fc || fc.r > 150 || fc.res > VTOL) break;
      const sw = sweepOf(fc.c, pts);
      if (sw == null) break;
      best = { j, fc, sw };
    }
    if (best && Math.abs(best.sw) > 8 * D2R && best.fc.r * (1 - Math.cos(best.sw / 2)) > 0.08) {
      out.push({ t: 'A', c: best.fc.c, a: p[i], b: p[best.j], d: best.sw > 0 ? 1 : -1, r: best.fc.r, sw: best.sw });
      i = best.j;
      continue;
    }
    const a = p[i],
      b = p[i + 1],
      l = out[out.length - 1];
    if (l && l.t === 'L') {
      const cr = (l.b[0] - l.a[0]) * (b[1] - l.a[1]) - (l.b[1] - l.a[1]) * (b[0] - l.a[0]);
      if (Math.abs(cr) / Math.max(dist(l.a, b), 1e-9) < 0.02) {
        l.b = b;
        i++;
        continue;
      }
    }
    out.push({ t: 'L', a, b });
    i++;
  }
  return out;
}
const eRev = (e) =>
  e.t === 'L' ? { t: 'L', a: e.b, b: e.a, car: e.car } : { ...e, a: e.b, b: e.a, d: -e.d, sw: -e.sw };
function chainElems(elems, tol = 0.06) {
  const left = elems.slice(),
    loops = [];
  while (left.length) {
    const cur = [left.shift()];
    let ch = true;
    while (ch) {
      ch = false;
      for (let i = 0; i < left.length; i++) {
        const e = left[i],
          E = cur[cur.length - 1].b,
          S = cur[0].a;
        if (dist(E, e.a) < tol) cur.push(e);
        else if (dist(E, e.b) < tol) cur.push(eRev(e));
        else if (dist(S, e.b) < tol) cur.unshift(e);
        else if (dist(S, e.a) < tol) cur.unshift(eRev(e));
        else continue;
        left.splice(i, 1);
        ch = true;
        break;
      }
    }
    const g = dist(cur[cur.length - 1].b, cur[0].a);
    if (g >= tol && g < 1.2 && cur.length > 2) cur.push({ t: 'L', a: cur[cur.length - 1].b, b: cur[0].a });
    const m = [];
    for (const e of cur) {
      const l = m[m.length - 1];
      if (l && e.t === 'A' && l.t === 'A' && dist(e.c, l.c) < 0.05 && Math.abs(e.r - l.r) < 0.05 && e.d === l.d)
        m[m.length - 1] = { ...l, b: e.b, r: (l.r + e.r) / 2, sw: l.sw + e.sw };
      else m.push(e);
    }
    loops.push(m);
  }
  return loops;
}
function sampleEl(e, step) {
  if (e.t === 'L') {
    const n = Math.max(1, Math.ceil(dist(e.a, e.b) / step)),
      o = [];
    for (let i = 0; i <= n; i++) o.push([e.a[0] + ((e.b[0] - e.a[0]) * i) / n, e.a[1] + ((e.b[1] - e.a[1]) * i) / n]);
    return o;
  }
  if (e.t === 'E') {
    const t0 = Math.atan2((e.a[1] - e.c[1]) / e.rb, (e.a[0] - e.c[0]) / e.ra),
      n = Math.max(8, Math.ceil((Math.abs(e.sw) * Math.max(e.ra, e.rb)) / step)),
      o = [];
    for (let i = 0; i <= n; i++) {
      const t = t0 + (e.sw * i) / n;
      o.push([e.c[0] + e.ra * Math.cos(t), e.c[1] + e.rb * Math.sin(t)]);
    }
    return o;
  }
  const a0 = Math.atan2(e.a[1] - e.c[1], e.a[0] - e.c[0]);
  let sw = e.sw;
  if (sw == null) {
    const a1 = Math.atan2(e.b[1] - e.c[1], e.b[0] - e.c[0]);
    sw = a1 - a0;
    if (e.d > 0 && sw <= 0) sw += 2 * PI;
    if (e.d < 0 && sw >= 0) sw -= 2 * PI;
  }
  const r = dist(e.c, e.a),
    n = Math.max(2, Math.ceil((Math.abs(sw) * r) / step)),
    o = [];
  for (let i = 0; i <= n; i++)
    o.push([e.c[0] + r * Math.cos(a0 + (sw * i) / n), e.c[1] + r * Math.sin(a0 + (sw * i) / n)]);
  return o;
}
function distToEl(p, e) {
  if (e.t === 'L') {
    const dx = e.b[0] - e.a[0],
      dy = e.b[1] - e.a[1],
      L2 = dx * dx + dy * dy;
    let t = L2 ? ((p[0] - e.a[0]) * dx + (p[1] - e.a[1]) * dy) / L2 : 0;
    t = Math.max(0, Math.min(1, t));
    return Math.hypot(p[0] - e.a[0] - t * dx, p[1] - e.a[1] - t * dy);
  }
  if (e.t === 'E') {
    let m = 1e9;
    const t0 = Math.atan2((e.a[1] - e.c[1]) / e.rb, (e.a[0] - e.c[0]) / e.ra);
    for (let k = 0; k <= 60; k++) {
      const t = t0 + (e.sw * k) / 60;
      m = Math.min(m, Math.hypot(e.c[0] + e.ra * Math.cos(t) - p[0], e.c[1] + e.rb * Math.sin(t) - p[1]));
    }
    return m;
  }
  // 원호: 각도가 원호 안이면 |중심거리-반지름|, 아니면 가까운 끝점까지
  const a0 = Math.atan2(e.a[1] - e.c[1], e.a[0] - e.c[0]),
    r = dist(e.c, e.a);
  let sw = e.sw;
  if (sw == null) {
    const a1 = Math.atan2(e.b[1] - e.c[1], e.b[0] - e.c[0]);
    sw = a1 - a0;
    if (e.d > 0 && sw <= 0) sw += 2 * PI;
    if (e.d < 0 && sw >= 0) sw -= 2 * PI;
  }
  let d = Math.atan2(p[1] - e.c[1], p[0] - e.c[0]) - a0;
  d = sw > 0 ? ((d % (2 * PI)) + 2 * PI) % (2 * PI) : -(((-d % (2 * PI)) + 2 * PI) % (2 * PI));
  if (Math.abs(sw) >= 2 * PI - 1e-9 || (sw > 0 ? d <= sw : d >= sw)) return Math.abs(dist(p, e.c) - r);
  return Math.min(dist(p, e.a), dist(p, e.b));
}

export function pdfToProject(D, no, srcName) {
  const { items, texts, W: PW, H: PH } = D,
    warn = [],
    notes = [],
    R9 = (v) => Math.round(v * 1e9) / 1e9;
  const bb = (p) => {
    const a = [1e9, 1e9, -1e9, -1e9];
    for (const q of p) {
      a[0] = Math.min(a[0], q[0]);
      a[1] = Math.min(a[1], q[1]);
      a[2] = Math.max(a[2], q[0]);
      a[3] = Math.max(a[3], q[1]);
    }
    return a;
  };
  const plen = (p) => {
    let s = 0;
    for (let i = 0; i + 1 < p.length; i++) s += dist(p[i], p[i + 1]);
    return s;
  };
  // 1) 외형선(가장 많이 쓰인 굵은 선) — 위쪽 표제란 제외
  const tot = {};
  for (const it of items) {
    const b = bb(it.p);
    if (b[1] < 0.17 * PH || b[2] - b[0] > 0.9 * PW || b[3] - b[1] > 0.9 * PH) continue;
    tot[it.w] = (tot[it.w] || 0) + plen(it.p);
  }
  let cand = Object.keys(tot).filter((x) => +x >= 1.0);
  if (!cand.length) cand = Object.keys(tot);
  if (!cand.length) throw new Error('도면에서 선을 찾지 못했습니다 (스캔한 그림 PDF는 자동으로 읽을 수 없습니다)');
  const LW = +cand.sort((a, b) => tot[b] - tot[a])[0];
  const thick = items.filter((it) => Math.abs(it.w - LW) < 1e-3 && bb(it.p)[1] > 0.17 * PH).map((it) => it.p);
  // 2) 붙어 있는 선끼리 묶어서 가장 큰 묶음 = 평면도(소재 사각형), 그 아래 = 단면도
  const bbs = thick.map(bb),
    par = thick.map((_, i) => i),
    f = (i) => {
      while (par[i] !== i) {
        par[i] = par[par[i]];
        i = par[i];
      }
      return i;
    };
  for (let i = 0; i < thick.length; i++)
    for (let j = i + 1; j < thick.length; j++) {
      const a = bbs[i],
        b = bbs[j];
      if (a[0] - 1 <= b[2] && b[0] - 1 <= a[2] && a[1] - 1 <= b[3] && b[1] - 1 <= a[3]) par[f(i)] = f(j);
    }
  const grp = {};
  thick.forEach((_, i) => (grp[f(i)] = grp[f(i)] || []).push(i));
  const gb = (g) => bb(g.flatMap((i) => thick[i])),
    gs = Object.values(grp).sort((a, b) => {
      const A = gb(a),
        B = gb(b);
      return (B[2] - B[0]) * (B[3] - B[1]) - (A[2] - A[0]) * (A[3] - A[1]);
    });
  if (!gs.length) throw new Error('평면도를 찾지 못했습니다');
  const pb = gb(gs[0]);
  const X0 = pb[0],
    Y1 = pb[3];
  const planIdx = thick
    .map((_, i) => i)
    .filter((i) => {
      const b = bbs[i];
      return b[0] >= pb[0] - 1 && b[1] >= pb[1] - 1 && b[2] <= pb[2] + 1 && b[3] <= pb[3] + 1;
    });
  const secIdx = thick.map((_, i) => i).filter((i) => bbs[i][1] > pb[3]);
  const mm = (q) => [(q[0] - X0) / PT, (Y1 - q[1]) / PT];
  const Wd = (pb[2] - pb[0]) / PT,
    Hd = (pb[3] - pb[1]) / PT;
  // 3) 소재 크기: 괄호 치수 (69)·(70) (그림과 1.5mm 넘게 다르면 그림을 반올림)
  // 3) 적힌 치수 읽기 (선으로 그려진 숫자 포함) → 그려진 좌표를 치수로 푼 좌표로
  const ask = [],
    allIt = [...items, ...(D.fills || [])],
    rt = DR.readTexts(allIt, PW, PH);
  rt.texts.push(...DR.realTexts(texts));
  DR.applyFix(rt.texts, D.fix);
  const tm = DR.terminators(allIt),
    dm = DR.linearDims(allIt, rt.texts, tm),
    ld = DR.leaders(allIt, rt.texts, tm, dm);
  const secTop = secIdx.length ? Math.min(...secIdx.map((i) => bbs[i][1])) : PH;
  const eH = dm
    .filter((d) => d.val != null && d.ax === 'H' && d.v < secTop && d.a > pb[0] - 2 && d.b < pb[2] + 2)
    .map((d) => ({ a: (d.a - X0) / PT, b: (d.b - X0) / PT, val: d.val, s: d.s, d }));
  const eV = dm
    .filter((d) => d.val != null && d.ax === 'V' && d.a > pb[1] - 2 && d.b < pb[3] + 2)
    .map((d) => ({ a: (Y1 - d.b) / PT, b: (Y1 - d.a) / PT, val: d.val, s: d.s, d }));
  const eZ = dm
    .filter((d) => d.val != null && d.ax === 'V' && d.a > secTop - 3)
    .map((d) => ({ a: (d.a - secTop) / PT, b: (d.b - secTop) / PT, val: d.val, s: d.s, x: (d.v - X0) / PT, d }));
  const AX = DR.solveAxis(eH, 0),
    AY = DR.solveAxis(eV, 0);
  const full = (E, D0) => {
    const e = E.find((e) => Math.abs(e.a) < 0.3 && Math.abs(e.b - D0) < 0.3);
    return e ? { v: e.val, k: 2 } : null;
  };
  const sx = full(eH, Wd) || AX.at(Wd),
    sy = full(eV, Hd) || AY.at(Hd),
    SW = sx.k === 2 ? sx.v : Math.round(Wd),
    SH = sy.k === 2 ? sy.v : Math.round(Hd);
  if (sx.k < 2) ask.push({ t: '소재 가로', x: Wd, y: 0, v: SW });
  if (sy.k < 2) ask.push({ t: '소재 세로', x: 0, y: Hd, v: SH });
  for (const d of dm)
    if (
      d.val == null &&
      d.b - d.a > 2 &&
      (d.ax === 'H' ? d.v < secTop && d.a > pb[0] - 2 && d.b < pb[2] + 2 : d.a > pb[1] - 2 && d.b < pb[3] + 2)
    ) {
      const e = d.ax === 'H' ? [(d.a - X0) / PT, (d.b - X0) / PT] : [(Y1 - d.b) / PT, (Y1 - d.a) / PT],
        A = d.ax === 'H' ? AX : AY;
      d.need = A.at(e[0]).k === 0 || A.at(e[1]).k === 0;
      if (d.need) ask.push({ t: '치수 숫자를 못 읽음', v: (e[1] - e[0]).toFixed(1) + ' 정도', d });
    }
  const mapP = (p) => [AX.at(p[0]).v, AY.at(p[1]).v];
  const RD = {
    dims: dm,
    leaders: ld,
    texts: rt.texts,
    eH,
    eV,
    eZ,
    AX,
    AY,
    X0,
    Y1,
    secTop,
    used: eH.length + eV.length + eZ.length + ld.length,
  };
  const BW = SW,
    BH = SH; // 테두리 좌표
  // 4) 평면도 선 → 직선/원호 → 이어진 고리
  let elems = [];
  for (const i of planIdx) elems.push(...toElems(thick[i].map(mm)));
  const onB = (p) => Math.min(Math.abs(p[0]), Math.abs(p[1]), Math.abs(p[0] - Wd), Math.abs(p[1] - Hd));
  const alongBorder = (e) =>
    e.t === 'L' &&
    ((Math.abs(e.a[0]) < 0.12 && Math.abs(e.b[0]) < 0.12) ||
      (Math.abs(e.a[1]) < 0.12 && Math.abs(e.b[1]) < 0.12) ||
      (Math.abs(e.a[0] - Wd) < 0.12 && Math.abs(e.b[0] - Wd) < 0.12) ||
      (Math.abs(e.a[1] - Hd) < 0.12 && Math.abs(e.b[1] - Hd) < 0.12));
  elems = elems.filter((e) => !alongBorder(e));
  // 겹쳐 그려진 짧은 선 빼기
  elems = elems.filter(
    (e, i) =>
      !(
        e.t === 'L' &&
        elems.some(
          (g, j) =>
            j !== i &&
            (g.t !== 'L' ||
              dist(g.a, g.b) > dist(e.a, e.b) + 1e-9 ||
              (Math.abs(dist(g.a, g.b) - dist(e.a, e.b)) < 1e-9 && j < i)) &&
            distToEl(e.a, g) < 0.05 &&
            distToEl(e.b, g) < 0.05 &&
            distToEl([(e.a[0] + e.b[0]) / 2, (e.a[1] + e.b[1]) / 2], g) < 0.05,
        )
      ),
  );
  // 겹쳐 그린 원호 빼기 (더 긴 원호가 덮고 있으면)
  {
    const len = (e) => Math.abs(e.sw) * e.r,
      md = (e) => {
        const a = Math.atan2(e.a[1] - e.c[1], e.a[0] - e.c[0]) + e.sw / 2;
        return [e.c[0] + e.r * Math.cos(a), e.c[1] + e.r * Math.sin(a)];
      };
    elems = elems.filter(
      (e, i) =>
        !(
          e.t === 'A' &&
          elems.some(
            (g, j) =>
              j !== i &&
              g.t === 'A' &&
              dist(g.c, e.c) < 0.6 &&
              (len(g) > len(e) + 1e-6 || (Math.abs(len(g) - len(e)) <= 1e-6 && j < i)) &&
              [e.a, e.b, md(e)].every((q) => distToEl(q, g) < 0.09),
          )
        ),
    );
  }
  // 작은 원(반지름 6.5 이하)을 이루는 원호들: 같은 중심·반지름끼리 모아 합이 300° 이상이면 드릴 구멍 (중심선 자리에서 끊어 그린 원 포함)
  const holeArcs = [];
  {
    const used = new Set();
    elems.forEach((e, i) => {
      if (e.t !== 'A' || e.r > 6.5 || used.has(i)) return;
      const g = elems
        .map((f, j) => j)
        .filter(
          (j) => !used.has(j) && elems[j].t === 'A' && dist(elems[j].c, e.c) < 0.1 && Math.abs(elems[j].r - e.r) < 0.1,
        );
      if (g.reduce((s, j) => s + Math.abs(elems[j].sw), 0) >= 300 * D2R) {
        g.forEach((j) => used.add(j));
        holeArcs.push({ t: 'A', c: e.c, r: e.r, a: e.a, b: e.a, d: 1, sw: 2 * PI });
      }
    });
    elems = elems.filter((e, i) => !used.has(i));
  }
  const loops = chainElems(elems);
  loops.push(...holeArcs.map((h) => [h]));
  // 끊긴 선 잇기: 테두리에 닿지 않은 끝끼리 1.2mm 이하이면 잇고, 5mm 이하이면 양쪽 진행 방향과 일직선(5° 안)일 때 잇는다
  {
    const tEnd = (e) => {
      if (e.t === 'L') {
        const l = dist(e.a, e.b) || 1;
        return [(e.b[0] - e.a[0]) / l, (e.b[1] - e.a[1]) / l];
      }
      const r = [e.b[0] - e.c[0], e.b[1] - e.c[1]],
        l = Math.hypot(r[0], r[1]) || 1;
      return e.d > 0 ? [-r[1] / l, r[0] / l] : [r[1] / l, -r[0] / l];
    };
    const tSt = (e) => {
      if (e.t === 'L') return tEnd(e);
      const r = [e.a[0] - e.c[0], e.a[1] - e.c[1]],
        l = Math.hypot(r[0], r[1]) || 1;
      return e.d > 0 ? [-r[1] / l, r[0] / l] : [r[1] / l, -r[0] / l];
    };
    const isOpen = (lp) => dist(lp[0].a, lp[lp.length - 1].b) >= 0.06,
      dang = (p) => onB(p) >= 0.3;
    for (let guard = 0; guard < 50; guard++) {
      let best = null;
      const op = loops.map((lp, i) => i).filter((i) => isOpen(loops[i]));
      for (const i of op)
        for (const j of op) {
          const A = loops[i],
            B = loops[j],
            P = A[A.length - 1].b,
            Q = B[0].a; // A 끝 → B 시작 (뒤집은 경우도)
          for (const [ra, rb] of [
            [0, 0],
            [1, 0],
            [0, 1],
            [1, 1],
          ]) {
            if (i === j && ra !== rb) continue;
            const AA = ra ? A.slice().reverse().map(eRev) : A,
              BB = rb ? B.slice().reverse().map(eRev) : B,
              p = AA[AA.length - 1].b,
              q = BB[0].a,
              g = dist(p, q);
            if (!dang(p) || !dang(q) || g < 0.06 || g > 5) continue;
            const v = [(q[0] - p[0]) / g, (q[1] - p[1]) / g],
              t1 = tEnd(AA[AA.length - 1]),
              t2 = tSt(BB[0]),
              ok =
                g <= 1.2 ||
                (v[0] * t1[0] + v[1] * t1[1] > Math.cos(5 * D2R) && v[0] * t2[0] + v[1] * t2[1] > Math.cos(5 * D2R));
            if (ok && (!best || g < best.g)) best = { g, i, j, AA, BB, p, q };
          }
        }
      if (!best) break;
      const br = { t: 'L', a: best.p, b: best.q };
      if (best.i === best.j) loops[best.i] = [...best.AA, br];
      else {
        loops[best.i] = [...best.AA, br, ...best.BB];
        loops.splice(best.j, 1);
      }
      if (best.g > 1.2)
        warn.push(
          `도면에서 끊긴 선(${best.g.toFixed(1)}mm, X${best.p[0].toFixed(1)} Y${best.p[1].toFixed(1)} 부근)을 곧게 이었습니다`,
        );
    }
  }
  // 원이 구멍인지 둥근 섬인지: 단면도에서 그 원 자리에 빗금이 지나가면 살이 남은 곳이다
  const secB = secIdx.length ? bb(secIdx.flatMap((i) => thick[i])) : null,
    solidAt = (c) =>
      !!secB &&
      items.some((it) => {
        if (it.w >= LW - 0.2 || it.f) return false;
        const b = bb(it.p);
        if (b[0] < secB[0] - 1 || b[2] > secB[2] + 1 || b[1] < secB[1] - 1 || b[3] > secB[3] + 1) return false;
        for (let j = 0; j + 1 < it.p.length; j++) {
          const a = it.p[j],
            e = it.p[j + 1],
            an = (Math.abs(Math.atan2(e[1] - a[1], e[0] - a[0])) / D2R) % 90;
          if (an <= 20 || an >= 70) continue;
          const x0 = X0 + (c.c[0] - c.r * 0.5) * PT,
            x1 = X0 + (c.c[0] + c.r * 0.5) * PT;
          if (Math.min(a[0], e[0]) < x1 && Math.max(a[0], e[0]) > x0 && Math.abs(e[0] - a[0]) > 2) return true;
        }
        return false;
      });
  const round = loops
      .filter((lp) => lp.length === 1 && lp[0].t === 'A' && Math.abs(lp[0].sw) > 2 * PI - 0.1 && lp[0].r <= 6.5)
      .map((lp) => lp[0]),
    drills = round.filter((c) => !solidAt(c)),
    isle = (c) => !drills.includes(c) && drills.some((h) => Math.abs(h.c[1] - c.c[1]) < 0.3);
  for (const c of round)
    if (!drills.includes(c) && !isle(c) && drills.length) ask.push({ t: '원', x: c.c[0], y: c.c[1], v: '구멍' });
  const holesRaw = [],
    segs = []; // segs: 구멍(Ø13 이하 원)을 뺀 모든 선 요소
  for (const lp of loops) {
    const isC = dist(lp[0].a, lp[lp.length - 1].b) < 0.06;
    if (
      isC &&
      lp.every((e) => e.t === 'A' && dist(e.c, lp[0].c) < 0.05 && Math.abs(e.r - lp[0].r) < 0.05) &&
      Math.abs(lp.reduce((s, e) => s + e.sw, 0)) > 2 * PI - 0.1 &&
      lp[0].r <= 6.5 &&
      !isle(lp[0])
    ) {
      holesRaw.push(lp[0]);
      continue;
    } // 원(두 번 겹쳐 그린 것 포함)
    for (const e of lp) {
      if (e.t === 'A' && Math.abs(e.sw) > 2 * PI) e.sw = Math.sign(e.sw) * 2 * PI;
      segs.push(e);
    }
  }
  // 5) 테두리 0.3mm 안의 끝점은 테두리 위로, 소재 테두리 4변도 요소로
  const snapB = (p) => {
    const d = [Math.abs(p[0]), Math.abs(p[1]), Math.abs(p[0] - Wd), Math.abs(p[1] - Hd)],
      k = d.indexOf(Math.min(...d));
    return k === 0 ? [0, p[1]] : k === 1 ? [p[0], 0] : k === 2 ? [Wd, p[1]] : [p[0], Hd];
  };
  for (const e of segs) {
    if (onB(e.a) < 0.3) e.a = snapB(e.a);
    if (onB(e.b) < 0.3) e.b = snapB(e.b);
  }
  const border = [
    [
      [0, 0],
      [Wd, 0],
    ],
    [
      [Wd, 0],
      [Wd, Hd],
    ],
    [
      [Wd, Hd],
      [0, Hd],
    ],
    [
      [0, Hd],
      [0, 0],
    ],
  ].map(([a, b]) => ({ t: 'L', a, b, bd: 1 }));
  // 6) 영역 칠하기 (0.1mm 격자): 선 = 벽, 벽으로 나뉜 영역마다 번호
  const G = 0.1,
    nx = Math.ceil(Wd / G) + 1,
    ny = Math.ceil(Hd / G) + 1,
    lab = new Int32Array(nx * ny).fill(0);
  const cell = (p) => {
    const i = Math.floor(p[0] / G),
      j = Math.floor(p[1] / G);
    return i < 0 || j < 0 || i >= nx || j >= ny ? -1 : j * nx + i;
  };
  for (const e of segs)
    for (const q of sampleEl(e, 0.03)) {
      const k = cell(q);
      if (k >= 0) lab[k] = -1;
    }
  for (let j = 0; j < ny; j++)
    for (let i = 0; i < nx; i++) if ((i + 0.5) * G > Wd || (j + 0.5) * G > Hd) lab[j * nx + i] = -1; // 소재 밖 칸은 벽 (테두리를 따라 새지 않게)
  let nl = 0;
  const area = [0];
  for (let s = 0; s < nx * ny; s++) {
    if (lab[s]) continue;
    nl++;
    area.push(0);
    const stk = [s];
    lab[s] = nl;
    while (stk.length) {
      const k = stk.pop();
      area[nl]++;
      const i = k % nx,
        j = (k - i) / nx;
      for (const [di, dj] of [
        [1, 0],
        [-1, 0],
        [0, 1],
        [0, -1],
      ]) {
        const a = i + di,
          b = j + dj;
        if (a < 0 || b < 0 || a >= nx || b >= ny) continue;
        const kk = b * nx + a;
        if (!lab[kk]) {
          lab[kk] = nl;
          stk.push(kk);
        }
      }
    }
  }
  const labelAt = (p) => {
    for (const r of [0, 0.1, 0.2, 0.3])
      for (const [dx, dy] of [
        [0, 0],
        [r, 0],
        [-r, 0],
        [0, r],
        [0, -r],
        [r, r],
        [-r, -r],
        [r, -r],
        [-r, r],
      ]) {
        const k = cell([p[0] + dx, p[1] + dy]);
        if (k >= 0 && lab[k] > 0 && area[lab[k]] > 20) return lab[k];
      }
    return 0;
  }; // 선 교차점의 아주 작은 조각 영역은 건너뜀
  // 선 양쪽 영역은 서로 다른 쪽(보스 ↔ 깎는 곳)
  const adj = Array.from({ length: nl + 1 }, () => new Set());
  for (const e of segs) {
    const ps = sampleEl(e, 0.4);
    for (let k = 1; k + 1 < ps.length; k++) {
      const t = [ps[k + 1][0] - ps[k - 1][0], ps[k + 1][1] - ps[k - 1][1]],
        l = Math.hypot(t[0], t[1]);
      if (l < 1e-9) continue;
      const n = [-t[1] / l, t[0] / l];
      const A = labelAt([ps[k][0] + n[0] * 0.3, ps[k][1] + n[1] * 0.3]),
        B = labelAt([ps[k][0] - n[0] * 0.3, ps[k][1] - n[1] * 0.3]);
      if (A && B && A !== B && area[A] > 20 && area[B] > 20) {
        adj[A].add(B);
        adj[B].add(A);
      }
    }
  }
  // (끝이 허공에 뜬 선·겹쳐 그린 선은 양쪽이 같은 영역이라 아래 경계 조각에서 저절로 빠짐)
  const col = new Int8Array(nl + 1).fill(-1);
  let conflict = 0;
  for (let s = 1; s <= nl; s++) {
    if (col[s] >= 0 || area[s] <= 20) continue;
    col[s] = 0;
    const q = [s];
    while (q.length) {
      const a = q.shift();
      for (const b of adj[a]) {
        if (col[b] < 0) {
          col[b] = 1 - col[a];
          q.push(b);
        } else if (col[b] === col[a]) conflict++;
      }
    }
  }
  if (conflict) warn.push('영역 칠하기가 맞지 않는 곳이 있습니다 (깊이가 여러 단?) — 결과를 도면과 꼭 비교하세요');
  // 7) 드릴 구멍
  const sn = (v) => {
    const g = Math.round(v * 2) / 2;
    return Math.abs(v - g) < 0.08 ? g : Math.round(v * 1000) / 1000;
  };
  const holes = [];
  for (const h of holesRaw) {
    const px = AX.at(h.c[0]),
      py = AY.at(h.c[1]),
      x = px.v,
      y = py.v;
    if (px.k < 1 || py.k < 1) ask.push({ t: '드릴 위치', x: h.c[0], y: h.c[1], v: `X${x} Y${y}` });
    if (!holes.some((o) => Math.hypot(o.x - x, o.y - y) < 0.5))
      holes.push({ x, y, d: Math.round(2 * h.r * 10) / 10, dx: h.c[0], dy: h.c[1] });
  }
  // 8) 단면도: 깊이 단계, 빗금
  let Td = 0,
    levels = [],
    hatch = [],
    secX0 = X0,
    sbTop = 0;
  if (secIdx.length) {
    const sb = bb(secIdx.flatMap((i) => thick[i]));
    Td = (sb[3] - sb[1]) / PT;
    sbTop = sb[1];
    for (const i of secIdx) {
      const p = thick[i];
      for (let j = 0; j + 1 < p.length; j++)
        if (Math.abs(p[j][1] - p[j + 1][1]) < 0.05 && Math.abs(p[j][0] - p[j + 1][0]) > 1)
          levels.push({
            z: (p[j][1] - sb[1]) / PT,
            x0: (Math.min(p[j][0], p[j + 1][0]) - X0) / PT,
            x1: (Math.max(p[j][0], p[j + 1][0]) - X0) / PT,
          });
    }
    for (const it of items) {
      if (it.w >= LW - 0.2) continue;
      const b = bb(it.p);
      if (b[0] < sb[0] - 1 || b[2] > sb[2] + 1 || b[1] < sb[1] - 1 || b[3] > sb[3] + 1) continue;
      for (let j = 0; j + 1 < it.p.length; j++) {
        const a = it.p[j],
          c = it.p[j + 1],
          ang = (Math.abs(Math.atan2(c[1] - a[1], c[0] - a[0])) / D2R) % 90;
        if (ang > 20 && ang < 70)
          hatch.push([
            [(a[0] - X0) / PT, (a[1] - sb[1]) / PT],
            [(c[0] - X0) / PT, (c[1] - sb[1]) / PT],
          ]);
      }
    }
  } else warn.push('단면도를 찾지 못했습니다 — 깊이 5, 두께 22로 가정');
  // 두께·깊이: 단면도에 적힌 치수. 비척도 도면은 같은 높이로 그려져도 값이 다를 수 있어 치수가 놓인 자리(x)로 구분
  const zTop = eZ.filter((e) => Math.abs(e.a) < 0.4),
    tz = zTop.filter((e) => Math.abs(e.b - Td) < 0.4);
  let T = tz.length ? tz[0].val : Td ? Math.round(Td) : 22;
  if (!tz.length) ask.push({ t: '두께', v: T });
  const depthVal = (z, g) => {
    let c = zTop.filter((e) => Math.abs(e.b - z) < 0.3);
    if (new Set(c.map((e) => e.val)).size > 1) {
      const inside = (e) => {
        if (e.x <= 0 || e.x >= Wd) return -1;
        const l = labelAt([e.x, ysUse]);
        return l ? fu(l) : -1;
      };
      const own = c.filter((e) => (g >= 0 ? inside(e) === g : inside(e) < 0 || outerG.has(inside(e))));
      if (own.length) c = own;
    }
    if (c.length) {
      if (new Set(c.map((e) => e.val)).size > 1)
        ask.push({ t: g < 0 ? '외곽 깊이' : '포켓 깊이', v: c.map((e) => e.val).join(' 또는 ') });
      return c[0].val;
    }
    const r = Math.round(z * 2) / 2;
    ask.push({ t: g < 0 ? '외곽 깊이' : '포켓 깊이', v: r });
    return r;
  };
  const floorZ = levels.map((l) => l.z).filter((z) => z > 0.5 && z <= Math.max(10, Td / 2));
  const dmin = floorZ.length ? Math.min(...floorZ) : 5;
  const segHits = (s, x0, x1, z0, z1) => {
    let t0 = 0,
      t1 = 1;
    const dx = s[1][0] - s[0][0],
      dz = s[1][1] - s[0][1];
    for (const [p, q] of [
      [-dx, s[0][0] - x0],
      [dx, x1 - s[0][0]],
      [-dz, s[0][1] - z0],
      [dz, z1 - s[0][1]],
    ]) {
      if (Math.abs(p) < 1e-12) {
        if (q < 0) return false;
        continue;
      }
      const r = q / p;
      if (p < 0) {
        if (r > t1) return false;
        if (r > t0) t0 = r;
      } else {
        if (r < t0) return false;
        if (r < t1) t1 = r;
      }
    }
    return true;
  };
  // 9) 단면 위치 x에서 실제 단면 높이: 그 자리의 선(윗면 0, 바닥선들) 중 바로 아래에 빗금이 있는 가장 위의 선
  //    (단면 뒤에 보이는 선은 아래가 비어 있어 걸러짐)
  const zAt = (x) => {
    const u = [
      ...new Set([
        0,
        ...levels
          .filter((l) => l.z > 0.3 && l.z < Td - 0.3 && l.x0 <= x + 0.05 && l.x1 >= x - 0.05)
          .map((l) => Math.round(l.z * 100) / 100),
      ]),
    ].sort((a, b) => a - b);
    for (let i = 0; i < u.length; i++) {
      const z = u[i],
        z2 = Math.min(i + 1 < u.length ? u[i + 1] : Td, z + 4);
      if (z2 - z < 0.8) continue;
      if (hatch.some((s) => segHits(s, x - 1.75, x + 1.75, z + 0.3, z2 - 0.3))) return z;
    }
    return null;
  };
  const rz = (z) => {
    const g = Math.round(z * 2) / 2;
    return Math.abs(z - g) < 0.08 ? g : Math.round(z * 10) / 10;
  };
  const modeZ = (a) => {
    const m = {};
    a.forEach((z) => {
      const k = rz(z);
      m[k] = (m[k] || 0) + 1;
    });
    return +Object.keys(m).sort((p, q) => m[q] - m[p])[0];
  };
  // 단면 위치(드릴 Y 또는 가운데) 후보마다 영역별 높이를 재고, 번갈아 칠한 색과 가장 잘 맞는 위치를 단면 위치로
  const ysC = [...new Set([...holes.map((h) => h.y), BH / 2])];
  let bossCol = -1,
    bestSc = -1,
    ysUse = ysC[0],
    faceZs = {};
  if (hatch.length)
    for (const ys of ysC) {
      const n = [
          [0, 0],
          [0, 0],
        ],
        fz = {};
      for (let x = 1; x < BW - 1; x += 0.5) {
        const la = labelAt([x, ys]);
        if (!la || col[la] < 0 || labelAt([x - 1.8, ys]) !== la || labelAt([x + 1.8, ys]) !== la) continue;
        const z = zAt(x);
        if (z == null) continue;
        (fz[la] = fz[la] || []).push(z);
        n[col[la]][z < 0.3 ? 1 : 0]++;
      }
      const s0 = n[0][1] + n[1][0],
        s1 = n[1][1] + n[0][0];
      if (Math.max(s0, s1) > bestSc && s0 !== s1) {
        bestSc = Math.max(s0, s1);
        bossCol = s0 > s1 ? 0 : 1;
        ysUse = ys;
        faceZs = fz;
      }
    }
  if (bossCol < 0) {
    let a0 = 0,
      a1 = 0;
    for (let s = 1; s <= nl; s++) {
      if (col[s] === 0) a0 += area[s];
      else if (col[s] === 1) a1 += area[s];
    }
    bossCol = a0 >= a1 ? 0 : 1;
    warn.push('단면 빗금으로 보스를 정하지 못해 넓은 쪽을 보스로 했습니다 — 도면과 비교하세요');
  }
  // 10) 영역별 깊이: 단면이 지나는 영역은 잰 값, 아니면 색으로(보스 0 / 깎는 곳 = 외곽 깊이)
  const touch = new Set();
  for (let i = 0; i < nx; i++)
    for (const j of [0, Math.floor(Hd / G) - 1]) {
      const l = lab[j * nx + i];
      if (l > 0) touch.add(l);
    }
  for (let j = 0; j < ny; j++)
    for (const i of [0, Math.floor(Wd / G) - 1]) {
      const l = lab[j * nx + i];
      if (l > 0) touch.add(l);
    }
  const oz = [];
  for (const [la, zs] of Object.entries(faceZs))
    if (touch.has(+la) && col[+la] !== bossCol) oz.push(...zs.filter((z) => z > 0.3));
  // 테두리 턱이 좁아(3.5mm 이하) 위에서 재지 못했으면 턱 한가운데에서 다시 잰다
  if (!oz.length)
    for (let x = 0.6; x < BW - 0.5; x += 0.2) {
      const la = labelAt([x, ysUse]);
      if (
        !la ||
        !touch.has(la) ||
        col[la] === bossCol ||
        labelAt([x - 0.4, ysUse]) !== la ||
        labelAt([x + 0.4, ysUse]) !== la
      )
        continue;
      const z = levels
        .filter((l) => l.z > 0.3 && l.z < Td - 0.3 && l.x0 <= x - 0.2 && l.x1 >= x + 0.2)
        .map((l) => l.z)
        .sort((a, b) => a - b);
      if (z.length && (x < 4 || x > BW - 4)) oz.push(z[0]);
    }
  if (!oz.length && new Set(floorZ.map(rz)).size > 1) ask.push({ t: '외곽 깊이', v: rz(dmin) });
  const oDepth = oz.length ? modeZ(oz) : rz(dmin);
  // 영역 높이: 기본은 번갈아 칠한 색(보스 0 / 깎는 곳 = 외곽 깊이). 단면에서 잰 값은
  //  - 깎는 쪽 영역: 잰 깊이(>0)를 그대로 (포켓 깊이)
  //  - 보스 색 영역: 테두리에 닿지 않고 잰 값이 일관되게 깊을 때만 (포켓 안의 더 깊은 단) — 꺾인 단면 등으로 잘못 잰 값은 무시
  const faceZ = (la) => {
    if (!la) return null;
    const pz = col[la] === bossCol ? 0 : oDepth,
      zs = faceZs[la];
    if (!zs || !zs.length) return pz;
    const m = modeZ(zs),
      share = zs.filter((z) => Math.abs(rz(z) - m) < 0.3).length / zs.length;
    if (col[la] === bossCol) return m >= 0.3 && !touch.has(la) && share >= 0.6 ? m : 0;
    return m >= 0.3 ? m : oDepth;
  };
  const isBoss = (p) => {
    const z = faceZ(labelAt(p));
    return z != null && z < 0.3;
  };
  // 11) 모든 선을 교점(·다른 선 끝점)에서 잘라 조각으로 만들고, 조각 양쪽 영역의 높이로 경계를 고른다
  const all = [...segs, ...border];
  const tOf = (e, p) => {
    if (e.t === 'L') {
      const dx = e.b[0] - e.a[0],
        dy = e.b[1] - e.a[1],
        L2 = dx * dx + dy * dy || 1;
      return ((p[0] - e.a[0]) * dx + (p[1] - e.a[1]) * dy) / L2;
    }
    const kx = e.ra || 1,
      ky = e.rb || 1,
      a0 = Math.atan2((e.a[1] - e.c[1]) / ky, (e.a[0] - e.c[0]) / kx);
    let d = Math.atan2((p[1] - e.c[1]) / ky, (p[0] - e.c[0]) / kx) - a0;
    if (e.sw > 0) {
      d = ((d % (2 * PI)) + 2 * PI) % (2 * PI);
      if (d > e.sw + 0.02 && d > 2 * PI - 0.02) d -= 2 * PI;
    } else {
      d = -(((-d % (2 * PI)) + 2 * PI) % (2 * PI));
      if (d < e.sw - 0.02 && d < -2 * PI + 0.02) d += 2 * PI;
    }
    return d / e.sw;
  };
  const pAt = (e, t) => {
    if (t <= 1e-12) return e.a;
    if (t >= 1 - 1e-12) return e.b;
    if (e.t === 'L') return [e.a[0] + (e.b[0] - e.a[0]) * t, e.a[1] + (e.b[1] - e.a[1]) * t];
    const a0 = Math.atan2((e.a[1] - e.c[1]) / (e.rb || 1), (e.a[0] - e.c[0]) / (e.ra || 1)),
      a = a0 + e.sw * t;
    return [e.c[0] + (e.ra || e.r) * Math.cos(a), e.c[1] + (e.rb || e.r) * Math.sin(a)];
  };
  const crossPts = (e, f) => {
    const out = [];
    const lineCirc = (L, C) => {
      const kx = C.ra ? C.r / C.ra : 1,
        ky = C.rb ? C.r / C.rb : 1,
        dx = (L.b[0] - L.a[0]) * kx,
        dy = (L.b[1] - L.a[1]) * ky,
        fx = (L.a[0] - C.c[0]) * kx,
        fy = (L.a[1] - C.c[1]) * ky,
        A = dx * dx + dy * dy,
        B = 2 * (fx * dx + fy * dy),
        Cc = fx * fx + fy * fy - C.r * C.r,
        D = B * B - 4 * A * Cc;
      if (D < 0 || A < 1e-12) return [];
      const s = Math.sqrt(D);
      return [(-B - s) / (2 * A), (-B + s) / (2 * A)].map((t) => [L.a[0] + (dx / kx) * t, L.a[1] + (dy / ky) * t]);
    };
    if (e.t === 'L' && f.t === 'L') {
      const r = [e.b[0] - e.a[0], e.b[1] - e.a[1]],
        s = [f.b[0] - f.a[0], f.b[1] - f.a[1]],
        cr = r[0] * s[1] - r[1] * s[0];
      if (Math.abs(cr) > 1e-9) {
        const t = ((f.a[0] - e.a[0]) * s[1] - (f.a[1] - e.a[1]) * s[0]) / cr;
        out.push([e.a[0] + r[0] * t, e.a[1] + r[1] * t]);
      }
    } else if (e.t === 'L') out.push(...lineCirc(e, f));
    else if (f.t === 'L') out.push(...lineCirc(f, e));
    else if (e.t === 'A' && f.t === 'A') {
      const d = dist(e.c, f.c);
      if (d > 1e-9 && d <= e.r + f.r + 1e-9 && d >= Math.abs(e.r - f.r) - 1e-9) {
        const u = [(f.c[0] - e.c[0]) / d, (f.c[1] - e.c[1]) / d],
          a = (e.r * e.r - f.r * f.r + d * d) / (2 * d),
          h = Math.sqrt(Math.max(0, e.r * e.r - a * a)),
          m = [e.c[0] + u[0] * a, e.c[1] + u[1] * a];
        out.push([m[0] - u[1] * h, m[1] + u[0] * h], [m[0] + u[1] * h, m[1] - u[0] * h]);
      }
    }
    return out.filter((p) => {
      const t1 = tOf(e, p),
        t2 = tOf(f, p);
      return (
        t1 > -1e-3 && t1 < 1 + 1e-3 && t2 > -1e-3 && t2 < 1 + 1e-3 && distToEl(p, e) < 0.02 && distToEl(p, f) < 0.02
      );
    });
  };
  let pieces = [];
  all.forEach((e, i) => {
    const ts = [0, 1];
    all.forEach((f, j) => {
      if (i === j) return;
      for (const p of crossPts(e, f)) ts.push(tOf(e, p));
      for (const p of [f.a, f.b]) if (distToEl(p, e) < 0.06) ts.push(tOf(e, p));
    });
    const u = ts
        .filter((t) => t >= -1e-3 && t <= 1 + 1e-3)
        .map((t) => Math.min(1, Math.max(0, t)))
        .sort((a, b) => a - b),
      tt = [],
      len = e.t === 'L' ? dist(e.a, e.b) : Math.abs(e.sw) * e.r;
    for (const t of u) if (!tt.length || (t - tt[tt.length - 1]) * len > 0.04) tt.push(t); // 원호 길이로 비교 (한 바퀴 원은 시작=끝)
    if (tt[tt.length - 1] < 1) tt[tt.length - 1] = 1;
    for (let k = 0; k + 1 < tt.length; k++) {
      const a = pAt(e, tt[k]),
        b = pAt(e, tt[k + 1]);
      if (dist(a, b) < 0.02 && e.t === 'L') continue;
      if (e.t === 'L') {
        pieces.push({ t: 'L', a, b, bd: e.bd });
        continue;
      }
      const sw = e.sw * (tt[k + 1] - tt[k]);
      if (Math.abs(sw) < 1e-6) continue;
      if (Math.abs(sw) > PI) {
        const tm = (tt[k] + tt[k + 1]) / 2,
          m = pAt(e, tm);
        pieces.push({ ...e, a, b: m, sw: sw / 2 }, { ...e, a: m, b, sw: sw / 2 });
      } // 180° 넘는 원호(한 바퀴 원 포함)는 둘로
      else pieces.push({ ...e, a, b, sw });
    }
  });
  // 겹쳐 그린 조각 빼기
  const midP = (p) => (p.t === 'L' ? [(p.a[0] + p.b[0]) / 2, (p.a[1] + p.b[1]) / 2] : pAt(p, 0.5));
  pieces = pieces.filter(
    (p, i) =>
      !pieces.some(
        (q, j) =>
          j < i &&
          ((dist(p.a, q.a) < 0.08 && dist(p.b, q.b) < 0.08) || (dist(p.a, q.b) < 0.08 && dist(p.b, q.a) < 0.08)) &&
          dist(midP(p), midP(q)) < 0.08,
      ),
  );
  // 끝점 묶기 (0.08mm 안 = 같은 점)
  const nodes = [];
  const nodeOf = (p) => {
    for (let k = 0; k < nodes.length; k++) if (dist(nodes[k], p) < 0.08) return k;
    nodes.push(p.slice());
    return nodes.length - 1;
  };
  for (const p of pieces) {
    p.na = nodeOf(p.a);
    p.nb = nodeOf(p.b);
  }
  pieces = pieces.filter((p) => p.na !== p.nb || (p.t !== 'L' && Math.abs(p.sw) > PI));
  // 접점을 지나 삐져나온 꼬리 빼기 (한 끝은 허공, 다른 끝은 갈림길)
  for (let ch = 1; ch;) {
    ch = 0;
    pieces = pieces.filter((p, i) => {
      const deg = (n) => pieces.filter((q) => q.na === n || q.nb === n).length,
        air = (n) =>
          !pieces.some((q, j) => j !== i && (dist(nodes[q.na], nodes[n]) < 0.8 || dist(nodes[q.nb], nodes[n]) < 0.8));
      if (!ch && !p.bd && ((air(p.na) && deg(p.nb) > 2) || (air(p.nb) && deg(p.na) > 2))) {
        ch = 1;
        return false;
      }
      return true;
    });
  }
  // 조각 양쪽 영역(왼쪽/오른쪽)과 높이
  for (const p of pieces) {
    const m = midP(p),
      q =
        p.t === 'L'
          ? [p.b[0] - p.a[0], p.b[1] - p.a[1]]
          : (() => {
              const r = [(m[0] - p.c[0]) / (p.ra || 1) ** 2, (m[1] - p.c[1]) / (p.rb || 1) ** 2];
              return p.sw > 0 ? [-r[1], r[0]] : [r[1], -r[0]];
            })(),
      l = Math.hypot(q[0], q[1]) || 1,
      n = [-q[1] / l, q[0] / l];
    p.L = labelAt([m[0] + n[0] * 0.25, m[1] + n[1] * 0.25]);
    p.R = p.bd ? -1 : labelAt([m[0] - n[0] * 0.25, m[1] - n[1] * 0.25]);
    p.zL = faceZ(p.L);
    p.zR = p.bd ? null : faceZ(p.R);
  }
  // 같은 높이로 이어진 영역 묶기 → 외곽(테두리에 닿고 외곽 깊이) / 포켓 / 보스
  const uf = Array.from({ length: nl + 1 }, (_, i) => i),
    fu = (i) => {
      while (uf[i] !== i) {
        uf[i] = uf[uf[i]];
        i = uf[i];
      }
      return i;
    };
  for (const p of pieces)
    if (p.L > 0 && p.R > 0 && p.zL != null && p.zR != null && Math.abs(p.zL - p.zR) < 0.3) uf[fu(p.L)] = fu(p.R);
  const zG = {},
    touchG = new Set();
  for (let s = 1; s <= nl; s++) {
    if (area[s] <= 20) continue;
    const g = fu(s);
    zG[g] = faceZ(s);
    if (touch.has(s)) touchG.add(g);
  }
  const outerG = new Set(
    Object.keys(zG)
      .map(Number)
      .filter((g) => touchG.has(g) && Math.abs(zG[g] - oDepth) < 0.3),
  );
  const nb = {};
  for (const p of pieces)
    if (p.L > 0 && p.R > 0) {
      const a = fu(p.L),
        b = fu(p.R);
      if (a !== b) {
        (nb[a] = nb[a] || new Set()).add(b);
        (nb[b] = nb[b] || new Set()).add(a);
      }
    }
  // 방향이 있는 경계 조각들을 이어 고리로 (영역이 왼쪽): 갈림길에서는 가장 왼쪽으로 꺾는 조각
  const tang = (p, atEnd) => {
    if (p.t === 'L') {
      const l = dist(p.a, p.b) || 1;
      return [(p.b[0] - p.a[0]) / l, (p.b[1] - p.a[1]) / l];
    }
    const q = atEnd ? p.b : p.a,
      r = [(q[0] - p.c[0]) / (p.ra || 1) ** 2, (q[1] - p.c[1]) / (p.rb || 1) ** 2],
      l = Math.hypot(r[0], r[1]) || 1;
    return p.sw > 0 ? [-r[1] / l, r[0] / l] : [r[1] / l, -r[0] / l];
  };
  const flip = (p) => ({
    ...p,
    a: p.b,
    b: p.a,
    na: p.nb,
    nb: p.na,
    sw: p.t !== 'L' ? -p.sw : undefined,
    d: p.t !== 'L' ? -p.d : undefined,
  });
  function traceLoops(oriented, what) {
    const used = new Set(),
      out = [];
    for (let s = 0; s < oriented.length; s++) {
      if (used.has(s)) continue;
      const lp = [];
      let k = s,
        ok = false;
      for (let guard = 0; guard < 5000; guard++) {
        used.add(k);
        const cur = oriented[k];
        lp.push(cur);
        if (cur.nb === oriented[s].na) {
          ok = true;
          break;
        }
        const ti = tang(cur, true);
        let best = -1,
          ba = -9;
        oriented.forEach((q, j) => {
          if (used.has(j) || q.na !== cur.nb) return;
          const to = tang(q, false),
            ang = Math.atan2(ti[0] * to[1] - ti[1] * to[0], ti[0] * to[0] + ti[1] * to[1]);
          if (ang > ba) {
            ba = ang;
            best = j;
          }
        });
        if (best < 0) {
          const e = nodes[cur.nb];
          let m = 0.8;
          oriented.forEach((q, j) => {
            if (used.has(j)) return;
            const d = dist(nodes[q.na], e);
            if (d < m) {
              m = d;
              best = j;
            }
          }); // 0.8mm 안의 끊김은 건너뜀
          if (best < 0) {
            if (dist(nodes[oriented[s].na], e) < 0.8) ok = true;
            break;
          }
        }
        k = best;
      }
      if (ok && lp.length) out.push(lp);
      else if (lp.length > 1) {
        const e = lp[lp.length - 1].b;
        warn.push(
          `${what} 윤곽 하나가 닫히지 않아 뺐습니다 (X${lp[0].a[0].toFixed(1)} Y${lp[0].a[1].toFixed(1)}에서 시작, X${e[0].toFixed(1)} Y${e[1].toFixed(1)}에서 끊김)`,
        );
      }
    }
    return out.map((lp) => ({ lp, ar: polyArea(lp.flatMap((e) => sampleEl(e, 0.5))) }));
  }
  // 보스: 한쪽이 윗면(0), 다른 쪽이 깎이는 곳 또는 소재 밖 → 보스가 왼쪽이 되게, 바깥 고리(넓이 +)만
  const bossP = [];
  for (const p of pieces) {
    const bl = p.zL != null && p.zL < 0.3,
      br = p.zR != null && p.zR < 0.3;
    if (p.bd) {
      if (bl) bossP.push(p);
      continue;
    }
    if (p.zL == null || p.zR == null) continue;
    if (bl && !br) bossP.push(p);
    else if (br && !bl) bossP.push(flip(p));
  }
  const bossLoops = traceLoops(bossP, '보스')
    .filter((o) => o.ar > 1)
    .map((o) => o.lp);
  // 포켓: 외곽이 아닌 깎는 영역 묶음마다, 그 묶음이 왼쪽인 경계로 고리 → 가장 넓은 바깥 고리
  const pockets = [];
  for (const g of Object.keys(zG).map(Number)) {
    const z = zG[g];
    if (z == null || z < 0.3 || outerG.has(g)) continue;
    const nz = [...(nb[g] || [])].map((h) => zG[h]).filter((v) => v != null);
    if (nz.length && Math.min(...nz) > z + 0.3) {
      warn.push(`포켓 안의 섬·단(높이 ${z})은 지원하지 않아 뺐습니다`);
      continue;
    }
    const ps = [];
    for (const p of pieces) {
      if (p.L > 0 && fu(p.L) === g && !(p.R > 0 && fu(p.R) === g)) ps.push(p);
      else if (p.R > 0 && fu(p.R) === g && !(p.L > 0 && fu(p.L) === g)) ps.push(flip(p));
    }
    const lps = traceLoops(ps, '포켓')
      .filter((o) => o.ar > 1)
      .sort((a, b) => b.ar - a.ar);
    if (lps.length)
      pockets.push({ lp: lps[0].lp, depth: depthVal(z, g), z, nested: nz.some((v) => v >= 0.3 && v < z - 0.3) });
  }
  const other = Object.keys(zG)
    .map(Number)
    .filter((g) => zG[g] != null && zG[g] >= 0.3 && !outerG.has(g) && touchG.has(g));
  if (other.length)
    warn.push(
      `테두리에 닿는 다른 깊이(${[...new Set(other.map((g) => zG[g]))].join(', ')})가 있습니다 — 외곽 깊이 ${oDepth}만 가공 (단이 진 외곽은 지원하지 않음)`,
    );
  // 12) 요소 정리: 수평·수직선과 원호 중심·반지름을 0.5mm 격자에 맞추고, 이웃 요소의 교점·접점으로 끝점을 다시 계산
  const sgn = (v) => {
    const g = Math.round(v * 2) / 2;
    return Math.abs(v - g) < 0.06 ? g : v;
  };
  const fixB = (v) => (Math.abs(v - Wd) < 1e-6 ? BW : Math.abs(v - Hd) < 1e-6 ? BH : v);
  // ===== 구속 조건 풀이: 치수·R·접선·모따기·각도를 함께 만족하는 윤곽 =====
  const rTag = [];
  for (const l of ld) {
    const m = /^(?:(\d+)-)?S?R(\d+(?:\.\d+)?)$/.exec(l.s);
    const md = /^(?:(\d+)-)?∅(\d+(?:\.\d+)?)$/.exec(l.s);
    if (md)
      rTag.push({ n: +(md[1] || 1), r: +md[2] / 2, dia: 1, p: [(l.tip[0] - X0) / PT, (Y1 - l.tip[1]) / PT], s: l.s });
    if (m) rTag.push({ n: +(m[1] || 1), r: +m[2], p: [(l.tip[0] - X0) / PT, (Y1 - l.tip[1]) / PT], s: l.s });
  }
  const cTag = [];
  for (const l of ld) {
    const m = /^(?:(\d+)-)?C(\d+(?:\.\d+)?)$/.exec(l.s);
    if (m) cTag.push({ n: +(m[1] || 1), c: +m[2], p: [(l.tip[0] - X0) / PT, (Y1 - l.tip[1]) / PT], s: l.s });
  }
  const angT = rt.texts
    .map((t) => {
      const m = /^(?:\d?-)?(\d+(?:\.\d+)?)°?$/.exec(t.s);
      return (m && t.y < secTop && Math.abs(t.a) > 3 && Math.abs(t.a + 90) > 3) || /°/.test(t.s)
        ? {
            n: /^\d-/.test(t.s),
            deg: /°/.test(t.s),
            v: parseFloat((m || [0, t.s.replace(/^\d?-/, '')])[1]),
            x: (t.x - X0) / PT,
            y: (Y1 - t.y) / PT,
          }
        : null;
    })
    .filter((t) => t && t.v > 0 && t.v < 180);
  const same = (l, e) => l.d === e.d && dist(l.c, e.c) < 0.25 && Math.abs(l.r - e.r) < 0.25 && onC(l, e) && onC(e, l),
    // 짧은 원호는 중심이 잘 안 잡히므로 '점들이 그 원 위에 있는가'로 본다
    onC = (l, e) => {
      const a = Math.atan2(e.a[1] - e.c[1], e.a[0] - e.c[0]) + e.sw / 2;
      return [e.a, e.b, [e.c[0] + e.r * Math.cos(a), e.c[1] + e.r * Math.sin(a)]].every(
        (q) => Math.abs(dist(q, l.c) - l.r) < 0.1,
      );
    };
  const avg = (l, e) => {
    const u = Math.abs(l.sw),
      v = Math.abs(e.sw),
      f = (a, b) => (a * u + b * v) / (u + v);
    return { ...l, c: [f(l.c[0], e.c[0]), f(l.c[1], e.c[1])], r: f(l.r, e.r) };
  };
  function tidy(lp0) {
    let lp = [];
    for (const e of lp0) {
      const l = lp[lp.length - 1];
      if (l && l.t === 'L' && e.t === 'L') {
        const cr = (l.b[0] - l.a[0]) * (e.b[1] - l.a[1]) - (l.b[1] - l.a[1]) * (e.b[0] - l.a[0]);
        if (
          Math.abs(cr) / Math.max(dist(l.a, e.b), 1e-9) < 0.02 &&
          (l.b[0] - l.a[0]) * (e.b[0] - e.a[0]) + (l.b[1] - l.a[1]) * (e.b[1] - e.a[1]) > 0
        ) {
          lp[lp.length - 1] = { ...l, b: e.b };
          continue;
        }
      }
      if (l && l.t === 'A' && e.t === 'A' && same(l, e)) {
        {
          lp[lp.length - 1] = { ...avg(l, e), a: l.a, b: e.b, sw: (l.sw || 0) + (e.sw || 0) };
        }
        continue;
      }
      lp.push({ ...e });
    }
    // 처음과 끝이 같은 직선·원이면 하나로
    if (lp.length > 2) {
      const l = lp[lp.length - 1],
        e = lp[0];
      if (
        l.t === 'L' &&
        e.t === 'L' &&
        Math.abs((l.b[0] - l.a[0]) * (e.b[1] - l.a[1]) - (l.b[1] - l.a[1]) * (e.b[0] - l.a[0])) /
          Math.max(dist(l.a, e.b), 1e-9) <
          0.02 &&
        (l.b[0] - l.a[0]) * (e.b[0] - e.a[0]) + (l.b[1] - l.a[1]) * (e.b[1] - e.a[1]) > 0
      ) {
        lp[0] = { ...e, a: l.a };
        lp.pop();
      } else if (l.t === 'A' && e.t === 'A' && same(l, e)) {
        lp[0] = { ...avg(l, e), a: l.a, b: e.b, sw: (l.sw || 0) + (e.sw || 0) };
        lp.pop();
      }
    }
    lp = lp.filter((e) => (e.t === 'L' || e.t === 'E' ? dist(e.a, e.b) : Math.abs(e.sw || 1) * e.r) > 0.02);
    // 원호·선 사이에 끼어 있는 0.6mm 미만 짧은 직선(그림 끊김)은 뺀다
    if (lp.length > 3) lp = lp.filter((e) => !(e.t === 'L' && dist(e.a, e.b) < 0.6));
    if (lp.length === 1 && lp[0].t === 'A') {
      const e = lp[0],
        a0 = Math.atan2(e.a[1] - e.c[1], e.a[0] - e.c[0]),
        sw = e.sw || 2 * PI * e.d,
        m = [e.c[0] + e.r * Math.cos(a0 + sw / 2), e.c[1] + e.r * Math.sin(a0 + sw / 2)];
      lp = [
        { ...e, b: m, sw: sw / 2 },
        { ...e, a: m, sw: sw / 2 },
      ];
    }
    return lp;
  }
  const SOL = { conf: [] };
  function solveAll(lps) {
    const x0 = [],
      pri = [],
      V = [];
    const nv = (v, p, w, name) => {
      x0.push(v);
      pri.push({ p, w });
      V.push(name);
      return x0.length - 1;
    };
    const NX = [],
      NY = [];
    const node = (N, A, v, ax, tol = 0.09) => {
      let b = null;
      for (const n of N) {
        if (n.only) continue;
        const d = Math.abs(n.d - v);
        if (d < tol && (!b || d < Math.abs(b.d - v))) b = n;
      }
      if (b) return b;
      const q = A.at(v);
      b = { d: v, i: nv(q.v, q.v, 1, { ax, d: v, k: q.k }), dim: 0 };
      N.push(b);
      return b;
    };
    const X = (v) => node(NX, AX, v, 'X'),
      Y = (v) => node(NY, AY, v, 'Y'),
      C = [];
    const add = (f, w, t, o) => C.push({ f, w, t, hard: !!t, ...o });
    // 치수 보조선이 실제로 그 점까지 닿아 있는지 (우연히 같은 높이인 점을 묶지 않게)
    const thin = [];
    for (const i of items) {
      if (i.f || i.w >= 1.3) continue;
      for (let k = 1; k < i.p.length; k++) {
        const a = [(i.p[k - 1][0] - X0) / PT, (Y1 - i.p[k - 1][1]) / PT],
          b = [(i.p[k][0] - X0) / PT, (Y1 - i.p[k][1]) / PT];
        for (const ax of [0, 1])
          if (Math.abs(a[ax] - b[ax]) < 0.05 && Math.abs(a[1 - ax] - b[1 - ax]) > 0.7)
            thin.push({
              ax,
              v: (a[ax] + b[ax]) / 2,
              a: Math.min(a[1 - ax], b[1 - ax]),
              b: Math.max(a[1 - ax], b[1 - ax]),
            });
      }
    }
    const reach = (ax, P, g = 4) =>
      thin.some((t) => t.ax === ax && Math.abs(t.v - P[ax]) < 0.12 && t.a < P[1 - ax] + g && t.b > P[1 - ax] - g);
    // 그림에서만 같은 높이인 두 꼭짓점: 치수끼리 어긋나고 보조선이 서로 다른 꼭짓점에 닿으면 나눠서 각각 적힌 치수를 따른다
    const apart = (E, ax) => {
      const S = DR.solveAxis(E, 0);
      if (!S.bad.length) return null;
      const vs = lps
          .flat()
          .filter((q) => q.t === 'L')
          .flatMap((q) => [q.a, q.b]),
        flat = (v) =>
          lps
            .flat()
            .some((q) =>
              q.t === 'L' ? Math.abs(q.a[ax] - v) < 0.12 && Math.abs(q.b[ax] - v) < 0.12 : Math.abs(q.c[ax] - v) < 0.12,
            );
      const at = (e, v) => {
        const p = ax ? (e.d.v - X0) / PT : (Y1 - e.d.v) / PT,
          L = thin.filter((t) => t.ax === ax && Math.abs(t.v - v) < 0.12 && t.a < p + 1 && t.b > p - 1);
        return vs.filter(
          (q) => Math.abs(q[ax] - v) < 0.12 && L.some((t) => t.a < q[1 - ax] + 4 && t.b > q[1 - ax] - 4),
        );
      };
      const c = [];
      for (const e of E)
        for (const k of ['a', 'b']) {
          const v = e[k],
            o = E.filter((q) => q !== e && (Math.abs(q.a - v) < 0.12 || Math.abs(q.b - v) < 0.12));
          if (!o.length || flat(v)) continue;
          const T = DR.solveAxis(
            E.filter((q) => q !== e),
            0,
          );
          if (T.bad.length || T.free.length > S.free.length || T.at(e[k === 'a' ? 'b' : 'a']).k !== 2) continue;
          const m = at(e, v),
            w = o.map((q) => at(q, v));
          if (
            m.length &&
            m.every((q) => dist(q, m[0]) < 0.3) &&
            w.every((l) => l.length && l.every((q) => dist(q, m[0]) > 2))
          )
            c.push({ e, k, P: m[0] });
        }
      return c.length && c.every((q) => Math.abs(q.e[q.k] - c[0].e[c[0].k]) < 0.12) ? c[0] : null;
    };
    const zx = X(0),
      zy = Y(0);
    add((x) => x[zx.i], 30, '원점');
    add((x) => x[zy.i], 30, '원점');
    zx.dim = zy.dim = 1;
    SOL.apart = [];
    for (const [E, nd, D0] of [
      [eH, X, Wd],
      [eV, Y, Hd],
    ]) {
      const sp = apart(E, E === eH ? 0 : 1);
      for (const e of E) {
        let a = nd(e.a),
          b = nd(e.b);
        if (a === b) continue;
        if (sp && sp.e === e) {
          const N = E === eH ? NX : NY,
            o = sp.k === 'a' ? a : b,
            z = { ...o, i: nv(x0[o.i], x0[o.i], 1, V[o.i]), only: sp.P };
          N.push(z);
          if (sp.k === 'a') a = z;
          else b = z;
          SOL.apart.push({ s: e.s, P: sp.P });
        }
        a.dim = b.dim = 1;
        if (/^\d-/.test(e.s)) a.multi = b.multi = 1;
        const full = Math.abs(e.a) < 0.3 && Math.abs(e.b - D0) < 0.3;
        const far = Math.abs(e.b - D0) < 0.3;
        add((x) => x[b.i] - x[a.i] - e.val, full ? 20 : far ? 0.7 : 1, '치수 ' + e.s, { e, ax: E === eH ? 'X' : 'Y' });
      }
    }
    const els = [];
    lps.forEach((lp, li) => lp.forEach((e, k) => els.push({ e, li, k, n: lp.length })));
    // R 지시: 가리키는 원호 → 나머지 개수는 그림이 닮은 원호
    const arcs = els.filter((q) => q.e.t === 'A');
    // R 글자를 놓친 숫자: 화살표가 그 값만 한 원호를 가리키면 R로 본다
    for (const l of ld) {
      const v = /^(\d+(?:\.\d+)?)$/.exec(l.s);
      if (!v) continue;
      const p = [(l.tip[0] - X0) / PT, (Y1 - l.tip[1]) / PT];
      if (arcs.some((q) => distToEl(p, q.e) < 0.3 && Math.abs(q.e.r - v[1]) < 0.1 * v[1]))
        rTag.push({ n: 1, r: +v[1], p, s: 'R' + v[1] });
    }
    const tagD = rTag
      .map((t) => {
        const h = arcs
          .map((q) => ({ q, d: distToEl(t.p, q.e) }))
          .sort((a, b) => a.d - b.d || Math.abs(a.q.e.r - t.r) - Math.abs(b.q.e.r - t.r))[0];
        return h && (h.d < 0.4 || (h.d < 0.9 && Math.abs(h.q.e.r - t.r) < 0.12 * t.r)) ? { t, q: h.q, d: h.d } : null;
      })
      .filter(Boolean)
      .sort((a, b) => a.d - b.d);
    for (const h of tagD) if (!h.q.R) h.q.R = { r: h.t.r, s: h.t.s, n: h.t.n };
    // 같은 중심·같은 반지름으로 그려진 원호는 한 원의 조각이다
    for (const h of tagD)
      if (h.q.R && h.q.R.s === h.t.s)
        for (const z of arcs)
          if (!z.R && z.e.r > h.q.e.r * 0.8 && z.e.r < h.q.e.r * 1.25 && dist(z.e.c, h.q.e.c) < 2 && onC(h.q.e, z.e)) {
            z.R = { r: h.t.r, s: h.t.s, n: 1, like: 1 };
            z.same = h.q;
          }
    SOL.un = rTag.filter((t) => !tagD.some((h) => h.t === t)).map((t) => ({ s: t.s, p: t.p }));
    for (const h of tagD.filter((h) => h.t.n > 1 && h.q.R && h.q.R.s === h.t.s)) {
      const c = arcs
        .filter(
          (q) =>
            !q.R &&
            ((q.li === h.q.li && Math.abs(q.e.r - h.q.e.r) < 0.13 * h.t.r) ||
              Math.abs(q.e.r - h.q.e.r) < Math.min(0.4, 0.07 * h.t.r)),
        )
        .map((q) => ({
          q,
          s:
            (q.e.d === h.q.e.d ? 0 : 1) +
            Math.abs(q.e.r - h.q.e.r) * 25 +
            0.3 * Math.abs(Math.abs(q.e.sw) - Math.abs(h.q.e.sw)),
        }))
        .sort((a, b) => a.s - b.s)
        .slice(0, h.t.n - 1);
      for (const z of c) z.q.R = { r: h.t.r, s: h.t.s, n: h.t.n, like: 1 };
    }
    const hvAt = (c) => holesRaw.find((h) => Math.hypot(h.c[0] - c[0], h.c[1] - c[1]) < 0.25);
    // 주서: 지시 없는 R
    const nt = texts
        .map((t) => t.s)
        .join('')
        .replace(/\s/g, ''),
      nR = /지시(?:없는|되지않은)(?:라운드)?R(?:은|는)?R?(\d+(?:\.\d+)?)/.exec(nt);
    SOL.noteR = nR ? +nR[1] : null;
    // "(R)" 표시: 폭에서 정해지는 원호
    for (const l of ld)
      if (/^(\d-)?\(R?\)|^\(R/.test(l.s)) {
        const p = [(l.tip[0] - X0) / PT, (Y1 - l.tip[1]) / PT],
          h = arcs.map((q) => ({ q, d: distToEl(p, q.e) })).sort((a, b) => a.d - b.d)[0];
        if (h && h.d < 0.5 && !h.q.R) h.q.der = 1;
      }
    if (nR)
      for (const q of arcs)
        if (!q.R && !q.der && Math.abs(q.e.sw) < 170 * D2R && Math.abs(q.e.r - nR[1]) < 0.15 * nR[1])
          q.R = { r: +nR[1], s: '주서 R' + nR[1], n: 1, like: 1 };
    // 원 중심끼리 이은 선의 각도 ("70°"로 벌어진 두 원, 원호 홈의 양 끝): 글자가 가로·세로 축과 그 선 사이에 놓인 짝을 찾는다
    const slant = [];
    for (const i of items) {
      if (i.f || i.w >= LW - 0.2) continue;
      for (let k = 1; k < i.p.length; k++) {
        const a = [(i.p[k - 1][0] - X0) / PT, (Y1 - i.p[k - 1][1]) / PT],
          b = [(i.p[k][0] - X0) / PT, (Y1 - i.p[k][1]) / PT],
          l = dist(a, b);
        if (l > 2.5 && Math.abs(a[0] - b[0]) > 0.1 && Math.abs(a[1] - b[1]) > 0.1) slant.push({ a, b, l });
      }
    }
    // 두 원을 잇는 가는 중심선이 실제로 그려져 있는가
    const axis = (A, B, l) =>
      slant.some(
        (s) =>
          [s.a, s.b].every((p) => Math.abs((p[0] - A[0]) * (B[1] - A[1]) - (p[1] - A[1]) * (B[0] - A[0])) / l < 0.15) &&
          [s.a, s.b].some((p) => {
            const t = ((p[0] - A[0]) * (B[0] - A[0]) + (p[1] - A[1]) * (B[1] - A[1])) / l;
            return t > -12 && t < l + 12;
          }),
      );
    const pts = [
      ...holesRaw.map((h) => ({ d: h.c, n: () => [X(h.c[0]), Y(h.c[1])] })),
      ...arcs.filter((q) => !hvAt(q.e.c)).map((q) => ({ d: q.e.c, q, n: () => [q.cx, q.cy] })),
    ];
    const angC = (t) => {
      let b = null;
      for (const A of pts)
        for (const B of pts) {
          const l = dist(A.d, B.d);
          if (A === B || l < 4 || !axis(A.d, B.d, l)) continue;
          const g = Math.atan2(B.d[1] - A.d[1], B.d[0] - A.d[0]) / D2R,
            tl = dist(A.d, [t.x, t.y]);
          if (tl > 45 || tl < 2) continue;
          const tg = Math.atan2(t.y - A.d[1], t.x - A.d[0]) / D2R,
            df = (a, b) => ((a - b + 540) % 360) - 180;
          for (const ax of [0, 90, 180, 270])
            for (const s of [1, -1]) {
              const w = ax + s * t.v,
                e = Math.abs(df(w, g)),
                in1 = df(tg, ax) * s,
                ex = Math.max(0, -in1, in1 - t.v);
              if (e > 3 || ex > (e < 0.4 ? 40 : Math.min(14, 200 / tl))) continue;
              const c = e * 4 + tl * 0.05 + Math.abs(tl - l) * 0.02 + ex * 0.05 + (A.q ? 0.4 : 0);
              if (!b || c < b.c) b = { A, B, w, g, e, c };
            }
        }
      return b;
    };
    // 그런 각도 글자는 우연히 각이 비슷한 다른 선에 쓰지 않는다
    for (const t of angT) {
      t.own = null;
      if (!t.deg || t.v < 1 || t.v % 90 < 0.01) continue;
      const b = angC(t);
      if (
        b &&
        b.e < 0.5 &&
        !els.some((q) => {
          if (q.e.t !== 'L') return false;
          const g = (((Math.atan2(q.e.b[1] - q.e.a[1], q.e.b[0] - q.e.a[0]) / D2R) % 90) + 90) % 90;
          return (
            [t.v % 90, 90 - (t.v % 90)].some((c) => Math.abs(c - g) < 0.5) &&
            (distToEl([t.x, t.y], q.e) < 9 || (t.v % 90 !== 45 && dist(q.e.a, q.e.b) > 6))
          );
        })
      )
        t.own = b;
    }
    for (const q of els) {
      const e = q.e;
      if (e.t === 'A') {
        const own = (n, v, ax) => {
          const o = {
            i: nv(x0[n.i], x0[n.i], 1, { ax, d: v, k: n.dim ? 2 : V[n.i].k, cen: 1 }),
            d: v,
            dim: 0,
            of: n,
            P: e.c,
          };
          if (!n.dim || reach(ax === 'X' ? 0 : 1, e.c, e.r + 2)) {
            o.tied = 1;
            add((x) => x[o.i] - x[n.i], 0.3, '중심 맞춤', { soft: 1, cn: o });
          }
          return o;
        };
        q.cx = own(X(e.c[0]), e.c[0], 'X');
        q.cy = own(Y(e.c[1]), e.c[1], 'Y');
        const g = q.R ? q.R.r : sgn(e.r);
        q.r = nv(g, g, q.R ? 1 : 20, { ax: 'R', d: e.r, k: q.R ? 2 : 1 });
        const hh = hvAt(e.c);
        if (hh) {
          const hx = X(hh.c[0]),
            hy = Y(hh.c[1]);
          add((x) => x[q.cx.i] - x[hx.i], 0.4, '중심 맞춤', { soft: 1 });
          add((x) => x[q.cy.i] - x[hy.i], 0.4, '중심 맞춤', { soft: 1 });
        }
        if (q.R) add((x) => x[q.r] - q.R.r, q.R.like ? 0.9 : 1.2, q.R.s, { q });
        q.k = 'A';
      } else if (e.t === 'E') {
        q.k = 'E';
        q.cx = X(e.c[0]);
        q.cy = Y(e.c[1]);
        q.ra = nv(e.ra, sgn(e.ra), 1, { ax: 'R', d: e.ra, k: 1 });
        q.rb = nv(e.rb, sgn(e.rb), 1, { ax: 'R', d: e.rb, k: 1 });
        const hh = hvAt(e.c);
        if (hh) {
          const hx = X(hh.c[0]),
            hy = Y(hh.c[1]);
          if (hx !== q.cx) add((x) => x[q.cx.i] - x[hx.i], 0.4, '중심 맞춤', { soft: 1 });
          if (hy !== q.cy) add((x) => x[q.cy.i] - x[hy.i], 0.4, '중심 맞춤', { soft: 1 });
        }
      } else {
        const dx = e.b[0] - e.a[0],
          dy = e.b[1] - e.a[1],
          l = Math.hypot(dx, dy);
        if (Math.abs(dy) <= Math.tan(0.35 * D2R) * Math.abs(dx)) {
          q.k = 'H';
          q.y = Y((e.a[1] + e.b[1]) / 2);
          q.sg = Math.sign(dx);
        } else if (Math.abs(dx) <= Math.tan(0.35 * D2R) * Math.abs(dy)) {
          q.k = 'V';
          q.x = X((e.a[0] + e.b[0]) / 2);
          q.sg = Math.sign(dy);
        } else {
          q.k = 'S';
          const a = mapP(e.a),
            b = mapP(e.b),
            th0 = Math.atan2(dy, dx);
          q.th = nv(th0, th0, 20, { ax: 'A', d: th0, k: 1 });
          const nx0 = -Math.sin(th0),
            ny0 = Math.cos(th0),
            m = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2],
            o = m[0] * nx0 + m[1] * ny0;
          q.o = nv(o, o, 0.05, { ax: 'O', d: o, k: 1 });
          const deg = (((th0 / D2R) % 90) + 90) % 90;
          let sn = null;
          if (Math.abs(deg - 45) < 0.5 && l < 16) sn = 45; // 모따기
          for (const t of angT)
            if (!t.own && Math.hypot(t.x - m[0], t.y - m[1]) < 32) {
              for (const c of [t.v % 90, 90 - (t.v % 90), (t.v / 2) % 90, 90 - ((t.v / 2) % 90)])
                if (
                  Math.abs(deg - c) < (sn === 45 ? 0 : Math.max(0.65, Math.atan(0.06 / l) / D2R)) &&
                  (sn == null || Math.abs(deg - c) < Math.abs(deg - sn))
                )
                  sn = c;
            }
          // 멀리 적혔어도 같은 각으로 그린 선이면 그 각도로 본다 ("2-30°"처럼 여러 곳을 한 번에 지시)
          if (sn == null)
            for (const t of angT.filter((t) => !t.own && (t.deg || t.n)))
              for (const c of [t.v % 90, 90 - (t.v % 90), ...(t.n ? [(t.v / 2) % 90, 90 - ((t.v / 2) % 90)] : [])])
                if (Math.abs(deg - c) < (t.n ? 1.2 : 0.5) && (sn == null || Math.abs(deg - c) < Math.abs(deg - sn)))
                  sn = c;
          if (sn != null) {
            q.sn = sn;
            const tg = th0 + (sn - deg) * D2R;
            add((x) => (x[q.th] - tg) * 20, 1, sn + '°', { q });
          }
        }
      }
    }
    // 어느 선에도 쓰이지 않은 각도 글자: 가까운 비스듬한 선 가운데 3° 안에서 가장 비슷한 것 (비척도 도면), 없으면 알린다
    const angUn = [];
    for (const t of angT) {
      if (!t.deg || t.v < 1) continue;
      const cd = [t.v % 90, 90 - (t.v % 90), (t.v / 2) % 90, 90 - ((t.v / 2) % 90)],
        byS =
          !t.own &&
          els.some(
            (q) =>
              q.k === 'S' &&
              q.sn != null &&
              cd.some((c) => Math.abs(c - q.sn) < 0.01) &&
              (q.sn !== 45 || dist(q.e.a, q.e.b) > 12 || distToEl([t.x, t.y], q.e) < 9),
          );
      if (!byS && t.v % 90 > 0.01) {
        const b = t.own || angC(t);
        if (b) {
          const [ax, ay] = b.A.n(),
            [bx, by] = b.B.n(),
            tg = (b.g + (((b.w - b.g + 540) % 360) - 180)) * D2R;
          add(
            (x) => {
              const d = Math.atan2(x[by.i] - x[ay.i], x[bx.i] - x[ax.i]) - tg;
              return Math.atan2(Math.sin(d), Math.cos(d)) * 20;
            },
            1,
            t.v + '°',
            { cen: 1 },
          );
          (SOL.angC = SOL.angC || []).push(t.v);
          continue;
        }
      }
      if (els.some((q) => q.k === 'S' && q.sn != null && cd.some((c) => Math.abs(c - q.sn) < 0.01)) || t.v % 90 < 0.01)
        continue;
      const b = els
        .filter((q) => q.k === 'S' && q.sn == null)
        .map((q) => {
          const g = (((x0[q.th] / D2R) % 90) + 90) % 90,
            c = cd.slice(0, 2).sort((a, b) => Math.abs(a - g) - Math.abs(b - g))[0];
          return { q, c, e: Math.abs(c - g), g, d: distToEl([t.x, t.y], q.e) };
        })
        .filter((h) => h.e < 3 && h.d < 40)
        .sort((a, b) => a.e - b.e)[0];
      if (b) {
        b.q.sn = b.c;
        const tg = x0[b.q.th] + (b.c - b.g) * D2R;
        pri[b.q.th].p = tg;
        x0[b.q.th] = tg;
        add((x) => (x[b.q.th] - tg) * 20, 1, b.c + '°', { q: b.q });
      } else angUn.push({ s: t.v + '°', p: [t.x, t.y] });
    }
    // 요소 → 직선(점·방향)/원
    const car = (q, x) =>
      q.k === 'E'
        ? { k: 'E', c: [x[q.cx.i], x[q.cy.i]], ra: x[q.ra], rb: x[q.rb] }
        : q.k === 'A'
          ? { k: 'C', c: [x[q.cx.i], x[q.cy.i]], r: x[q.r] }
          : q.k === 'H'
            ? { k: 'L', p: [0, x[q.y.i]], u: [q.sg, 0] }
            : q.k === 'V'
              ? { k: 'L', p: [x[q.x.i], 0], u: [0, q.sg] }
              : {
                  k: 'L',
                  p: [-Math.sin(x[q.th]) * x[q.o], Math.cos(x[q.th]) * x[q.o]],
                  u: [Math.cos(x[q.th]), Math.sin(x[q.th])],
                };
    const tanE = (e, end) => {
      if (e.t === 'L') {
        const l = dist(e.a, e.b);
        return [(e.b[0] - e.a[0]) / l, (e.b[1] - e.a[1]) / l];
      }
      const p = end ? e.b : e.a,
        l = dist(p, e.c) || 1,
        s = e.sw > 0 ? 1 : -1;
      if (e.t === 'E') {
        const u = (p[0] - e.c[0]) / e.ra,
          v = (p[1] - e.c[1]) / e.rb,
          h = Math.hypot(e.ra * v, e.rb * u) || 1;
        return [((-e.ra * v) / h) * s, ((e.rb * u) / h) * s];
      }
      return [(-(p[1] - e.c[1]) / l) * s, ((p[0] - e.c[0]) / l) * s];
    };
    const meet = (A, B, ref) => {
      let c = [];
      if (A.k === 'E' || B.k === 'E') {
        const E = A.k === 'E' ? A : B,
          o = E === A ? B : A;
        if (o.k !== 'L') return ref;
        const sc = (q) => [(q[0] - E.c[0]) / E.ra, (q[1] - E.c[1]) / E.rb],
          p = sc(o.p),
          d = [o.u[0] / E.ra, o.u[1] / E.rb],
          l = Math.hypot(...d),
          r = meet({ k: 'L', p, u: [d[0] / l, d[1] / l] }, { k: 'C', c: [0, 0], r: 1 }, sc(ref));
        return [E.c[0] + r[0] * E.ra, E.c[1] + r[1] * E.rb];
      }
      if (A.k === 'L' && B.k === 'L') {
        const cr = A.u[0] * B.u[1] - A.u[1] * B.u[0];
        if (Math.abs(cr) < 1e-6) return ref;
        const t = ((B.p[0] - A.p[0]) * B.u[1] - (B.p[1] - A.p[1]) * B.u[0]) / cr;
        return [A.p[0] + A.u[0] * t, A.p[1] + A.u[1] * t];
      }
      if (A.k === 'C' && B.k === 'C') {
        const d = dist(A.c, B.c);
        if (d < 1e-6) return ref;
        const u = [(B.c[0] - A.c[0]) / d, (B.c[1] - A.c[1]) / d],
          a = (A.r * A.r - B.r * B.r + d * d) / (2 * d),
          h = Math.sqrt(Math.max(0, A.r * A.r - a * a)),
          m = [A.c[0] + u[0] * a, A.c[1] + u[1] * a];
        c = [
          [m[0] - u[1] * h, m[1] + u[0] * h],
          [m[0] + u[1] * h, m[1] - u[0] * h],
        ];
      } else {
        const L = A.k === 'L' ? A : B,
          Q = A.k === 'L' ? B : A,
          t = (Q.c[0] - L.p[0]) * L.u[0] + (Q.c[1] - L.p[1]) * L.u[1],
          f = [L.p[0] + L.u[0] * t, L.p[1] + L.u[1] * t],
          h = Math.sqrt(Math.max(0, Q.r * Q.r - dist(f, Q.c) ** 2));
        c = [
          [f[0] + L.u[0] * h, f[1] + L.u[1] * h],
          [f[0] - L.u[0] * h, f[1] - L.u[1] * h],
        ];
      }
      return dist(c[0], ref) <= dist(c[1], ref) ? c[0] : c[1];
    };
    for (const q of arcs)
      if (q.same && q.same.cx) {
        add((x) => x[q.cx.i] - x[q.same.cx.i], 0.5, '중심 맞춤', { soft: 1 });
        add((x) => x[q.cy.i] - x[q.same.cy.i], 0.5, '중심 맞춤', { soft: 1 });
      }
    const joints = [];
    lps.forEach((lp, li) => {
      const E = els.filter((z) => z.li === li);
      E.forEach((q, k) => {
        const g = E[(k + 1) % E.length];
        if (g === q) return;
        const P = [(q.e.b[0] + g.e.a[0]) / 2, (q.e.b[1] + g.e.a[1]) / 2];
        const t1 = tanE(q.e, 1),
          t2 = tanE(g.e, 0),
          ang = Math.abs(Math.atan2(t1[0] * t2[1] - t1[1] * t2[0], t1[0] * t2[0] + t1[1] * t2[1])) / D2R;
        const j = { q, g, P, ref: mapP(P), tan: false };
        const Ee = q.k === 'E' ? q : g.k === 'E' ? g : null;
        if (Ee) {
          const L = Ee === q ? g : q;
          if (ang < 9 && (L.k === 'V' || L.k === 'H')) {
            j.tan = true;
            j.ell = { E: Ee, L };
            const v = L.k === 'V',
              cn = v ? Ee.cx : Ee.cy,
              r = v ? Ee.ra : Ee.rb,
              ln = v ? L.x : L.y,
              s = Math.sign(ln.d - cn.d);
            add((x) => (x[ln.i] - x[cn.i]) * s - x[r], 0.5, '접선', { P });
          }
          joints.push(j);
          return;
        }
        if (q.k === 'A' || g.k === 'A') {
          const R0 = rawC(q.e),
            R1 = rawC(g.e);
          if (q.k !== 'A' || g.k !== 'A') {
            const L = q.k === 'A' ? g : q,
              A = q.k === 'A' ? q : g,
              l0 = q.k === 'A' ? R1 : R0,
              n0 = [-l0.u[1], l0.u[0]],
              s0 = (A.e.c[0] - l0.p[0]) * n0[0] + (A.e.c[1] - l0.p[1]) * n0[1];
            if (Math.abs(s0) < 0.06 && A.R)
              add(
                (x) => {
                  const c = car(L, x),
                    a = car(A, x);
                  return (a.c[0] - c.p[0]) * -c.u[1] + (a.c[1] - c.p[1]) * c.u[0];
                },
                0.5,
                '원 중심이 선 위',
                { P },
              );
            if (Math.abs(Math.abs(s0) - A.e.r) < 0.1 && ang < 9) {
              j.tan = true;
              const s = Math.sign(s0);
              add(
                (x) => {
                  const c = car(L, x),
                    a = car(A, x);
                  return ((a.c[0] - c.p[0]) * -c.u[1] + (a.c[1] - c.p[1]) * c.u[0]) * s - a.r;
                },
                0.5,
                '접선',
                { P },
              );
            }
          } else {
            const d = dist(q.e.c, g.e.c),
              ex = Math.abs(d - (q.e.r + g.e.r)) < 0.07,
              inn = Math.abs(d - Math.abs(q.e.r - g.e.r)) < 0.07 && d > 0.2;
            if ((ex || inn) && ang < 9) {
              j.tan = true;
              const s = q.e.r > g.e.r ? 1 : -1;
              add(
                (x) => {
                  const a = car(q, x),
                    b = car(g, x),
                    D = dist(a.c, b.c);
                  return ex ? D - (a.r + b.r) : D - s * (a.r - b.r);
                },
                0.5,
                '접선',
                { P },
              );
            }
          }
        }
        // 꺾인 점에 치수가 닿아 있으면 그 좌표도 맞춘다 / 비스듬한 선은 그림에서 잰 자리를 약하게
        const cv = (z) => z.k === 'V' || z.k === 'H';
        for (const [ax, N, A] of [
          [0, NX, AX],
          [1, NY, AY],
        ]) {
          const triv = ax === 0 ? [q, g].some((z) => z.k === 'V') : [q, g].some((z) => z.k === 'H');
          if (triv && !j.tan) continue;
          let n = N.find((z) => z.only && dist(z.only, P) < 0.3) || null;
          if (!n)
            for (const z of N)
              if (
                z.dim &&
                !z.only &&
                (Math.abs(z.d - P[ax]) < 0.09 ||
                  (Math.abs(z.d - P[ax]) < 0.3 &&
                    !j.tan &&
                    thin.some(
                      (t) =>
                        t.ax === ax &&
                        Math.abs(t.v - z.d) < 0.05 &&
                        Math.min(Math.abs(t.a - P[1 - ax]), Math.abs(t.b - P[1 - ax])) < 2.5,
                    ))) &&
                (!n || Math.abs(z.d - P[ax]) < Math.abs(n.d - P[ax]))
              )
                n = z;
          if (n && holesRaw.some((h) => Math.abs(h.c[ax] - n.d) < 0.03) && Math.abs(n.d - P[ax]) > 0.04) n = null; // 구멍 중심선이 옆을 지나갈 뿐인 점
          // 접점의 좌표가 원호 중심과 같은 자리면 이미 같은 변수
          if (n && !n.multi && !reach(ax, [ax ? P[0] : n.d, ax ? n.d : P[1]])) n = null;
          if (j.tan) {
            const A0 = [q, g].filter((z) => z.k === 'A');
            if (A0.some((z) => Math.abs(z.e.c[ax] - P[ax]) < 0.09) || triv) continue;
          }
          if (j.tan && n) {
            const L = [q, g].find((z) => z.k === (ax ? 'V' : 'H')),
              Q = q.k === 'A' ? q : g;
            if (L) {
              j.at = { ax, n, L };
              add(
                (x) => {
                  const c = L.k === 'H' ? [x[n.i], x[L.y.i]] : [x[L.x.i], x[n.i]];
                  return Math.hypot(c[0] - x[Q.cx.i], c[1] - x[Q.cy.i]) - x[Q.r];
                },
                1,
                '점 위치',
                { P, ax },
              );
              continue;
            }
          }
          if (n) j['n' + ax] = n;
          const tgt = A.at(P[ax]).v;
          const pos = (x) => {
            const a = car(q, x),
              b = car(g, x);
            if (!j.tan) return meet(a, b, j.ref)[ax];
            const Q = a.k === 'C' ? a : b,
              o = a.k === 'C' ? b : a;
            if (o.k === 'L') {
              const t = (Q.c[0] - o.p[0]) * o.u[0] + (Q.c[1] - o.p[1]) * o.u[1];
              return o.p[ax] + o.u[ax] * t;
            }
            const D = dist(a.c, b.c) || 1,
              big = a.r >= b.r ? a : b,
              sm = big === a ? b : a,
              ex = D > big.r;
            return big.c[ax] + ((sm.c[ax] - big.c[ax]) / D) * big.r;
          };
          if (n) add((x) => pos(x) - x[n.i], 1, '점 위치', { P, ax });
          else if (q.k === 'S' || g.k === 'S' || !j.tan) add((x) => pos(x) - tgt, 0.004, null);
        }
        joints.push(j);
      });
    });
    // 원호의 맨 왼쪽·오른쪽·위·아래에 닿은 치수
    for (const q of els) {
      if (q.k !== 'A' && q.k !== 'E') continue;
      const e = q.e,
        El = q.k === 'E',
        a0 = El
          ? Math.atan2((e.a[1] - e.c[1]) / e.rb, (e.a[0] - e.c[0]) / e.ra)
          : Math.atan2(e.a[1] - e.c[1], e.a[0] - e.c[0]);
      const on = (a) => {
        let d = (a - a0) * Math.sign(e.sw);
        d = ((d % (2 * PI)) + 2 * PI) % (2 * PI);
        return d < Math.abs(e.sw) + 0.12 || d > 2 * PI - 0.12;
      };
      for (const [ax, N, an, s] of [
        [0, NX, 0, 1],
        [0, NX, PI, -1],
        [1, NY, PI / 2, 1],
        [1, NY, -PI / 2, -1],
      ]) {
        if (!on(an)) continue;
        const v = e.c[ax] + s * (El ? (ax ? e.rb : e.ra) : e.r),
          rv = El ? (ax ? q.rb : q.ra) : q.r,
          n = N.filter((z) => z.dim && Math.abs(z.d - v) < 0.09).sort(
            (a, b) => Math.abs(a.d - v) - Math.abs(b.d - v),
          )[0];
        if (!n || !reach(ax, ax ? [e.c[0], v] : [v, e.c[1]])) continue;
        const cn = ax ? q.cy : q.cx;
        add((x) => x[cn.i] + s * x[rv] - x[n.i], 1, '원호 끝', { q });
      }
    }
    // 둥글린 모서리: 치수가 두 직선이 만나는 (그려지지 않은) 꼭짓점에 닿은 경우
    for (const q of arcs) {
      const a = joints.find((j) => j.g === q),
        b = joints.find((j) => j.q === q);
      if (!a || !b || !a.tan || !b.tan || a.q.k === 'A' || b.g.k === 'A' || (a.q.k !== 'S' && b.g.k !== 'S')) continue;
      const l0 = rawC(a.q.e),
        l1 = rawC(b.g.e),
        P = meet(l0, l1, a.P);
      if (dist(P, q.e.c) > q.e.r * 3) continue;
      for (const [ax, N, tv] of [
        [0, NX, 'V'],
        [1, NY, 'H'],
      ]) {
        const n = N.filter((z) => z.dim && Math.abs(z.d - P[ax]) < 0.12).sort(
          (a, b) => Math.abs(a.d - P[ax]) - Math.abs(b.d - P[ax]),
        )[0];
        if (!n || a.q.k === tv || b.g.k === tv || !reach(ax, P)) continue;
        add((x) => meet(car(a.q, x), car(b.g, x), P)[ax] - x[n.i], 0.3, '점 위치', { P, ax, soft: 1 });
      }
    }
    // C 모따기: 가리키는 45° 선의 가로 길이
    const sl = els.filter((q) => q.k === 'S');
    const cD = cTag
      .map((t) => {
        const h = sl.map((q) => ({ q, d: distToEl(t.p, q.e) })).sort((a, b) => a.d - b.d)[0];
        return h && h.d < 0.5 ? { t, q: h.q } : null;
      })
      .filter(Boolean);
    SOL.un.push(...cTag.filter((t) => !cD.some((h) => h.t === t)).map((t) => ({ s: t.s, p: t.p })));
    {
      const u = new Set(ld.map((l) => l.ti).concat(dm.filter((d) => d.s).map((d) => d.ti))),
        MH = DR.minH(rt.texts);
      rt.texts.forEach((t, i) => {
        const x = (t.x - X0) / PT,
          y = (Y1 - t.y) / PT;
        if (
          u.has(i) ||
          t.h < MH ||
          t.h > MH * 1.8 ||
          /^0\.?$/.test(t.s) ||
          (/^\d$/.test(t.s) &&
            rt.texts.some((o) => /^-/.test(o.s) && Math.abs(o.y - t.y) < t.h && o.x > t.x && o.x - t.x < t.h * 4)) ||
          t.y > secTop ||
          x < -30 ||
          x > Wd + 30 ||
          y < -30 ||
          y > Hd + 30 ||
          !/\d/.test(t.s) ||
          angT.some((a) => Math.hypot(a.x - x, a.y - y) < 0.5)
        )
          return;
        SOL.un.push({ s: t.s, p: [x, y], h: t.h, a: t.a, i });
      });
    }
    const cL = (q) => {
      let a = joints.find((j) => j.g === q),
        b = joints.find((j) => j.q === q);
      for (let g = 0; g < 2 && a && a.q.k === 'A'; g++) a = joints.find((j) => j.g === a.q);
      for (let g = 0; g < 2 && b && b.g.k === 'A'; g++) b = joints.find((j) => j.q === b.g);
      if (!a || !b) return null;
      const A = a.q,
        B = b.g;
      if (!((A.k === 'H' && B.k === 'V') || (A.k === 'V' && B.k === 'H'))) return null;
      const h = A.k === 'H' ? A : B,
        v = h === A ? B : A,
        l = rawC(q.e);
      return (
        Math.abs(((v.e.a[0] + v.e.b[0]) / 2 - l.p[0]) * -l.u[1] + ((h.e.a[1] + h.e.b[1]) / 2 - l.p[1]) * l.u[0]) *
        Math.SQRT2
      );
    };
    const cs = new Map();
    for (const h of cD) if (!cs.has(h.q)) cs.set(h.q, h.t);
    for (const h of cD)
      if (h.t.n > 1) {
        const L0 = dist(h.q.e.a, h.q.e.b);
        sl.filter(
          (q) =>
            !cs.has(q) &&
            (Math.abs(dist(q.e.a, q.e.b) - L0) < 0.15 ||
              (cL(q) != null && cL(h.q) != null && Math.abs(cL(q) - cL(h.q)) < 0.12)),
        )
          .slice(0, h.t.n - 1)
          .forEach((q) => cs.set(q, h.t));
        // 개수가 모자라면 조금 다른 크기로 그려진 모따기도 같은 지시로 본다 (비척도 도면)
        let k = h.t.n - [...cs.values()].filter((t) => t === h.t).length;
        for (const q of sl
          .filter(
            (q) =>
              !cs.has(q) &&
              !cD.some((z) => z.q === q) &&
              cL(q) != null &&
              Math.abs(((((x0[q.th] / D2R) % 90) + 90) % 90) - 45) < 0.6 &&
              Math.abs(cL(q) - h.t.c) < Math.min(2, h.t.c * 0.35),
          )
          .sort((a, b) => Math.abs(cL(a) - h.t.c) - Math.abs(cL(b) - h.t.c)))
          if (k-- > 0) cs.set(q, h.t);
      }
    for (const [q, t] of cs) {
      const j0 = joints.find((j) => j.g === q),
        j1 = joints.find((j) => j.q === q);
      if (!j0 || !j1) continue;
      if (j0.tan || j1.tan) {
        // 끝이 둥글려진 모따기: 양옆 직선이 만나는 꼭짓점에서 잰다
        let a = j0,
          b = j1;
        for (let g = 0; g < 2 && a && a.q.k === 'A'; g++) a = joints.find((j) => j.g === a.q);
        for (let g = 0; g < 2 && b && b.g.k === 'A'; g++) b = joints.find((j) => j.q === b.g);
        if (!a || !b) continue;
        const A = a.q,
          B = b.g;
        if (!((A.k === 'H' && B.k === 'V') || (A.k === 'V' && B.k === 'H'))) continue;
        const h = A.k === 'H' ? A : B,
          v = A.k === 'V' ? A : B;
        const K0 = [(v.e.a[0] + v.e.b[0]) / 2, (h.e.a[1] + h.e.b[1]) / 2],
          l0 = rawC(q.e),
          d0 = (K0[0] - l0.p[0]) * -l0.u[1] + (K0[1] - l0.p[1]) * l0.u[0],
          s0 = Math.sign(d0);
        if (Math.abs(Math.abs(d0) * Math.SQRT2 - t.c) > 1.6) continue;
        add(
          (x) => {
            const c = car(q, x);
            return ((x[v.x.i] - c.p[0]) * -c.u[1] + (x[h.y.i] - c.p[1]) * c.u[0]) * s0 * Math.SQRT2 - t.c;
          },
          1,
          t.s,
          { q },
        );
        continue;
      }
      const s = Math.sign(q.e.b[0] - q.e.a[0]);
      add(
        (x) => {
          const c = car(q, x);
          return (meet(c, car(j1.g, x), j1.ref)[0] - meet(car(j0.q, x), c, j0.ref)[0]) * s - t.c;
        },
        1,
        t.s,
        { q },
      );
    }
    // 비스듬한 폭 치수: 마주 보는 두 화살표 → 나란한 두 비스듬한 선 사이 거리
    const cens = [
      ...holesRaw.map((h) => {
        const a = X(h.c[0]),
          b = Y(h.c[1]);
        return { d: h.c, hole: 1, at: (x) => [x[a.i], x[b.i]] };
      }),
      ...arcs.map((q) => ({ d: q.e.c, q, at: (x) => [x[q.cx.i], x[q.cy.i]] })),
    ];
    // 비스듬한 선이 구멍 중심을 지나거나, 그 선에 접하는 원호의 중심과 구멍을 잇는 축이 선과 나란한 경우
    for (const q of sl)
      for (const h of cens.filter((c) => c.hole)) {
        const c0 = rawC(q.e),
          off = (p, o) => (p[0] - o[0]) * -c0.u[1] + (p[1] - o[1]) * c0.u[0];
        if (dist(q.e.a, q.e.b) < 4) continue;
        if (Math.abs(off(h.d, c0.p)) < 0.06)
          add(
            (x) => {
              const c = car(q, x),
                p = h.at(x);
              return (p[0] - c.p[0]) * -c.u[1] + (p[1] - c.p[1]) * c.u[0];
            },
            0.5,
            '중심 맞춤',
            { soft: 1 },
          );
        for (const j of joints) {
          if (!j.tan || (j.q !== q && j.g !== q)) continue;
          const A = j.q === q ? j.g : j.q;
          if (A.k !== 'A' || dist(A.e.c, h.d) < 3 || Math.abs(off(A.e.c, h.d)) > 0.06) continue;
          add(
            (x) => {
              const c = car(q, x),
                p = h.at(x);
              return (x[A.cx.i] - p[0]) * -c.u[1] + (x[A.cy.i] - p[1]) * c.u[0];
            },
            0.5,
            '중심 맞춤',
            { soft: 1 },
          );
        }
      }
    // 원호가 중심 바로 위·아래·옆에서 끝나는 경우
    for (const j of joints)
      if (!j.tan)
        for (const A of [j.q, j.g])
          if (A.k === 'A')
            for (const ax of [0, 1])
              if (Math.abs(j.P[ax] - A.e.c[ax]) < 0.04 && (ax ? A.cy : A.cx).tied !== 1) {
                const c = ax ? A.cy : A.cx;
                add(
                  (x) => meet(car(j.q, x), car(j.g, x), j.ref)[ax] - x[c.i],
                  j.q.k === 'S' || j.g.k === 'S' ? 0.08 : 0.3,
                  '중심 맞춤',
                  { soft: 1 },
                );
              }
    const usedSl = new Set();
    {
      const A = tm
        .filter((t) => t.k === 'A' && Math.abs(t.d[0]) > 0.05 && Math.abs(t.d[1]) > 0.05)
        .map((t) => ({ p: [(t.p[0] - X0) / PT, (Y1 - t.p[1]) / PT], d: [t.d[0], -t.d[1]] }));
      for (let i = 0; i < A.length; i++)
        for (let j = i + 1; j < A.length; j++) {
          const a = A[i],
            b = A[j],
            v = [b.p[0] - a.p[0], b.p[1] - a.p[1]],
            l = Math.hypot(...v);
          if (
            l < 2 ||
            (a.d[0] * b.d[0] + a.d[1] * b.d[1]) / Math.hypot(...a.d) / Math.hypot(...b.d) > -0.998 ||
            Math.abs(v[0] * a.d[1] - v[1] * a.d[0]) / l > 0.03
          )
            continue;
          const m = [(a.p[0] + b.p[0]) / 2, (a.p[1] + b.p[1]) / 2];
          const tx = rt.texts
            .map((t, i) => ({ t, i, v: DR.num(t.s), d: Math.hypot((t.x - X0) / PT - m[0], (Y1 - t.y) / PT - m[1]) }))
            .filter(
              (q) =>
                q.v > 0 &&
                q.t.h >= DR.minH(rt.texts) &&
                !/[RCM°]/.test(q.t.s) &&
                q.d < l / 2 + 3 &&
                Math.abs(q.v / l - 1) < 0.12,
            )
            .sort((p, q) => p.d - q.d)[0];
          if (!tx) continue;
          const on = (p) =>
              els
                .filter((q) => q.k === 'S')
                .map((q) => {
                  const c = rawC(q.e);
                  return {
                    q,
                    a: Math.abs(c.u[0] * v[0] + c.u[1] * v[1]) / l,
                    d: Math.abs((p[0] - c.p[0]) * -c.u[1] + (p[1] - c.p[1]) * c.u[0]),
                  };
                })
                .filter((z) => z.a < 0.04 && z.d < 0.4)
                .sort((x, y) => x.d - y.d)[0],
            s1 = on(a.p),
            s2 = on(b.p);
          usedSl.add(tx.i);
          if (!s1 || !s2 || s1.q === s2.q) {
            // 선이 아니라 원 중심 사이의 거리
            const pj = (p) => cens.filter((c) => Math.abs((c.d[0] - p[0]) * v[0] + (c.d[1] - p[1]) * v[1]) / l < 0.2),
              h = pj(a.p)
                .flatMap((c) =>
                  pj(b.p).map((e) => ({
                    c,
                    e,
                    k: Math.abs((e.d[0] - c.d[0]) * v[1] - (e.d[1] - c.d[1]) * v[0]) / l,
                    z: Math.hypot(c.d[0] - a.p[0], c.d[1] - a.p[1]),
                  })),
                )
                .filter((h) => h.k < 0.15)
                .sort((p, q) => p.z - q.z)[0];
            if (h) add((x) => dist(h.c.at(x), h.e.at(x)) - tx.v, 1, '치수 ' + tx.t.s, { P: m });
            continue;
          }
          const c0 = rawC(s1.q.e),
            sg = Math.sign((b.p[0] - c0.p[0]) * -c0.u[1] + (b.p[1] - c0.p[1]) * c0.u[0]);
          add(
            (x) => {
              const c = car(s1.q, x),
                e = car(s2.q, x);
              return ((e.p[0] - c.p[0]) * -c.u[1] + (e.p[1] - c.p[1]) * c.u[0]) * sg - tx.v;
            },
            1,
            '치수 ' + tx.t.s,
            { q: s1.q },
          );
        }
    }
    const HV = holesRaw.map((h) => ({ x: X(h.c[0]), y: Y(h.c[1]), h }));
    const solve = (x, o) => DR.lsq(x, C, pri, o),
      detOf = () =>
        DR.freedom(
          S.x,
          C.filter((c) => !c.off),
          pri,
        );
    let S;
    const N1 = (o) => els.some((q) => q.k === 'A' && dist(q.e.c, o.P) > 0.3 && [q.cx, q.cy].some((z) => z.of === o.of));
    // 치수로 정해지지 않은 값은 0.5 격자에 맞추고 다시 푼다
    // 치수에 묶이지 않은 자리가 치수로 정해진 자리와 0.8mm 안이면 같은 자리로 본다 (비척도로 조금 어긋나게 그린 도면)
    // 끝까지 안 맞는 조건은 가장 크게 어긋난 것부터 하나씩 빼고 다시 푼다. 다 빠진 뒤에는 되돌려도 맞는지 확인한다
    const settle = () => {
      for (let g = 0; g < 14; g++) {
        let b = -1,
          v = 0;
        C.forEach((c, k) => {
          if (!c.t || c.off) return;
          const r = Math.abs(c.f(S.x));
          if (r > 0.02 && r / c.w > v) {
            v = r / c.w;
            b = k;
          }
        });
        if (b < 0) break;
        C[b].off = 1;
        S = solve(S.x, { iter: 12, l1: 12 });
      }
      C.forEach((c) => {
        if (c.off && Math.abs(c.f(S.x)) < 0.01) c.off = 0;
      });
    };
    // 두 가지 방식으로 풀어 어긋난 조건이 더 적은 쪽을 쓴다 (한 방식이 엉뚱한 해에 갇히는 것을 막는다)
    const best = (x) => {
      let B = null;
      for (const l1 of [25, 8]) {
        C.forEach((c) => (c.off = 0));
        S = solve(x, { iter: 25, l1 });
        settle();
        const k = C.reduce((s, c) => s + (c.t && Math.abs(c.f(S.x)) > 0.02 ? c.w : 0), 0);
        if (!B || k < B.k - 1e-9) B = { k, S, off: C.map((c) => c.off) };
      }
      S = B.S;
      C.forEach((c, i) => (c.off = B.off[i]));
    };
    best(x0);
    let det0 = detOf();
    const mg = [];
    for (const [N, ax] of [
      [NX, 'X'],
      [NY, 'Y'],
    ])
      for (const n of N) {
        if (det0[n.i] < 0.02) continue;
        const hv = (z) => holesRaw.some((h) => Math.abs(h.c[ax === 'X' ? 0 : 1] - z.d) < 0.09);
        const c = N.filter((z) => z !== n && det0[z.i] < 0.001 && Math.abs(z.d - n.d) < (hv(z) ? 0.8 : 0.3)).sort(
          (a, b) => Math.abs(a.d - n.d) - Math.abs(b.d - n.d),
        )[0];
        if (c && els.some((q) => q.k === 'A' && (q.cx.of === n || q.cy.of === n))) mg.push({ n, c, ax });
      }
    // 중심이 치수로 정해진 자리 위에 그려져 있는데 달리 정해지지 않으면 그 자리로 본다
    const own1 = [];
    for (const q of els)
      if (q.k === 'A')
        for (const o of [q.cx, q.cy])
          if (o.of && !o.tied && Math.abs(o.d - o.of.d) < 0.05 && det0[o.i] > 0.02 && det0[o.of.i] < 0.001)
            own1.push([o, o.of]);
    // 폭 치수만 있고 위치가 없으면 구멍 중심선에 대칭인 것으로 본다
    for (const [N, ax, E] of [
      [NX, 'X', eH],
      [NY, 'Y', eV],
    ])
      for (const e of E) {
        const f = (v) =>
            N.filter((z) => Math.abs(z.d - v) < 0.09).sort((a, b) => Math.abs(a.d - v) - Math.abs(b.d - v))[0],
          a = f(e.a),
          b = f(e.b);
        if (!a || !b || a === b || det0[a.i] < 0.02 || det0[b.i] < 0.02) continue;
        const h = holesRaw.map((h) => h.c[ax === 'X' ? 0 : 1]).find((v) => Math.abs((a.d + b.d) / 2 - v) < 0.4);
        if (h == null) continue;
        const c = f(h);
        if (c && !mg.some((g) => g.sy === e)) mg.push({ sy: e, a, b, c, ax });
      }
    for (const g of mg) if (g.sy) add((x) => (x[g.a.i] + x[g.b.i]) / 2 - x[g.c.i], 0.5, '중심 맞춤', { soft: 1 });
    for (const g of mg)
      if (!g.sy) {
        add((x) => x[g.n.i] - x[g.c.i], 0.5, '중심 맞춤', { soft: 1 });
      }
    if (mg.length) S = solve(S.x, { iter: 20, l1: 20 });
    {
      const bad = () => C.reduce((s, c) => s + (c.t && !c.off && Math.abs(c.f(S.x)) > 0.02 ? 1 : 0), 0);
      let k0 = bad();
      for (const [o, n] of own1) {
        const S0 = S;
        C.push({ f: (x) => x[o.i] - x[n.i], w: 0.5, t: '중심 맞춤', soft: 1, hard: true });
        S = solve(S.x, { iter: 12, l1: 12 });
        if (bad() > k0) {
          C.pop();
          S = S0;
        } else if (!n.dim) o.guess = 1;
      }
    }
    let det = detOf();
    V.forEach((v, i) => {
      if (det[i] > 0.02 && (v.ax === 'X' || v.ax === 'Y' || v.ax === 'R')) {
        pri[i].p = sgn(v.ax === 'R' ? v.d : S.x[i]);
        if (v.ax === 'R') pri[i].w = 100;
      }
    });
    best(S.x);
    // 그래도 0.5 격자에서 조금 벗어난 미정 좌표는 하나씩 못 박고 다시 푼다 (서로 이어진 미정 좌표들이 조금씩 나눠 갖지 않게)
    for (let g = 0; g < 6; g++) {
      const d1 = detOf(),
        off = V.map((v, i) => ({ i, d: d1[i], r: Math.abs(S.x[i] - Math.round(S.x[i] * 2) / 2) }))
          .filter(
            (q) => q.d > 0.02 && (V[q.i].ax === 'X' || V[q.i].ax === 'Y') && !V[q.i].cen && q.r > 0.0005 && q.r < 0.12,
          )
          .sort((a, b) => b.d - a.d)[0];
      if (!off) break;
      const t = Math.round(S.x[off.i] * 2) / 2;
      C.push({ f: (x) => x[off.i] - t, w: 1, t: null });
      S = solve(S.x, { iter: 20, l1: 12 });
    }
    SOL.usedTi = [
      ...usedSl,
      ...rt.texts
        .map((t, i) => (angT.some((a) => Math.hypot(a.x - (t.x - X0) / PT, a.y - (Y1 - t.y) / PT) < 0.3) ? i : -1))
        .filter((i) => i >= 0),
    ];
    // 치수 없이 '다른 원과 같은 줄'이라는 것만으로 정해진 중심은 사람에게 확인받는다
    {
      const d2 = DR.freedom(
        S.x,
        C.filter((c) => !c.off && !(c.cn && !c.cn.of.dim)),
        pri,
      );
      for (const q of els)
        if (q.k === 'A' && !q.der)
          for (const o of [q.cx, q.cy]) if (det[o.i] < 0.02 && d2[o.i] > 0.02 && N1(o)) o.guess = 1;
    }
    SOL.x = S.x;
    SOL.V = V;
    SOL.det = det;
    SOL.C = C;
    SOL.els = els;
    // 치수가 가리키는 중심과 0.3mm 안으로 어긋나면 치수끼리 안 맞는 것 (크게 어긋나면 처음부터 다른 자리)
    for (const c of C)
      if (c.cn && c.cn.of.dim) {
        const r = c.f(S.x);
        const o = c.cn.of,
          own =
            els.some(
              (q) => q.x === o || q.y === o || (q.k === 'A' && [q.cx, q.cy].some((z) => z !== c.cn && z.of === o)),
            ) || holesRaw.some((h) => [0, 1].some((k) => Math.abs(h.c[k] - o.d) < 0.09));
        if (Math.abs(r) > 0.02 && (Math.abs(r) < 0.3 || !own)) SOL.conf.push({ t: '원 중심 치수', r, P: c.cn.P });
      }
    C.forEach((c, k) => {
      if (c.t && !c.soft && Math.abs(c.f(S.x)) > 0.03)
        SOL.conf.push({
          t: c.t,
          r: c.f(S.x),
          P: c.P || (c.q ? [(c.q.e.a[0] + c.q.e.b[0]) / 2, (c.q.e.a[1] + c.q.e.b[1]) / 2] : null),
          e: c.e,
          ax: c.ax,
        });
    });
    // 치수대로 그린 도면이면 그림에서 잰 자리도 믿을 수 있으므로, 치수와 다르게 그린 곳이 있을 때만 묻는다
    if ([...eH, ...eV].some((e) => Math.abs(e.b - e.a - e.val) > 0.3))
      for (const q of els)
        if (q.k === 'S' && !q.der && (det[q.o] > 0.02 || det[q.th] > 0.02))
          ask.push({
            t: '비스듬한 선',
            x: (q.e.a[0] + q.e.b[0]) / 2,
            y: (q.e.a[1] + q.e.b[1]) / 2,
            v: '각도 ' + ((((S.x[q.th] / D2R) % 90) + 90) % 90).toFixed(1) + '°',
          });
    V.forEach((v, i) => {
      if (det[i] > 0.02 && !v.cen && (v.ax === 'X' || v.ax === 'Y')) {
        const u = els.filter(
          (q) => (q.cx && (q.cx.i === i || q.cy.i === i)) || (q.x && q.x.i === i) || (q.y && q.y.i === i),
        );
        if (u.length)
          ask.push({
            t: v.ax === 'X' ? '가로 위치' : '세로 위치',
            x: u[0].e.a[0],
            y: u[0].e.a[1],
            v: v.ax + Math.round(S.x[i] * 1000) / 1000,
          });
      }
      if (v.cen) {
        const q = els.find((q) => q.cx && (q.cx.i === i || q.cy.i === i)),
          o = q && (q.cx.i === i ? q.cx : q.cy);
        if (o && o.guess && !q.der && !ask.some((a) => a.li === q.li && a.t === '원호 중심'))
          ask.push({
            t: '원호 중심',
            x: S.x[q.cx.i],
            y: S.x[q.cy.i],
            v: v.ax + Math.round(S.x[i] * 1000) / 1000,
            li: q.li,
          });
      }
      if (det[i] > 0.02 && v.cen) {
        const q = els.find((q) => q.cx && (q.cx.i === i || q.cy.i === i));
        if (q && !q.der && !ask.some((a) => a.li === q.li && a.t === '원호 중심'))
          ask.push({
            t: '원호 중심',
            x: v.ax === 'X' ? S.x[i] : q.e.c[0],
            y: v.ax === 'Y' ? S.x[i] : q.e.c[1],
            v: v.ax + Math.round(S.x[i] * 1000) / 1000,
            li: q.li,
          });
      }
      if (det[i] > 0.02 && v.ax === 'R') {
        const q = els.find((q) => q.r === i && !q.der);
        if (q && !ask.some((a) => a.r === S.x[i] && a.t === '라운드 크기'))
          ask.push({
            t: '라운드 크기',
            x: (q.e.a[0] + q.e.b[0]) / 2,
            y: (q.e.a[1] + q.e.b[1]) / 2,
            v: 'R' + Math.round(S.x[i] * 1000) / 1000,
            r: S.x[i],
          });
      }
    });
    SOL.un.push(...angUn);
    // 붙이지 못한 글자라도 그 값이 결과 형상에 그대로 있으면 문제없다
    SOL.un = SOL.un.filter(({ s, i }) => {
      if (usedSl.has(i)) return false;
      const q = /^(?:\d-)?S?R(\d+(?:\.\d+)?)$/.exec(s),
        d = /^(?:\d-)?∅(\d+(?:\.\d+)?)$/.exec(s),
        c = /^(?:\d-)?C(\d+(?:\.\d+)?)$/.exec(s),
        g = /^(?:\d?-)?(\d+(?:\.\d+)?)°?$/.exec(s);
      if (q) return !arcs.some((a) => Math.abs(S.x[a.r] - q[1]) < 0.02);
      if (d)
        return (
          !holes.some((h) => Math.abs(h.d - d[1]) < 0.02) && !arcs.some((a) => Math.abs(S.x[a.r] * 2 - d[1]) < 0.02)
        );
      if (c)
        return !joints.some((j) => {
          const k = joints.find((k) => k.g === j.q);
          return (
            k &&
            j.q.k === 'S' &&
            Math.abs(
              Math.abs(meet(car(j.q, S.x), car(j.g, S.x), j.ref)[0] - meet(car(k.q, S.x), car(j.q, S.x), k.ref)[0]) -
                c[1],
            ) < 0.02
          );
        });
      if (g && /°/.test(s) && (SOL.angC || []).includes(+g[1])) return false;
      if (g && (/°/.test(s) || +g[1] >= 10))
        return !els.some((e) => {
          if (e.k !== 'S') return false;
          const a = (((S.x[e.th] / D2R) % 90) + 90) % 90,
            v = +g[1];
          return [v % 90, 90 - (v % 90), (v / 2) % 90, 90 - ((v / 2) % 90)].some((t) => Math.abs(t - a) < 0.05);
        });
      return true;
    });
    const byLp = lps.map((_, li) => els.filter((z) => z.li === li).map((q) => car(q, S.x)));
    const J = lps.map((lp, li) => {
      const E = els.filter((z) => z.li === li);
      return E.map((q, k) => {
        const j = joints.find((j) => j.q === q);
        if (!j) return q.e.b;
        const a = car(q, S.x),
          b = car(j.g, S.x);
        if (j.ell) {
          const { E, L } = j.ell;
          return L.k === 'V' ? [S.x[L.x.i], S.x[E.cy.i]] : [S.x[E.cx.i], S.x[L.y.i]];
        }
        if (!j.tan) return meet(a, b, j.ref);
        if (j.at) {
          const v = S.x[j.at.n.i];
          return j.at.ax ? [S.x[j.at.L.x.i], v] : [v, S.x[j.at.L.y.i]];
        }
        const Q = a.k === 'C' ? a : b,
          o = a.k === 'C' ? b : a;
        if (o.k === 'L') {
          const t = (Q.c[0] - o.p[0]) * o.u[0] + (Q.c[1] - o.p[1]) * o.u[1];
          return [o.p[0] + o.u[0] * t, o.p[1] + o.u[1] * t];
        }
        const D = dist(a.c, b.c) || 1,
          big = a.r >= b.r ? a : b,
          sm = big === a ? b : a,
          ex = dist(j.q.e.c, j.g.e.c) > Math.max(j.q.e.r, j.g.e.r);
        return [big.c[0] + ((sm.c[0] - big.c[0]) / D) * big.r, big.c[1] + ((sm.c[1] - big.c[1]) / D) * big.r];
      });
    });
    return { car: byLp, J, holes: HV.map((h) => ({ x: S.x[h.x.i], y: S.x[h.y.i], h: h.h })) };
  }
  const rawC = (e) => {
    if (e.t === 'A') return { k: 'C', c: e.c, r: e.r };
    const l = dist(e.a, e.b) || 1;
    return { k: 'L', p: e.a, u: [(e.b[0] - e.a[0]) / l, (e.b[1] - e.a[1]) / l] };
  };
  const rawLoops = [...bossLoops, ...pockets.map((p) => p.lp)].map(tidy),
    SV = solveAll(rawLoops);
  SV.holes.forEach((h) => {
    const o = holes.find((o) => Math.hypot(o.dx - h.h.c[0], o.dy - h.h.c[1]) < 0.5);
    const g5 = (v) =>
      Math.abs(v - Math.round(v * 2) / 2) < 0.05 ? Math.round(v * 2) / 2 : Math.round(v * 1000) / 1000;
    if (o) {
      o.x = g5(h.x);
      o.y = g5(h.y);
    }
  });
  let fk = 0;
  // 화면 표시용 (종이 좌표)
  const readView = () => {
    const P = (q) => [X0 + q[0] * PT, Y1 - q[1] * PT];
    return {
      pt: P,
      labels: DR.labels(rt.texts, dm, ld, SOL.usedTi),
      paths: [
        ...rawLoops.map((lp, i) => ({
          kind: i < bossLoops.length ? 'boss' : 'pocket',
          pts: lp.flatMap((e) => sampleEl(e, 0.5)).map(P),
        })),
        ...holesRaw.map((h) => ({
          kind: 'hole',
          pts: Array.from({ length: 41 }, (_, k) =>
            P([h.c[0] + h.r * Math.cos((k * PI) / 20), h.c[1] + h.r * Math.sin((k * PI) / 20)]),
          ),
        })),
      ],
    };
  };
  function finalize() {
    const li = fk++,
      lp = rawLoops[li],
      car = SV.car[li],
      J = SV.J[li].map((q) => [R9(Math.round(q[0] * 1e4) / 1e4), R9(Math.round(q[1] * 1e4) / 1e4)]),
      n = lp.length;
    const pr = [];
    for (let i = 0; i < n; i++) {
      const a = J[(i - 1 + n) % n],
        b = J[i],
        e = lp[i];
      if (dist(a, b) < 1e-7) continue;
      if (e.t === 'L') {
        pr.push(['L', a, b]);
        continue;
      }
      if (e.t === 'E') {
        const C = car[i],
          on = (q) => {
            const u = (q[0] - C.c[0]) / C.ra,
              v = (q[1] - C.c[1]) / C.rb,
              h = Math.hypot(u, v) || 1;
            q[0] = R9(C.c[0] + (C.ra * u) / h);
            q[1] = R9(C.c[1] + (C.rb * v) / h);
          };
        on(a);
        on(b);
        pr.push(['E', C.c.map(R9), [R9(C.c[0] + C.ra), R9(C.c[1])], [R9(C.c[0]), R9(C.c[1] + C.rb)], a, b, e.d]);
        continue;
      }
      const C = car[i],
        ch = dist(a, b),
        r =
          Math.abs(ch / 2 - C.r) < 0.1 && e.sw != null && Math.abs(Math.abs(e.sw) - PI) < 3 * D2R
            ? ch / 2 + 1e-12
            : Math.max(C.r, ch / 2 + 1e-9),
        /* 반원(평행한 두 선 사이)은 두 끝점 가운데가 중심 */ m = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2],
        nn = [-(b[1] - a[1]) / ch, (b[0] - a[0]) / ch],
        h = Math.sqrt(Math.max(0, r * r - (ch * ch) / 4));
      const c1 = [m[0] + nn[0] * h, m[1] + nn[1] * h],
        c2 = [m[0] - nn[0] * h, m[1] - nn[1] * h];
      let c = dist(c1, C.c) <= dist(c2, C.c) ? c1 : c2;
      // 중심이 거의 그대로이면 원래 중심 유지(반지름은 끝점에 맞춤)
      if (Math.abs(dist(C.c, a) - dist(C.c, b)) < 1e-9) c = C.c;
      // 원래 원호가 180°를 넘는지와 같은 쪽 중심을 고름 (반대 중심이면 원호가 뒤집힘)
      if (e.sw != null) {
        const big = Math.abs(e.sw) > PI,
          bigOf = (cc) => {
            let s = Math.atan2(b[1] - cc[1], b[0] - cc[0]) - Math.atan2(a[1] - cc[1], a[0] - cc[0]);
            if (e.d > 0 && s <= 0) s += 2 * PI;
            if (e.d < 0 && s >= 0) s -= 2 * PI;
            return Math.abs(s) > PI;
          };
        if (bigOf(c) !== big) {
          const o = dist(c, c1) < dist(c, c2) ? c2 : c1;
          if (bigOf(o) === big) c = o;
        }
      }
      pr.push(['A', [R9(c[0]), R9(c[1])], a, b, e.d]);
    }
    // 원호 끝점은 중심에서 같은 거리여야 함: 반올림 뒤 끝점을 다시 맞춤
    for (const p of pr)
      if (p[0] === 'A' && Math.abs(dist(p[1], p[2]) - dist(p[1], p[3])) > 1e-7) {
        const r = dist(p[1], p[2]),
          a = Math.atan2(p[3][1] - p[1][1], p[3][0] - p[1][0]);
        p[3][0] = R9(p[1][0] + r * Math.cos(a));
        p[3][1] = R9(p[1][1] + r * Math.sin(a));
      }
    return pr;
  }
  const loopsPr = bossLoops.map(finalize).filter((p) => p.length >= 2);
  const minXp = (pr) => Math.min(...samplePrims(pr, 5).map((q) => q[0]));
  loopsPr.sort((a, b) => minXp(a) - minXp(b));
  // 진입 Y: 주 보스 왼쪽 세로 직선 위 (Y15가 그 안이면 15)
  let entryY = 15;
  if (loopsPr.length) {
    entryY = autoEntryY(loopsPr[0], 15);
    if (entryY !== 15)
      notes.push(
        `외곽 진입 Y${entryY}: 주 보스 왼쪽 변이 Y15에서 곧은 직선이 아니어서(공구 반지름 5 여유) 가장 긴 왼쪽 직선의 가운데`,
      );
  }
  const prog = String(no || 1)
    .padStart(4, '0')
    .slice(-4);
  const oVal = depthVal(oDepth, -1);
  pockets.sort((a, b) => a.depth - b.depth); // 얕은 포켓 먼저, 그 안의 깊은 단은 뒤에
  const pk = pockets.map((p) => {
    if (p.nested) notes.push(`포켓 안의 더 깊은 단 (깊이 ${p.depth})`);
    return { depth: p.depth, prims: finalize(p.lp) };
  });
  if (pockets.length && !Object.keys(faceZs).length) notes.push('포켓 깊이: 단면을 읽지 못해 외곽 깊이와 같게 가정');
  notes.unshift(`${srcName} ${no}번 도면 — 적힌 치수 ${RD.used}개를 읽어 좌표를 계산한 형상`);
  notes.push(
    `소재 ${SW}×${SH}×${T}, 외곽 깊이 ${oVal}${pk.length ? ', 포켓 깊이 ' + pk.map((p) => p.depth).join(',') : ''}, 보스 고리 ${loopsPr.length}개, 드릴 ${holes.length}개`,
  );
  if (!loopsPr.length && !pk.length)
    throw new Error('보스·포켓 윤곽을 찾지 못했습니다' + (warn.length ? ' (' + warn.join(' / ') + ')' : ''));
  return {
    prj: {
      name: `${no}번 과제`,
      prog,
      source: `${srcName} ${no}번 도면 (자동 해석)`,
      stock: { w: SW, h: SH, t: T },
      outer: loopsPr.length ? { depth: oVal, entryY, prims: loopsPr[0], extra: loopsPr.slice(1) } : null,
      pockets: pk,
      holes: holes.map((h) => ({ x: h.x, y: h.y, d: h.d })),
      notes: notes.concat(warn.map((w) => '확인: ' + w)),
    },
    warn,
    ask,
    read: RD,
    sol: SOL,
    view: readView(),
  };
}
