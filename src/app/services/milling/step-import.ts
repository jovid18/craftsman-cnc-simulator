// @ts-nocheck 기존 HTML의 판독 계산을 그대로 옮긴 파일이다. 결과는 tests/run.py 채점으로 확인한다
import { autoEntryY, dist, pEnd, PI, polyArea, pStart, samplePrims } from './geometry';
import { cross3, dot3 } from './gl-view';
// SolidWorks 등에서 저장한 STEP(AP203/AP214)의 B-rep을 읽어 가공면(위)·보스·포켓·드릴을 찾는다.
export function parseSTEP(text) {
  const ents = new Map();
  let i = text.indexOf('DATA;');
  if (i < 0) throw new Error('STEP 파일이 아닙니다 (DATA; 없음)');
  i += 5;
  let unit = 1;
  if (/SI_UNIT\s*\(\s*\$\s*,\s*\.METRE\.\s*\)/.test(text) && !/\.MILLI\.\s*,\s*\.METRE\./.test(text)) unit = 1000;
  else if (/CONVERSION_BASED_UNIT\s*\(\s*'INCH'/i.test(text)) unit = 25.4;
  const n = text.length;
  let st = i,
    q = false;
  const stmts = [];
  for (; i < n; i++) {
    const c = text[i];
    if (c === "'") {
      q = !q;
      continue;
    }
    if (!q && c === ';') {
      stmts.push(text.slice(st, i));
      st = i + 1;
    }
  }
  function parseArgs(s, p) {
    const out = [];
    p++;
    for (;;) {
      while (p < s.length && /[\s,]/.test(s[p])) p++;
      const c = s[p];
      if (c === ')' || c === undefined) return [out, p + 1];
      if (c === '(') {
        const r = parseArgs(s, p);
        out.push(r[0]);
        p = r[1];
      } else if (c === "'") {
        let j = p + 1,
          v = '';
        for (; j < s.length;) {
          if (s[j] === "'" && s[j + 1] === "'") {
            v += "'";
            j += 2;
            continue;
          }
          if (s[j] === "'") break;
          v += s[j++];
        }
        out.push(v);
        p = j + 1;
      } else if (c === '#') {
        const m = /^#(\d+)/.exec(s.slice(p, p + 14));
        out.push({ r: +m[1] });
        p += m[0].length;
      } else if (c === '.') {
        const j = s.indexOf('.', p + 1);
        const v = s.slice(p + 1, j);
        out.push(v === 'T' ? true : v === 'F' ? false : v);
        p = j + 1;
      } else if (c === '$' || c === '*') {
        out.push(null);
        p++;
      } else if (/[A-Z_]/.test(c)) {
        const m = /^[A-Z0-9_]+/.exec(s.slice(p, p + 80));
        p += m[0].length;
        while (/\s/.test(s[p])) p++;
        const r = parseArgs(s, p);
        out.push(r[0].length === 1 ? r[0][0] : r[0]);
        p = r[1];
      } else {
        const m = /^[-+0-9.Ee]+/.exec(s.slice(p, p + 40));
        if (!m) {
          p++;
          continue;
        }
        out.push(+m[0]);
        p += m[0].length;
      }
    }
  }
  for (const raw of stmts) {
    const s = raw.trim();
    const m = /^#(\d+)\s*=\s*/.exec(s);
    if (!m) continue;
    const r = s.slice(m[0].length);
    try {
      if (r[0] === '(') {
        const parts = {};
        let p = 1;
        for (;;) {
          while (p < r.length && /\s/.test(r[p])) p++;
          if (r[p] === ')' || p >= r.length) break;
          const nm = /^[A-Z0-9_]+/.exec(r.slice(p, p + 80));
          if (!nm) break;
          p += nm[0].length;
          while (/\s/.test(r[p])) p++;
          const a = parseArgs(r, p);
          parts[nm[0]] = a[0];
          p = a[1];
        }
        ents.set(+m[1], { t: 'COMPLEX', parts });
      } else {
        const nm = /^[A-Z0-9_]+/.exec(r);
        if (!nm) continue;
        let p = nm[0].length;
        while (/\s/.test(r[p])) p++;
        ents.set(+m[1], { t: nm[0], a: parseArgs(r, p)[0] });
      }
    } catch (e) {}
  }
  return { ents, unit };
}
export function stepTopo(S) {
  const E = (r) => S.ents.get(r.r),
    U = S.unit;
  const pt = (r) => E(r).a[1].map((v) => v * U),
    dirv = (r) => {
      const d = E(r).a[1];
      const l = Math.hypot(...d) || 1;
      return d.map((v) => v / l);
    };
  const ax2 = (r) => {
    const a = E(r).a;
    return { o: pt(a[1]), z: a[2] ? dirv(a[2]) : [0, 0, 1], x: a[3] ? dirv(a[3]) : [1, 0, 0] };
  };
  const curveOf = (r) => {
    let e = E(r);
    let sense = true;
    for (let k = 0; k < 5 && e; k++) {
      if (e.t === 'SURFACE_CURVE' || e.t === 'SEAM_CURVE') {
        r = e.a[1];
        e = E(r);
        continue;
      }
      if (e.t === 'TRIMMED_CURVE') {
        sense = sense === (e.a[4] !== false);
        r = e.a[1];
        e = E(r);
        continue;
      }
      break;
    }
    if (!e) return { k: '?' };
    if (e.t === 'LINE') return { k: 'L' };
    if (e.t === 'CIRCLE') return { k: 'C', ax: ax2(e.a[1]), r: e.a[2] * U, sense };
    if (e.t === 'ELLIPSE') return { k: 'E', ax: ax2(e.a[1]), a: e.a[2] * U, b: e.a[3] * U, sense };
    if (e.t === 'B_SPLINE_CURVE_WITH_KNOTS' || e.t === 'COMPLEX') {
      const P = e.t === 'COMPLEX' ? e.parts : { B_SPLINE_CURVE: e.a.slice(1), B_SPLINE_CURVE_WITH_KNOTS: e.a.slice(6) };
      const bs = P.B_SPLINE_CURVE,
        kn = P.B_SPLINE_CURVE_WITH_KNOTS;
      if (!bs || !kn) return { k: '?', t: e.t };
      const knots = [];
      kn[0].forEach((m, j) => {
        for (let z = 0; z < m; z++) knots.push(kn[1][j]);
      });
      const cps = bs[1].map(pt);
      const w = P.RATIONAL_B_SPLINE_CURVE
        ? Array.isArray(P.RATIONAL_B_SPLINE_CURVE[0])
          ? P.RATIONAL_B_SPLINE_CURVE[0]
          : P.RATIONAL_B_SPLINE_CURVE
        : cps.map(() => 1);
      return { k: 'S', deg: bs[0], cps, knots, w, sense };
    }
    return { k: '?', t: e.t };
  };
  const faces = [];
  for (const [id, e] of S.ents) {
    if (e.t !== 'ADVANCED_FACE' && e.t !== 'FACE_SURFACE') continue;
    const a = e.a;
    const sf = E(a[2]);
    if (!sf) continue;
    const f = { id, type: sf.t, loops: [] };
    if (sf.t === 'PLANE') {
      const x = ax2(sf.a[1]);
      f.n = a[3] !== false ? x.z : x.z.map((v) => -v);
      f.o = x.o;
    }
    for (const b of a[1]) {
      const lp = E(E(b).a[1]);
      if (!lp || lp.t !== 'EDGE_LOOP') continue;
      f.loops.push(
        lp.a[1].map((oref) => {
          const oe = E(oref);
          const o = oe.a[4] !== false;
          const ec = E(oe.a[3]);
          const v1 = pt(E(ec.a[1]).a[1]),
            v2 = pt(E(ec.a[2]).a[1]);
          return {
            s: o ? v1 : v2,
            e: o ? v2 : v1,
            closed: ec.a[1].r === ec.a[2].r,
            fwd: (ec.a[4] !== false) === o,
            cv: curveOf(ec.a[3]),
          };
        }),
      );
    }
    faces.push(f);
  }
  return faces;
}
function nurbsAt(c, u) {
  const p = c.deg,
    U = c.knots,
    n = c.cps.length - 1;
  let k = n;
  for (let j = p; j <= n; j++)
    if (u >= U[j] && u < U[j + 1]) {
      k = j;
      break;
    }
  const d = [];
  for (let j = 0; j <= p; j++) {
    const ci = k - p + j,
      w = c.w[ci],
      P = c.cps[ci];
    d.push([P[0] * w, P[1] * w, P[2] * w, w]);
  }
  for (let r = 1; r <= p; r++)
    for (let j = p; j >= r; j--) {
      const ii = k - p + j,
        den = U[ii + p - r + 1] - U[ii],
        al = den ? (u - U[ii]) / den : 0;
      for (let z = 0; z < 4; z++) d[j][z] = (1 - al) * d[j - 1][z] + al * d[j][z];
    }
  const h = d[p];
  return [h[0] / h[3], h[1] / h[3], h[2] / h[3]];
}
// 2D 점들로 타원 맞추기 (A x² + B xy + C y² + D x + E y = 1 최소제곱) → {c,a,b,rot,res}
function fitEllipse(pts) {
  const mx = pts.reduce((s, p) => s + p[0], 0) / pts.length,
    my = pts.reduce((s, p) => s + p[1], 0) / pts.length;
  const sc = Math.max(...pts.map((p) => Math.hypot(p[0] - mx, p[1] - my))) || 1;
  const M = Array.from({ length: 5 }, () => new Array(6).fill(0));
  for (const p of pts) {
    const x = (p[0] - mx) / sc,
      y = (p[1] - my) / sc,
      r = [x * x, x * y, y * y, x, y];
    for (let a = 0; a < 5; a++) {
      for (let b = 0; b < 5; b++) M[a][b] += r[a] * r[b];
      M[a][5] += r[a];
    }
  }
  for (let c = 0; c < 5; c++) {
    let p = c;
    for (let r = c + 1; r < 5; r++) if (Math.abs(M[r][c]) > Math.abs(M[p][c])) p = r;
    [M[c], M[p]] = [M[p], M[c]];
    if (Math.abs(M[c][c]) < 1e-15) return null;
    for (let r = 0; r < 5; r++)
      if (r !== c) {
        const f = M[r][c] / M[c][c];
        for (let k = c; k < 6; k++) M[r][k] -= f * M[c][k];
      }
  }
  const [A, B, C, D, E] = M.map((r, k) => r[5] / r[k]);
  const det = 4 * A * C - B * B;
  if (det <= 0) return null;
  const x0 = (B * E - 2 * C * D) / det,
    y0 = (B * D - 2 * A * E) / det,
    F = 1 - (A * x0 * x0 + B * x0 * y0 + C * y0 * y0 + D * x0 + E * y0);
  const th = 0.5 * Math.atan2(B, A - C),
    ct = Math.cos(th),
    s = Math.sin(th),
    a1 = A * ct * ct + B * ct * s + C * s * s,
    c1 = A * s * s - B * ct * s + C * ct * ct;
  if (F / a1 <= 0 || F / c1 <= 0) return null;
  let ra = Math.sqrt(F / a1) * sc,
    rb = Math.sqrt(F / c1) * sc,
    rot = th;
  if (rb > ra) {
    [ra, rb] = [rb, ra];
    rot += PI / 2;
  }
  const c = [x0 * sc + mx, y0 * sc + my],
    cr = Math.cos(rot),
    sr = Math.sin(rot);
  let res = 0;
  for (const p of pts) {
    const x = p[0] - c[0],
      y = p[1] - c[1];
    res = Math.max(res, Math.abs(Math.hypot((x * cr + y * sr) / ra, (-x * sr + y * cr) / rb) - 1) * rb);
  }
  return { c, a: ra, b: rb, rot, res };
}
const AXES = [
    [1, 0, 0],
    [-1, 0, 0],
    [0, 1, 0],
    [0, -1, 0],
    [0, 0, 1],
    [0, 0, -1],
  ],
  AXN = { '+X': 0, '-X': 1, '+Y': 2, '-Y': 3, '+Z': 4, '-Z': 5 };
export function stepToProject(faces, name, set) {
  const warn = [],
    notes = [],
    R9 = (v) => Math.round(v * 1e9) / 1e9;
  const allV = [];
  faces.forEach((f) => f.loops.forEach((l) => l.forEach((e) => allV.push(e.s, e.e))));
  if (!allV.length) throw new Error('모델에서 면을 찾지 못했습니다 (솔리드가 들어 있는 STEP인지 확인)');
  const planar = faces.filter((f) => f.n);
  let d = null;
  if (set.face && set.face !== 'auto') d = AXES[AXN[set.face]];
  else {
    // 맨 위 면을 뺀, 그 방향을 보는 평면(가공 바닥)의 넓이 합이 가장 큰 쪽 (옆 벽은 좁아서 작음). 같으면 +Z 우선
    const fArea = (f) => {
      const ar = f.loops
        .map((l) => {
          let s = [0, 0, 0];
          for (const e of l) {
            const c = cross3(e.s, e.e);
            s = [s[0] + c[0], s[1] + c[1], s[2] + c[2]];
          }
          return Math.abs(dot3(s, f.n)) / 2;
        })
        .sort((a, b) => b - a);
      return ar[0] - ar.slice(1).reduce((x, y) => x + y, 0);
    };
    // + 그 방향 평면들의 곡선 모서리 수(머시닝 형상은 R·원호가 많고, 범용밀링 쪽은 직선뿐 — 관통 드릴 원은 양쪽에 같이 있음)
    const curved = (f) => f.loops.reduce((s, l) => s + l.filter((e) => e.cv.k !== 'L').length, 0);
    let best = -1;
    for (const ax of [AXES[4], AXES[5], AXES[2], AXES[3], AXES[0], AXES[1]]) {
      const top = Math.max(...allV.map((p) => dot3(p, ax)));
      const fs = planar.filter((f) => dot3(f.n, ax) > 0.9999);
      const sc =
        (fs.reduce((s, f) => s + curved(f), 0) * 1e4 +
          fs.filter((f) => dot3(f.o, ax) < top - 1e-4).reduce((s, f) => s + fArea(f), 0)) *
        (ax === AXES[4] ? 1.05 : 1);
      if (sc > best + 1e-6) {
        best = sc;
        d = ax;
      }
    }
  }
  if (!d) throw new Error('가공면 방향을 정하지 못했습니다');
  let u = Math.abs(d[0]) > 0.5 ? [0, 1, 0] : [1, 0, 0],
    v = cross3(d, u);
  for (let k = 0; k < (((((+set.rot || 0) / 90) | 0) % 4) + 4) % 4; k++) {
    const t = u;
    u = v;
    v = t.map((x) => -x);
  }
  const Z = (p) => dot3(p, d),
    us = allV.map((p) => dot3(p, u)),
    vs = allV.map((p) => dot3(p, v)),
    zs = allV.map(Z);
  const ou = Math.min(...us),
    ov = Math.min(...vs),
    top = Math.max(...zs),
    bot = Math.min(...zs);
  const W = R9(Math.max(...us) - ou),
    H = R9(Math.max(...vs) - ov),
    T = R9(top - bot);
  const p2 = (p) => [R9(dot3(p, u) - ou), R9(dot3(p, v) - ov)];
  const fName = Object.keys(AXN).find((k) => AXES[AXN[k]] === d);
  notes.push(
    `모델 ${name}: 가공면 ${fName}${!set.face || set.face === 'auto' ? ' (자동)' : ''}, 회전 ${+set.rot || 0}°, 소재 ${W}×${H}×${T}`,
  );
  function loopPrims(lp) {
    const out = [];
    for (const e of lp) {
      const a = p2(e.s),
        b = p2(e.e),
        cv = e.cv;
      if (cv.k === 'L') {
        if (dist(a, b) > 1e-7) out.push(['L', a, b]);
        continue;
      }
      if (cv.k === 'C' || cv.k === 'E') {
        const along = dot3(cv.ax.z, d);
        if (Math.abs(along) < 0.9999)
          throw new Error('가공면에 기울어진 원호가 있습니다 (모따기·구배 벽은 지원하지 않음)');
        const dir = (along > 0 ? 1 : -1) * (e.fwd === cv.sense ? 1 : -1),
          c = p2(cv.ax.o),
          full = e.closed || dist(a, b) < 1e-7,
          m = [R9(2 * c[0] - a[0]), R9(2 * c[1] - a[1])];
        if (cv.k === 'C') {
          if (full) out.push(['A', c, a, m, dir], ['A', c, m, a, dir]);
          else out.push(['A', c, a, b, dir]);
        } else {
          const xa = cv.ax.x,
            ya = cross3(cv.ax.z, xa),
            mj = p2(cv.ax.o.map((q, k) => q + cv.a * xa[k])),
            mn = p2(cv.ax.o.map((q, k) => q + cv.b * ya[k]));
          if (full) out.push(['E', c, mj, mn, a, m, dir], ['E', c, mj, mn, m, a, dir]);
          else out.push(['E', c, mj, mn, a, b, dir]);
        }
        continue;
      }
      if (cv.k === 'S') {
        const K = cv.knots,
          u0 = K[cv.deg],
          u1 = K[K.length - 1 - cv.deg],
          N = 64,
          pts = [];
        for (let k = 0; k <= N; k++) pts.push(p2(nurbsAt(cv, u0 + ((u1 - u0) * k) / N)));
        if (dist(pts[0], a) > dist(pts[N], a)) pts.reverse();
        const el = fitEllipse(pts);
        if (el && el.res < 1e-4 && el.a < 1000) {
          const cr = Math.cos(el.rot),
            sr = Math.sin(el.rot),
            c = [R9(el.c[0]), R9(el.c[1])];
          const on = (t) => [
            R9(c[0] + el.a * Math.cos(t) * cr - el.b * Math.sin(t) * sr),
            R9(c[1] + el.a * Math.cos(t) * sr + el.b * Math.sin(t) * cr),
          ];
          const par = (q) =>
            Math.atan2(
              (-(q[0] - c[0]) * sr + (q[1] - c[1]) * cr) / el.b,
              ((q[0] - c[0]) * cr + (q[1] - c[1]) * sr) / el.a,
            );
          const t0 = par(a),
            t1 = par(b),
            tm = par(pts[N >> 1]),
            ccwSw = (((t1 - t0) % (2 * PI)) + 2 * PI) % (2 * PI) || 2 * PI,
            ccwM = (((tm - t0) % (2 * PI)) + 2 * PI) % (2 * PI);
          out.push(['E', c, on(0), on(PI / 2), on(t0), on(t1), ccwM < ccwSw ? 1 : -1]);
        } else {
          pts[0] = a;
          pts[N] = b;
          for (let k = 0; k < N; k++) out.push(['L', pts[k], pts[k + 1]]);
          warn.push(`타원이 아닌 스플라인 곡선을 직선 ${N}개로 근사`);
        }
        continue;
      }
      throw new Error(`지원하지 않는 곡선(${cv.t || cv.k})이 있습니다`);
    }
    // 타원 끝점을 타원 위로 맞추며 생긴 아주 작은 틈은 이웃 직선 끝을 옮겨 메움
    for (let k = 0; k < out.length; k++) {
      const pr = out[k],
        nx = out[(k + 1) % out.length],
        ep = pEnd(pr),
        sp = pStart(nx),
        g = dist(ep, sp);
      if (g > 0 && g < 1e-3) {
        if (nx[0] === 'L') nx[1] = ep.slice();
        else if (pr[0] === 'L') pr[2] = sp.slice();
      }
    }
    return out;
  }
  const lpArea = (pr) => Math.abs(polyArea(samplePrims(pr, 2)));
  const facing = planar.filter((f) => dot3(f.n, d) > 0.9999),
    lev = (f) => R9(Z(f.o) - top);
  const tops = facing.filter((f) => Math.abs(lev(f)) < 1e-4);
  if (!tops.length) throw new Error('가공면(맨 위 평면)을 찾지 못했습니다');
  const isCircle = (lp) =>
    lp.every((e) => e.cv.k === 'C' && dist(e.cv.ax.o, lp[0].cv.ax.o) < 1e-6 && Math.abs(e.cv.r - lp[0].cv.r) < 1e-6);
  const vKey = (p) => {
    const q = p2(p);
    return Math.round(q[0] * 1e3) + ',' + Math.round(q[1] * 1e3);
  };
  const floors = facing
    .filter((f) => lev(f) < -1e-4)
    .map((f) => {
      const s = new Set();
      f.loops.forEach((l) =>
        l.forEach((e) => {
          s.add(vKey(e.s));
          s.add(vKey(e.e));
        }),
      );
      return { f, lv: lev(f), pts: s };
    });
  function floorDepth(lp, what) {
    const ks = new Set();
    lp.forEach((e) => {
      ks.add(vKey(e.s));
      ks.add(vKey(e.e));
    });
    const hit = floors
      .map((fl) => ({ lv: fl.lv, n: [...ks].filter((k) => fl.pts.has(k)).length }))
      .filter((h) => h.n >= Math.min(2, ks.size));
    if (!hit.length) {
      warn.push(`${what}: 바닥면을 찾지 못함 (벽이 수직이 아님?) — 건너뜀`);
      return null;
    }
    const lvs = [...new Set(hit.map((h) => h.lv))].sort((a, b) => b - a);
    if (lvs.length > 1)
      warn.push(
        `${what}: 바닥 높이가 여러 개 (${lvs.map((x) => -x).join(', ')}) — 가장 얕은 ${-lvs[0]} 사용 (단이 진 형상은 지원하지 않음)`,
      );
    return R9(-lvs[0]);
  }
  const holes = [],
    pockets = [],
    used = new Set();
  let outer = null;
  const addHole = (lp, where) => {
    const c = p2(lp[0].cv.ax.o),
      dd = R9(2 * lp[0].cv.r);
    if (holes.some((h) => Math.hypot(h.x - c[0], h.y - c[1]) < 1e-3)) return;
    holes.push({ x: c[0], y: c[1], d: dd });
    if (Math.abs(dd - set.t3.d) > 0.01)
      warn.push(`${where} 구멍 Ø${dd} — 드릴 T${String(set.t3.no).padStart(2, '0')} Ø${set.t3.d}로 가공 (지름 다름)`);
  };
  const tf = tops
    .slice()
    .sort((a, b) => b.loops.reduce((s, l) => s + l.length, 0) - a.loops.reduce((s, l) => s + l.length, 0))[0];
  if (tops.length > 1)
    warn.push(`맨 위 평면이 ${tops.length}개로 나뉘어 있음 — 하나만 보스로 사용 (떨어진 섬은 지원하지 않음)`);
  const tl = tf.loops
    .map((lp) => {
      const pr = loopPrims(lp);
      return { lp, pr, ar: lpArea(pr) };
    })
    .sort((a, b) => b.ar - a.ar);
  if (Math.abs(tl[0].ar - W * H) > 1e-3 * W * H) {
    const dp = floorDepth(tl[0].lp, '외곽');
    if (dp != null) {
      outer = { depth: dp, entryY: autoEntryY(tl[0].pr, +set.entryY || 15), prims: tl[0].pr };
      used.add(dp);
    }
  }
  tl.slice(1).forEach((x) => {
    if (isCircle(x.lp) && 2 * x.lp[0].cv.r <= 12) {
      addHole(x.lp, '윗면');
      return;
    }
    const dp = floorDepth(x.lp, `포켓 ${pockets.length + 1}`);
    if (dp != null) {
      pockets.push({ depth: dp, prims: x.pr });
      used.add(dp);
    }
  });
  for (const fl of floors)
    for (const lp of fl.f.loops) if (isCircle(lp) && 2 * lp[0].cv.r <= 12) addHole(lp, `깊이 ${-fl.lv} 바닥`);
  const other = [...new Set(floors.map((f) => f.lv))].filter((l) => !used.has(R9(-l)) && l > -T + 1e-4);
  if (other.length)
    warn.push(
      `가공면 쪽에 형상으로 쓰이지 않은 바닥 높이 ${other.map((x) => R9(-x)).join(', ')} — 지원하지 않는 형상(단이 진 포켓·섬 등)이 있는지 확인`,
    );
  if (!outer && !pockets.length)
    throw new Error('외곽·포켓을 찾지 못했습니다 (가공 설정에서 가공면 방향을 바꿔 보세요)');
  const prog = String(set.prog || (/(\d+)/.exec(name) || [])[1] || '1')
    .replace(/\D/g, '')
    .padStart(4, '0')
    .slice(-4);
  return {
    prj: {
      name: name.replace(/\.(step|stp|sldprt)$/i, '').replace(/_MCT$/, ''),
      prog,
      source: '모델 ' + name,
      stock: { w: W, h: H, t: T },
      outer,
      pockets,
      holes,
      notes: notes.concat(warn.map((w) => '경고: ' + w)),
    },
    warn,
  };
}
