// @ts-nocheck 기존 HTML의 판독 계산을 그대로 옮긴 파일이다. 결과는 tests/run.py 채점으로 확인한다
import { GLYPHS } from './glyphs';
const D = Math.PI / 180,
  hyp = Math.hypot;
const bbox = (ps) => {
  let a = 1e9,
    b = 1e9,
    c = -1e9,
    d = -1e9;
  for (const p of ps) {
    if (p[0] < a) a = p[0];
    if (p[1] < b) b = p[1];
    if (p[0] > c) c = p[0];
    if (p[1] > d) d = p[1];
  }
  return [a, b, c, d];
};
const sample = (strokes, step) => {
  const o = [];
  for (const s of strokes)
    for (let k = 0; k + 1 < s.length; k++) {
      const a = s[k],
        b = s[k + 1],
        m = Math.max(1, Math.ceil(hyp(b[0] - a[0], b[1] - a[1]) / step));
      for (let t = k ? 1 : 0; t <= m; t++) o.push([a[0] + ((b[0] - a[0]) * t) / m, a[1] + ((b[1] - a[1]) * t) / m]);
    }
  return o;
};
const segD = (p, a, b) => {
  const dx = b[0] - a[0],
    dy = b[1] - a[1],
    l = dx * dx + dy * dy;
  let t = l ? ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / l : 0;
  t = t < 0 ? 0 : t > 1 ? 1 : t;
  return hyp(p[0] - a[0] - t * dx, p[1] - a[1] - t * dy);
};
const cross = (a, b, c, d) => {
  const o = (p, q, r) => (q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0]);
  return o(a, b, c) * o(a, b, d) <= 0 && o(c, d, a) * o(c, d, b) <= 0;
};
const touch = (A, B) => {
  for (let i = 0; i + 1 < A.length; i++)
    for (let j = 0; j + 1 < B.length; j++) {
      const a = A[i],
        b = A[i + 1],
        c = B[j],
        d = B[j + 1];
      if (
        cross(a, b, c, d) ||
        segD(a, c, d) < 0.15 ||
        segD(b, c, d) < 0.15 ||
        segD(c, a, b) < 0.15 ||
        segD(d, a, b) < 0.15
      )
        return true;
    }
  return false;
};
// 원 + 빗금 = ∅ 는 원과 선의 조합으로 따로 판정
GLYPHS.X = [
  [
    [0, 0],
    [0.66, 1],
  ],
  [
    [0.66, 0],
    [0, 1],
  ],
];
const TPL = Object.entries(GLYPHS).map(([ch, ss]) => {
  const b = bbox(ss.flat());
  return { ch, pts: sample(ss, 0.05), w: b[2] - b[0] };
});
// 평균이나 최대 거리가 한도를 넘으면 맞는 글자가 아니므로 거기서 멈추고 null
const AVG_LIMIT = 0.06,
  MAX_LIMIT = 0.2;
const avgMin = (A, B) => {
  let s = 0,
    mx = 0;
  for (const a of A) {
    let m = 9;
    for (const b of B) {
      const d = (a[0] - b[0]) ** 2 + (a[1] - b[1]) ** 2;
      if (d < m) m = d;
    }
    m = Math.sqrt(m);
    s += m;
    if (m > mx) mx = m;
    if (mx > MAX_LIMIT || s / A.length > AVG_LIMIT) return null;
  }
  return [s / A.length, mx];
};
function rot(ps, c, s) {
  return ps.map((p) => [p[0] * c + p[1] * s, -p[0] * s + p[1] * c]);
}
// 화면 좌표(y 아래로). th = 글자가 진행하는 방향의 각도(라디안, 화면 좌표)
function match(pts, th) {
  const r = rot(pts, Math.cos(th), Math.sin(th)),
    b = bbox(r),
    h = b[3] - b[1],
    w = b[2] - b[0];
  if (h < 1.5) return [];
  const q = r.map((p) => [(p[0] - b[0]) / h, (p[1] - b[1]) / h]),
    out = [];
  for (const t of TPL) {
    if (Math.abs(w / h - t.w) > 0.17) continue;
    const there = avgMin(q, t.pts),
      back = there && avgMin(t.pts, q);
    if (!back) continue;
    const [m1, x1] = there,
      [m2, x2] = back;
    out.push({ ch: t.ch, e: m1 + m2 + 0.15 * (x1 + x2), h });
  }
  return out;
}
// 글자를 지나가는 중심선·숨은선 조각 (한 줄로 늘어선 짧은 직선들): 글자 획으로 보지 않는다
function dashes(items) {
  const g = {},
    out = new Set();
  for (const i of items) {
    if (i.f || i.p.length !== 2) continue;
    const [a, b] = i.p;
    for (const ax of [0, 1])
      if (Math.abs(a[ax] - b[ax]) < 0.03 && Math.abs(a[1 - ax] - b[1 - ax]) > 0.3)
        (g[ax + '|' + i.w + '|' + Math.round((a[ax] + b[ax]) * 5)] =
          g[ax + '|' + i.w + '|' + Math.round((a[ax] + b[ax]) * 5)] || []).push({
          i,
          a: Math.min(a[1 - ax], b[1 - ax]),
          b: Math.max(a[1 - ax], b[1 - ax]),
        });
  }
  for (const l of Object.values(g)) {
    l.sort((p, q) => p.a - q.a);
    let run = [];
    const end = () => {
      if (run.length >= 4 && run[run.length - 1].b - run[0].a > 30 && run.some((r) => r.b - r.a > 8))
        run.forEach((r) => out.add(r.i));
      run = [];
    };
    for (const s of l) {
      const p = run[run.length - 1];
      if (p && (s.a - p.b > 6 || s.a - p.b < 0.4)) end();
      run.push(s);
    }
    end();
  }
  return out;
}
function components(items, W, H, maxS) {
  const DS = dashes(items),
    it = items
      .filter(
        (i) => !i.f && !DS.has(i) && i.p.length > 1 && i.p.some((q) => hyp(q[0] - i.p[0][0], q[1] - i.p[0][1]) > 0.05),
      )
      .map((i) => ({ p: i.p, w: i.w, b: bbox(i.p) }))
      .filter((i) => Math.max(i.b[2] - i.b[0], i.b[3] - i.b[1]) < maxS);
  const par = it.map((_, i) => i),
    F = (i) => {
      while (par[i] !== i) i = par[i] = par[par[i]];
      return i;
    };
  const ord = it.map((_, i) => i).sort((a, b) => it[a].b[0] - it[b].b[0]);
  for (let u = 0; u < ord.length; u++)
    for (let v = u + 1; v < ord.length; v++) {
      const a = it[ord[u]],
        b = it[ord[v]];
      if (b.b[0] > a.b[2] + 0.2) break;
      if (Math.abs(a.w - b.w) > 1e-3 || a.b[1] > b.b[3] + 0.2 || b.b[1] > a.b[3] + 0.2) continue;
      if (touch(a.p, b.p)) par[F(ord[u])] = F(ord[v]);
    }
  const g = {};
  it.forEach((s, i) => (g[F(i)] = g[F(i)] || []).push(s));
  return Object.values(g).map((ss) => {
    const st = ss.map((s) => s.p),
      b = bbox(st.flat());
    return { st, w: ss[0].w, b, c: [(b[0] + b[2]) / 2, (b[1] + b[3]) / 2], s: Math.max(b[2] - b[0], b[3] - b[1]) };
  });
}
// ∅: 닫힌 원 + 원을 가로지르는 선
function diaOf(c) {
  const cl = c.st.filter((s) => s.length > 8 && hyp(s[0][0] - s[s.length - 1][0], s[0][1] - s[s.length - 1][1]) < 0.3),
    ln = c.st.filter((s) => s.length === 2);
  if (cl.length < 1 || ln.length < 1) return null;
  const b = bbox(cl[0]),
    w = b[2] - b[0],
    h = b[3] - b[1];
  if (Math.max(w, h) / Math.min(w, h) > 1.25) return null;
  const l = ln[0],
    L = hyp(l[0][0] - l[1][0], l[0][1] - l[1][1]);
  if (L < w || L > w * 2.3) return null;
  return {
    L,
    d: (w + h) / 2,
    ang: Math.atan2(l[1][1] - l[0][1], l[1][0] - l[0][0]),
    c: [(b[0] + b[2]) / 2, (b[1] + b[3]) / 2],
  };
}
// 맞닿아 한 덩어리가 된 이웃 글자("25", "6°"): 획을 두 묶음으로 나눠 양쪽 다 글자가 되는 경우를 찾는다
// 획 묶음마다 한 번만 비교한다
const known = new WeakMap();
const hyps = (st) => {
  if (known.has(st)) return known.get(st);
  const pts = sample(st, 0.35),
    o = [];
  for (let a = -90; a <= 85; a += 5) for (const m of match(pts, a * D)) o.push({ ...m, a });
  known.set(st, o);
  return o;
};
function unglue(c) {
  const n = c.st.length;
  if (n < 2 || n > 6 || c.s < 5) return null;
  const part = (st) => {
    const b = bbox(st.flat());
    return { st, w: c.w, b, c: [(b[0] + b[2]) / 2, (b[1] + b[3]) / 2], s: Math.max(b[2] - b[0], b[3] - b[1]) };
  };
  let bs = null;
  for (let m = 1; m < 1 << (n - 1); m++) {
    const A = part(c.st.filter((_, i) => !((m >> i) & 1))),
      B = part(c.st.filter((_, i) => (m >> i) & 1)),
      plus = (p) =>
        p.st.length === 2 &&
        p.st.every((q) => q.length === 2) &&
        (([a, b], [c, d]) => {
          const u = [b[0] - a[0], b[1] - a[1]],
            v = [d[0] - c[0], d[1] - c[1]],
            l = hyp(...u),
            m = hyp(...v);
          return (
            Math.abs(u[0] * v[0] + u[1] * v[1]) < 0.05 * l * m &&
            Math.abs(l / m - 1) < 0.15 &&
            hyp(a[0] + b[0] - c[0] - d[0], a[1] + b[1] - c[1] - d[1]) < 0.4 * l
          );
        })(...p.st),
      e = (p) =>
        plus(p)
          ? 0.05
          : p.s < 3.4
            ? p.st.length === 1 && p.st[0].length > 5 && p.s < 3
              ? 0.05
              : null
            : p.s < 4
              ? null
              : hyps(p.st).reduce((v, h) => (v == null || h.e < v ? h.e : v), null),
      ea = e(A);
    if (ea == null) continue;
    const eb = e(B);
    if (eb == null || (A.s < 3.4 && B.s < 3.4)) continue;
    if (!bs || ea + eb < bs.e) bs = { e: ea + eb, p: [A, B] };
  }
  return bs && bs.p;
}
// 짧은 중심선 조각(끊어진 같은 직선의 일부)이 숫자를 지나가며 붙은 덩어리: 그 조각을 빼고 다시 묶는다
function uncross(c, items) {
  const cut = c.st.filter((s) => {
    if (s.length !== 2) return false;
    const L = hyp(s[1][0] - s[0][0], s[1][1] - s[0][1]);
    if (L < 1.5) return false;
    const u = [(s[1][0] - s[0][0]) / L, (s[1][1] - s[0][1]) / L],
      on = (q) => [
        (q[0] - s[0][0]) * u[0] + (q[1] - s[0][1]) * u[1],
        Math.abs((q[0] - s[0][0]) * u[1] - (q[1] - s[0][1]) * u[0]),
      ];
    return items.some((i) => {
      if (i.f || i.p.length !== 2 || i.w !== c.w) return false;
      const a = on(i.p[0]),
        b = on(i.p[1]);
      if (a[1] > 0.08 || b[1] > 0.08) return false;
      const lo = Math.min(a[0], b[0]),
        hi = Math.max(a[0], b[0]);
      return (lo - L > 0.4 && lo - L < 4) || (-hi > 0.4 && -hi < 4);
    });
  });
  if (!cut.length && c.st.length === 2) {
    const k = c.st.findIndex(
      (s, i) =>
        s.length === 2 &&
        c.st[1 - i].length > 5 &&
        hyp(s[1][0] - s[0][0], s[1][1] - s[0][1]) > 4 &&
        hyps([c.st[1 - i]]).some((h) => h.e < 0.04),
    );
    if (k >= 0) cut.push(c.st[k]);
  } // 원 중심 표시 하나만 지나간 숫자
  if (!cut.length || cut.length === c.st.length) return null;
  const gs = [];
  for (const s of c.st) {
    if (cut.includes(s)) continue;
    const hit = gs.filter((g) => g.some((t) => touch(s, t))),
      n = [s, ...hit.flat()];
    hit.forEach((g) => gs.splice(gs.indexOf(g), 1));
    gs.push(n);
  }
  const out = [];
  for (const st of gs) {
    const b = bbox(st.flat()),
      p = { st, w: c.w, b, c: [(b[0] + b[2]) / 2, (b[1] + b[3]) / 2], s: Math.max(b[2] - b[0], b[3] - b[1]) };
    if (p.s >= 4 && !hyps(st).length) {
      const q = unglue(p);
      if (!q) return null;
      out.push(...q);
    } else out.push(p);
  }
  return out;
}
export function readTexts(items, W, H, opt = {}) {
  const comps = components(items, W, H, opt.maxS || 14).filter((c) => c.b[1] > H * (opt.top || 0.165));
  for (let i = 0; i < comps.length; i++) {
    const c = comps[i];
    if (c.st.length < 2 || c.s < 5 || (c.st.length < 4 && diaOf(c))) continue;
    const hw = hyps(c.st);
    if (hw.length) {
      if (c.s > 8.5 && Math.min(...hw.map((h) => h.e)) > 0.1) {
        const p = unglue(c);
        if (p && p.length === 2 && p.every((q) => q.s >= 3.4 && hyps(q.st).some((h) => h.e < 0.06))) {
          comps.splice(i, 1, ...p);
          i++;
        }
      }
      continue;
    } // 붙은 두 글자가 우연히 한 글자(8·6)처럼 보이는 경우도 나눈다
    const p = uncross(c, items) || unglue(c);
    if (p) {
      comps.splice(i, 1, ...p);
      i += p.length - 1;
    }
  }
  // 1) 각 덩어리의 후보 (글자, 각도)
  const cands = [],
    small = [],
    dias = [];
  for (const c of comps) {
    const d = diaOf(c);
    if (d) {
      dias.push({ ...c, dia: d, c: d.c });
      continue;
    }
    if (c.s < 3.4 || (c.st.length === 1 && c.st[0].length === 2)) {
      small.push(c);
      if (c.s < 2) continue;
    }
    if (c.s < 2.5 || (c.st.length === 1 && c.st[0].length === 2)) continue;
    const hy = hyps(c.st);
    if (!hy.length) {
      c.un = true;
      continue;
    }
    // 글자별로 가장 잘 맞는 각도, ±2.5° 다듬기
    const best = {};
    for (const h of hy) {
      if (!best[h.ch] || h.e < best[h.ch].e) best[h.ch] = h;
    }
    c.all = hy;
    c.h = Object.values(best).sort((p, q) => p.e - q.e);
    cands.push(c);
  }
  // 2) 같은 방향·크기로 나란한 글자 잇기
  const at = (c, a, tol = 11) => {
    let b = null;
    for (const h of c.all)
      if (Math.abs(h.a - a) <= tol) {
        const e = h.e + Math.abs(h.a - a) * 0.001;
        if (!b || e < b.e0) b = { ...h, e0: e };
      }
    return b;
  };
  const pairs = [];
  for (let i = 0; i < cands.length; i++)
    for (let j = 0; j < cands.length; j++) {
      if (i === j) continue;
      const A = cands[i],
        B = cands[j],
        dx = B.c[0] - A.c[0],
        dy = B.c[1] - A.c[1],
        d = hyp(dx, dy);
      if (d > 14 || d < 1.5) continue;
      if (Math.abs(A.w - B.w) > 1e-3) continue;
      const a = Math.atan2(dy, dx) / D;
      if (a < -101 || a > 89) continue;
      // 1처럼 좁은 글자는 중심이 치우치므로 각도에 여유
      let bst = null;
      for (const t of [a, ...A.h.filter((x) => Math.abs(x.a - a) <= 11).map((x) => x.a)]) {
        const x = at(A, t, 6),
          y = at(B, t, 6);
        if (!x || !y) continue;
        if (Math.abs(x.h / y.h - 1) > 0.16) continue;
        const h = (x.h + y.h) / 2,
          al = dx * Math.cos(t * D) + dy * Math.sin(t * D),
          pe = Math.abs(-dx * Math.sin(t * D) + dy * Math.cos(t * D));
        if (al < 0.3 * h || al > 1.45 * h || pe > 0.13 * h) continue;
        const s = x.e + y.e + (pe / h) * 0.3;
        if (!bst || s < bst.s) bst = { i, j, a: t, s, al: al / h, h };
      }
      if (bst) pairs.push(bst);
    }
  pairs.sort((p, q) => p.s + p.al * 0.05 - (q.s + q.al * 0.05));
  const nx = {},
    pv = {},
    ang = {};
  const find = (i) => {
    while (pv[i] != null) i = pv[i].i;
    return i;
  };
  for (const p of pairs) {
    if (nx[p.i] || pv[p.j] || find(p.i) === p.j) continue;
    const s = find(p.i);
    const t0 = ang[s],
      t1 = ang[p.j];
    if (t0 != null && Math.abs(t0 - p.a) > 9) continue;
    if (t1 != null && Math.abs(t1 - p.a) > 9) continue;
    nx[p.i] = p;
    pv[p.j] = p;
    ang[s] = t0 != null ? t0 : p.a;
    delete ang[p.j];
  }
  const out = [],
    lone = [];
  cands.forEach((c, i) => {
    if (pv[i] != null) return;
    const ch = [i];
    let k = i;
    while (nx[k]) {
      k = nx[k].j;
      ch.push(k);
    }
    if (ch.length === 1) {
      // 혼자인 글자: 0° 또는 -90°(세로) 우선
      const o = [0, -90]
        .map((a) => {
          const h = at(c, a, 3);
          return h && { a, h };
        })
        .filter(Boolean)
        .sort((p, q) => p.h.e - q.h.e);
      const b = o[0] || { a: c.h[0].a, h: c.h[0] };
      // 1·0 등은 0°/90° 모두 그럴듯할 수 있음 → 후보를 남긴다
      out.push(mk([c], [b.h], b.a, { alt: o.slice(1).map((x) => ({ a: x.a, s: x.h.ch })), lone: 1 }));
      return;
    }
    // 문자열 방향: 첫 글자와 끝 글자 중심 + 글자 각도 평균
    let sa = 0;
    for (let u = 0; u + 1 < ch.length; u++) sa += nx[ch[u]].a;
    sa /= ch.length - 1;
    // 비스듬한 글자: 모든 글자의 위·아래 끝이 나란해지는 각도로 다듬는다 (7처럼 치우친 글자는 중심만으로는 각도가 틀어짐)
    if (Math.abs(sa) > 4 && Math.abs(sa + 90) > 4) {
      let bs = null;
      for (let a = sa - 16; a <= sa + 16; a += 1) {
        const bb = ch.map((u) => bbox(rot(cands[u].st.flat(), Math.cos(a * D), Math.sin(a * D)))),
          t = bb.map((b) => b[1]),
          m = bb.map((b) => b[3]),
          e = Math.max(...t) - Math.min(...t) + Math.max(...m) - Math.min(...m) + Math.abs(a - sa) * 0.01;
        if (!bs || e < bs.e) bs = { a, e };
      }
      sa = bs.a;
    }
    const cs = ch.map((u) => cands[u]),
      hs = cs.map((c, k) => at(c, sa, 9) || at(c, sa, 18) || c.h[0]);
    out.push(mk(cs, hs, sa, {}));
  });
  function mk(cs, hs, a, x) {
    const all = cs.flatMap((c) => c.st.flat()),
      r = rot(all, Math.cos(a * D), Math.sin(a * D)),
      b = bbox(r),
      h = hs.map((q) => q.h).sort((p, q) => p - q)[hs.length >> 1];
    return { s: hs.map((q) => q.ch).join(''), a, h, rb: b, cs, err: Math.max(...hs.map((q) => q.e)), ...x };
  }
  // 3) 소수점, -, ±, +, ∅, ° 붙이기 (글자 방향 좌표에서)
  const usedS = new Set();
  const loc = (t, c) => {
    const r = bbox(rot(c.st.flat(), Math.cos(t.a * D), Math.sin(t.a * D)));
    return {
      x0: r[0] - t.rb[0],
      x1: r[2] - t.rb[0],
      y0: (r[1] - t.rb[1]) / t.h,
      y1: (r[3] - t.rb[1]) / t.h,
      w: (r[2] - r[0]) / t.h,
      h: (r[3] - r[1]) / t.h,
    };
  };
  for (const t of out) {
    const L = t.rb[2] - t.rb[0],
      parts = [];
    let xs = 0;
    t.cs.forEach((c, k) => {
      const l = loc(t, c);
      parts.push({ x0: l.x0, x1: l.x1, s: t.s[k] });
    });
    t.parts = parts;
    t.L = L;
  }
  const attach = (c, test) => {
    let b = null;
    for (const t of out) {
      if (t.s.length === 0) continue;
      const l = loc(t, c);
      if (l.x0 < -1.6 * t.h || l.x1 > t.L + 1.6 * t.h || l.y1 < -0.4 || l.y0 > 1.4) continue;
      const v = test(t, l);
      if (v == null) continue;
      if (!b || v.d < b.d) b = { ...v, t, l };
    }
    if (b) {
      b.t.parts.push({ x0: b.l.x0, x1: b.l.x1, s: b.s });
      return true;
    }
    return false;
  };
  const gap = (t, l) => {
    const m = (l.x0 + l.x1) / 2;
    return m < 0 ? -l.x1 / t.h : m > t.L ? (l.x0 - t.L) / t.h : 0;
  };
  for (const c of dias)
    attach(c, (t, l) => {
      const g = gap(t, l);
      if (l.x0 > 0 || g > 1 || g < -0.2 || l.h < 0.6 || l.h > 1.7) return null;
      return { s: '∅', d: g };
    });
  for (const c of small) {
    attach(c, (t, l) => {
      const g = gap(t, l);
      if (
        l.w < 0.22 &&
        l.y0 > 0.72 &&
        l.y0 < 1.1 &&
        ((l.h < 0.22 && l.y1 < 1.15) || (l.h < 0.38 && l.y1 < 1.4)) /* 쉼표로 찍은 소수점 */ &&
        g >= 0 &&
        (g === 0 || g < (Math.abs(t.a) > 4 && Math.abs(t.a + 90) > 4 ? 0.62 : 0.5))
      )
        return { s: '.', d: g + 0.01 };
      if (l.w > 0.25 && l.w < 1.1 && l.h < 0.17 && l.y0 > 0.25 && l.y1 < 0.75 && g < 0.8)
        return { s: '-', d: g + 0.02 };
      if (
        c.st.length === 1 &&
        c.st[0].length > 5 &&
        l.w > 0.14 &&
        l.w < 0.5 &&
        Math.abs(l.w - l.h) < 0.12 &&
        l.y0 < 0.15 &&
        l.x0 > t.L - 0.1 * t.h &&
        g < 0.6
      )
        return { s: '°', d: g };
      return null;
    });
  }
  for (const t of out) {
    t.parts.sort((p, q) => p.x0 + p.x1 - (q.x0 + q.x1));
    t.s = t.parts.map((p) => p.s).join('');
    const cx = (t.rb[0] + t.rb[2]) / 2,
      cy = (t.rb[1] + t.rb[3]) / 2,
      c = Math.cos(t.a * D),
      s = Math.sin(t.a * D);
    t.x = cx * c - cy * s;
    t.y = cx * s + cy * c;
  }
  for (const t of out) if (/^\d-~$/.test(t.s)) t.s = t.s.slice(0, 2);
  // 나란히 적힌 두 지시가 한 줄로 이어진 것("R3R5", "M27X1.5C1.5")은 글자(R·C·M) 앞에서 나눈다
  for (let q = 0; q < out.length; q++) {
    const t = out[q],
      k = t.parts.findIndex((p, i) => i > 0 && /[RCM]/.test(p.s) && /\d/.test(t.parts[i - 1].s));
    if (k < 0 || (k === 1 && t.parts[0].s === '5' && t.parts[1].s === 'R')) continue;
    const x = (t.parts[k - 1].x1 + t.parts[k].x0) / 2,
      L = (c) => {
        const l = loc(t, c);
        return (l.x0 + l.x1) / 2 < x;
      };
    const mkS = (ps, cs) => {
      const r = bbox(
          rot(
            cs.flatMap((c) => c.st.flat()),
            Math.cos(t.a * D),
            Math.sin(t.a * D),
          ),
        ),
        cx = (r[0] + r[2]) / 2,
        cy = (r[1] + r[3]) / 2,
        c = Math.cos(t.a * D),
        s = Math.sin(t.a * D);
      return {
        ...t,
        s: ps.map((p) => p.s).join(''),
        parts: ps.map((p) => ({ ...p, x0: p.x0 + t.rb[0] - r[0], x1: p.x1 + t.rb[0] - r[0] })),
        cs,
        rb: r,
        L: r[2] - r[0],
        x: cx * c - cy * s,
        y: cx * s + cy * c,
        lone: 0,
        alt: [],
      };
    };
    const a = t.cs.filter(L),
      b = t.cs.filter((c) => !L(c));
    if (!a.length || !b.length) continue;
    const B = mkS(t.parts.slice(k), b);
    Object.assign(t, mkS(t.parts.slice(0, k), a));
    out.push(B);
  }
  // 4) 소수점·하이픈으로 끊긴 문자열 잇기 ("1"+".5", "3-"+"R6", "-0."+"05", "M28X"+"1.5")
  for (let ch = true, g = 0; ch && g < 60; g++) {
    ch = false;
    outer: for (const A of out)
      for (const B of out) {
        if (A === B || !A.s || !B.s || Math.abs(A.h / B.h - 1) > 0.16) continue;
        const wide = /^\d-$/.test(A.s) && /^S?[RC]\d/.test(B.s),
          a = A.lone && !B.lone ? B.a : wide ? (A.a + B.a) / 2 : A.a;
        if (!A.lone && !B.lone && Math.abs(A.a - B.a) > (wide ? 13 : 5)) continue;
        if ((A.lone && !at(A.cs[0], a, 6)) || (B.lone && !at(B.cs[0], a, 6))) continue;
        const join =
            (/[RCM]$/.test(A.s) && /^\d/.test(B.s)) ||
            /[.\-]$/.test(A.s) ||
            /^[.\-]/.test(B.s) ||
            /^X/.test(B.s) ||
            /X$/.test(A.s),
          lim =
            /-$/.test(A.s) || (/^\d$/.test(A.s) && /^-[RC]/.test(B.s))
              ? 1.9
              : /X/.test(A.s.slice(-1) + B.s[0])
                ? 1.7
                : join
                  ? 1.15
                  : /^\d$/.test(A.s) && /^-?[RC]\d/.test(B.s)
                    ? 1.9
                    : 0.75;
        const f = (t) =>
            bbox(
              rot(
                t.cs.flatMap((c) => c.st.flat()),
                Math.cos(a * D),
                Math.sin(a * D),
              ),
            ),
          ra = f(A),
          rb = f(B),
          g = (rb[0] - ra[2]) / A.h,
          p = Math.abs((ra[1] + ra[3]) / 2 - (rb[1] + rb[3]) / 2) / A.h;
        if (
          g < 0 ||
          g > lim ||
          p > (/^\d-?$/.test(A.s) && /^-?S?[RC]\d/.test(B.s) ? 0.3 : /^\./.test(B.s) || join ? 0.24 : 0.17)
        )
          continue;
        const cnt = /^\d$/.test(A.s) && /^-?S?[RC]\d/.test(B.s) && g > 0.5;
        if (!join && !cnt && (/[()]/.test(A.s + B.s) || !/\d$/.test(A.s) || !/^\d/.test(B.s))) continue;
        if (cnt && B.s[0] !== '-') A.s += '-';
        if (A.lone) A.s = A.s.replace(/[0-9A-Z]/, at(A.cs[0], a, 6).ch);
        if (B.lone && B.cs.length === 1) B.s = B.s.replace(/[0-9A-Z]/, at(B.cs[0], a, 6).ch);
        A.s += B.s;
        A.cs = [...A.cs, ...B.cs];
        A.a = a;
        A.lone = 0;
        A.alt = [];
        const r = bbox(
          rot(
            A.cs.flatMap((c) => c.st.flat()),
            Math.cos(a * D),
            Math.sin(a * D),
          ),
        );
        A.rb = r;
        const cx = (r[0] + r[2]) / 2,
          cy = (r[1] + r[3]) / 2;
        A.x = cx * Math.cos(a * D) - cy * Math.sin(a * D);
        A.y = cx * Math.sin(a * D) + cy * Math.cos(a * D);
        B.s = '';
        ch = true;
        break outer;
      }
  }
  for (const t of out) t.s = t.s.replace(/^[5S]R/, 'SR').replace(/\.\./g, '.');
  for (const t of out)
    if (/^M\d\d$/.test(t.s)) {
      const c = Math.cos(t.a * D),
        n = Math.sin(t.a * D),
        al = (o) => [(o.x - t.x) * c + (o.y - t.y) * n, Math.abs(-(o.x - t.x) * n + (o.y - t.y) * c)],
        x = out.find((o) => o.s === 'X' && al(o)[0] > 0 && al(o)[0] < t.h * 3.2 && al(o)[1] < t.h * 0.4),
        v =
          x &&
          out.find(
            (o) =>
              /^\d(\.\d+)?$/.test(o.s) && al(o)[0] > al(x)[0] && al(o)[0] < al(x)[0] + t.h * 3 && al(o)[1] < t.h * 0.4,
          );
      if (v) {
        t.s += 'X' + v.s;
        x.s = v.s = '';
      }
    }
  for (const t of out) {
    const m = /^M(\d\d)(\d(?:\.\d+)?)$/.exec(t.s);
    if (m) {
      t.s = 'M' + m[1] + 'X' + m[2];
      out.forEach((x) => {
        if (x.s === 'X' && hyp(x.x - t.x, x.y - t.y) < t.h * 3) x.s = '';
      });
    }
  } // 작은 x로 적은 나사 (M27x1.5)
  return { texts: out.filter((t) => t.s), comps, un: comps.filter((c) => c.un) };
}
// ===== 치수선 =====
// 화살촉(채운 삼각형)·점 → 끝점, 가는 선 → 치수선, 글자 → 값
export function terminators(items) {
  const out = [],
    q = [];
  for (const i of items) {
    if (!i.f) continue;
    const p = i.p.slice();
    if (p.length > 3 && hyp(p[0][0] - p[p.length - 1][0], p[0][1] - p[p.length - 1][1]) < 0.05) p.pop();
    const b = bbox(p),
      w = b[2] - b[0],
      h = b[3] - b[1],
      m = Math.max(w, h);
    if (p.length === 3) {
      const e = [0, 1, 2].map((k) => hyp(p[(k + 1) % 3][0] - p[(k + 2) % 3][0], p[(k + 1) % 3][1] - p[(k + 2) % 3][1])),
        k = e.indexOf(Math.min(...e)),
        l = (e[(k + 1) % 3] + e[(k + 2) % 3]) / 2;
      if (l > 2.5 && l < 14 && e[k] < l * 0.75) {
        const t = p[k],
          o = [(p[(k + 1) % 3][0] + p[(k + 2) % 3][0]) / 2, (p[(k + 1) % 3][1] + p[(k + 2) % 3][1]) / 2];
        out.push({ k: 'A', p: t, d: [(t[0] - o[0]) / l, (t[1] - o[1]) / l], l });
        continue;
      }
    }
    if (m < 4 && m > 0.2) q.push({ c: [(b[0] + b[2]) / 2, (b[1] + b[3]) / 2], b, m, n: p.length, p: i.p });
  }
  // 작은 채움 조각이 모인 점
  const u = new Set();
  q.forEach((a, i) => {
    if (u.has(i)) return;
    const g = [i];
    u.add(i);
    for (let k = 0; k < g.length; k++)
      q.forEach((c, j) => {
        if (!u.has(j) && hyp(c.c[0] - q[g[k]].c[0], c.c[1] - q[g[k]].c[1]) < 1.6) {
          u.add(j);
          g.push(j);
        }
      });
    const b = bbox(
        g.flatMap((j) => [
          [q[j].b[0], q[j].b[1]],
          [q[j].b[2], q[j].b[3]],
        ]),
      ),
      w = b[2] - b[0],
      h = b[3] - b[1];
    if (w > 1.2 && w < 5 && h > 1.2 && h < 5 && Math.abs(w - h) < 0.6)
      out.push({ k: 'D', p: [(b[0] + b[2]) / 2, (b[1] + b[3]) / 2] });
    else if (g.length > 1 && Math.max(w, h) > 1.2 && Math.max(w, h) < 5) {
      // 일부 조각만 남은 점: 부채꼴 조각들이 함께 쓰는 꼭짓점이 가운데
      const cnt = {};
      for (const j of g)
        for (const p of q[j].p) {
          const k = p.map((v) => v.toFixed(1)).join();
          (cnt[k] = cnt[k] || { n: 0, p }).n++;
        }
      const c = Object.values(cnt).sort((a, b) => b.n - a.n)[0];
      if (c.n >= g.length * 2) out.push({ k: 'D', p: c.p });
    }
  });
  return out;
}
// 지시선: 화살촉에서 뒤로 이어진 선을 따라가 옆에 적힌 글자를 찾는다
export function leaders(items, texts, terms, dims) {
  for (const t of texts) if (/^-(SR|R|C|M)\d/.test(t.s)) t.s = t.s.slice(1); // 지시선 어깨가 '-'로 붙어 읽힌 것
  const MH = minH(texts) * 0.95;
  const segs = [];
  for (const i of items) {
    if (i.f) continue;
    for (let k = 0; k + 1 < i.p.length; k++) {
      const a = i.p[k],
        b = i.p[k + 1],
        l = hyp(a[0] - b[0], a[1] - b[1]);
      if (l > 3) segs.push({ a, b, l, w: i.w });
    }
  }
  const usedT = new Set(dims.filter((d) => d.s).map((d) => d.ti)),
    lin = (t) =>
      dims.some((d) => {
        const I = d.ax === 'H' ? 0 : 1;
        return Math.abs(t.p[1 - I] - d.v) < 0.4 && (Math.abs(t.p[I] - d.a) < 0.6 || Math.abs(t.p[I] - d.b) < 0.6);
      });
  // 글자는 지시선 위에 쓴다: 글자 중심에서 본 선의 위치(+면 글자 아래)
  const side = (s, x, r) => {
    const f = (p) => [
        (p[0] - x.x) * Math.cos(r) + (p[1] - x.y) * Math.sin(r),
        -(p[0] - x.x) * Math.sin(r) + (p[1] - x.y) * Math.cos(r),
      ],
      a = f(s.a),
      b = f(s.b);
    return Math.abs(b[0] - a[0]) < 1e-6 ? 0 : a[1] + ((b[1] - a[1]) * (0 - a[0])) / (b[0] - a[0]);
  };
  const c = [];
  terms.forEach((t, i) => {
    if (t.k !== 'A') return;
    const isL = lin(t) && (Math.abs(t.d[0]) < 0.02 || Math.abs(t.d[1]) < 0.02);
    if (isL) return;
    const back = [t.p[0] - t.d[0] * t.l, t.p[1] - t.d[1] * t.l];
    // 화살 축 위의 선 + 그 끝에 이어진 선
    let ch = segs.filter(
      (s) =>
        segD(back, s.a, s.b) < 0.7 && Math.abs(((s.b[0] - s.a[0]) * t.d[1] - (s.b[1] - s.a[1]) * t.d[0]) / s.l) < 0.09,
    );
    const nxt = [];
    for (const s of ch)
      for (const g of segs)
        if (
          !ch.includes(g) &&
          g.w === s.w &&
          [s.a, s.b].some(
            (p) =>
              hyp(p[0] - t.p[0], p[1] - t.p[1]) > 4 &&
              (hyp(p[0] - g.a[0], p[1] - g.a[1]) < 1.6 || hyp(p[0] - g.b[0], p[1] - g.b[1]) < 1.6),
          )
        )
          nxt.push(g);
    [...ch.map((s) => [s, 0]), ...nxt.map((s) => [s, 0.3])].forEach(([s, pen]) => {
      const u = [(s.b[0] - s.a[0]) / s.l, (s.b[1] - s.a[1]) / s.l];
      texts.forEach((x, ti) => {
        if (usedT.has(ti) || x.h < MH) return;
        const r = x.a * D,
          al = Math.abs(u[0] * Math.cos(r) + u[1] * Math.sin(r));
        if (al < Math.cos(10 * D) && !x.man) return;
        const dx = x.x - s.a[0],
          dy = x.y - s.a[1],
          along = dx * u[0] + dy * u[1],
          pe = Math.abs(-dx * u[1] + dy * u[0]);
        if (along < -8 || along > s.l + 8 || pe > x.h * 1.7) return;
        const out = Math.max(0, -along, along - s.l);
        c.push({
          i,
          ti,
          cost: Math.abs(pe - x.h * 0.85) / x.h + out / 10 + pen + (side(s, x, r) < 0 && pe > x.h * 0.3 ? 0.6 : 0),
        });
      });
    });
  });
  c.sort((a, b) => a.cost - b.cost);
  const ut = new Set(),
    ui = new Set(),
    out = [];
  for (const x of c) {
    if (ut.has(x.ti) || ui.has(x.i)) continue;
    ut.add(x.ti);
    ui.add(x.i);
    const t = terms[x.i];
    out.push({ s: texts[x.ti].s, ti: x.ti, tip: t.p, d: t.d, l: t.l, cost: x.cost });
  }
  // 화살촉 없는 지시선: 글자 밑의 가로 어깨선 → 이어진 비스듬한 선의 반대쪽 끝, 또는 글자 바로 옆에서 시작한 비스듬한 선
  const far = (v) => (segs.some((g) => g.w > 0.9 && segD(v, g.a, g.b) < 5) ? 0 : 5);
  const E = (p, g, t) => hyp(p[0] - g[0], p[1] - g[1]) < t;
  texts.forEach((x, ti) => {
    if (ut.has(ti) || x.h < MH || !/^(\d-)?(SR|R|C|M)\d/.test(x.s)) return;
    const r = x.a * D,
      ca = Math.cos(r),
      sa = Math.sin(r),
      hw = x.s.length * x.h * 0.42,
      loc = (p) => [(p[0] - x.x) * ca + (p[1] - x.y) * sa, -(p[0] - x.x) * sa + (p[1] - x.y) * ca];
    let best = null;
    const go = (p, from, pen, dp = 0) => {
      for (const g of segs) {
        if (g === from || g.l < 4 || g.w > 0.9) continue;
        for (const [u, v] of [
          [g.a, g.b],
          [g.b, g.a],
        ])
          if (E(u, p, 1.6)) {
            const lu = loc(v),
              sl = Math.abs(((g.b[0] - g.a[0]) * ca + (g.b[1] - g.a[1]) * sa) / g.l);
            if (sl > 0.985) {
              if (dp < 3 && hyp(...lu) > hyp(...loc(u))) go(v, g, pen, dp + 1);
              continue;
            }
            if (hyp(...lu) < hyp(...loc(u))) continue;
            const c = pen + Math.abs(lu[1]) / 200 + far(v);
            if (!best || c < best.c) best = { c, tip: v, u };
          }
      }
    };
    for (const g of segs) {
      const a = loc(g.a),
        b = loc(g.b);
      if (
        Math.abs(a[1] - b[1]) < 0.5 &&
        a[1] > x.h * 0.45 &&
        a[1] < x.h * 1.6 &&
        Math.min(a[0], b[0]) < hw * 0.6 &&
        Math.max(a[0], b[0]) > -hw * 0.6 &&
        g.w < 0.9
      ) {
        go(g.a, g, 0);
        go(g.b, g, 0);
      }
    }
    if (!best || best.c > 4)
      for (const g of segs)
        if (g.w < 0.9 && g.l > 5)
          for (const [u, v] of [
            [g.a, g.b],
            [g.b, g.a],
          ]) {
            const q = loc(u),
              dx = Math.max(0, Math.abs(q[0]) - hw),
              dy = Math.max(0, Math.abs(q[1]) - x.h * 0.6);
            if (
              hyp(dx, dy) < x.h * (x.man ? 1.2 : 0.45) &&
              hyp(...loc(v)) > hyp(...q) + 3 &&
              Math.abs(g.a[0] - g.b[0]) > 0.5 &&
              Math.abs(g.a[1] - g.b[1]) > 0.5
            ) {
              const c = 1 + hyp(dx, dy) / 10 + far(v);
              if (!best || c < best.c) best = { c, tip: v, u };
            }
          }
    // 꺾여서 더 이어지는 선은 끝까지 따라간다
    if (best)
      for (let k = 0, done = []; k < 4; k++) {
        if (segs.some((g) => g.w > 0.9 && segD(best.tip, g.a, g.b) < 1.8)) break;
        const d0 = [best.tip[0] - best.u[0], best.tip[1] - best.u[1]],
          l0 = hyp(...d0) || 1;
        let n = null;
        for (const g of segs)
          for (const [u, v] of [
            [g.a, g.b],
            [g.b, g.a],
          ])
            if (
              !done.includes(g) &&
              g.w < 0.9 &&
              E(u, best.tip, 0.4) &&
              ((v[0] - u[0]) * d0[0] + (v[1] - u[1]) * d0[1]) / g.l / l0 > 0.8
            )
              n = { g, u, v };
        if (!n) break;
        done.push(n.g);
        best.u = n.u;
        best.tip = n.v;
      }
    if (best && best.c < 5) {
      const l = hyp(best.tip[0] - best.u[0], best.tip[1] - best.u[1]) || 1;
      ut.add(ti);
      out.push({
        s: x.s,
        ti,
        tip: best.tip,
        d: [(best.tip[0] - best.u[0]) / l, (best.tip[1] - best.u[1]) / l],
        l: 0,
        cost: 1 + best.c,
        noArrow: 1,
      });
    }
  });
  return out;
}
export const num = (s) => {
  s = s.replace(/^\d-(?=[∅\d])(?!0)/, '');
  /* 2-14 = 폭 14가 두 곳 */ const m = /(\d+(?:\.\d+)?|\.\d+)/.exec(s);
  return m ? +m[1] : null;
};
// PDF에 글자로 들어 있는 치수도 같은 형식으로 (숫자가 있고 한글이 아닌 것)
export function realTexts(texts) {
  const o = [];
  for (const t of texts) {
    if (t.a == null || !/\d/.test(t.s) || /[가-힣]/.test(t.s)) continue;
    const s = t.s
        .replace(/\s/g, '')
        .replace(/[ØøΦφ⌀Φ]|%%c/gi, '∅')
        .replace(/[×x]/g, 'X'),
      r = t.a * D,
      h = t.h;
    o.push({
      s,
      a: t.a,
      h,
      x: t.x + (Math.cos(r) * t.w) / 2 + (Math.sin(r) * h) / 2,
      y: t.y + (Math.sin(r) * t.w) / 2 - (Math.cos(r) * h) / 2,
      cs: [],
      real: 1,
    });
  }
  return o;
}
// 사람이 고친 숫자 반영: {x,y,s} 자리의 글자를 s로 바꾸고(빈칸이면 뺀다), add면 새로 넣는다
export function applyFix(texts, fix) {
  if (!fix || !fix.length) return;
  const H = texts.map((t) => t.h).sort((a, b) => a - b)[texts.length >> 1] || 7;
  for (const f of fix) {
    const key = { x: f.x, y: f.y, add: f.add };
    if (f.add) {
      if (f.s) texts.push({ s: f.s, x: f.x, y: f.y, a: f.a || 0, h: H, cs: [], man: 1, key });
      continue;
    }
    const t = texts.map((t) => ({ t, d: Math.hypot(t.x - f.x, t.y - f.y) })).sort((a, b) => a.d - b.d)[0];
    if (!t || t.d > 1) continue;
    if (!f.s) {
      texts.splice(texts.indexOf(t.t), 1);
      continue;
    }
    Object.assign(t.t, { s: f.s, cs: [], alt: [], lone: 0, man: 1, key });
  }
}
// 도면이 1:1이 아닌 크기로 출력된 PDF: 적힌 치수와 그려진 길이의 비로 되돌린다
export function fitScale(D0) {
  if (D0.fit) return D0;
  const it = [...D0.items, ...(D0.fills || [])],
    t = readTexts(it, D0.W, D0.H).texts;
  t.push(...realTexts(D0.texts));
  const r = linearDims(it, t, terminators(it))
      .filter((d) => d.s && d.val >= 8)
      .map((d) => (d.b - d.a) / (72 / 25.4) / d.val)
      .sort((a, b) => a - b),
    m = r[r.length >> 1];
  D0.fit = 1;
  if (r.length < 6 || Math.abs(m - 1) < 0.03 || r.filter((v) => Math.abs(v / m - 1) < 0.03).length < r.length * 0.6)
    return D0;
  const k = 1 / m,
    f = (i) => ({ ...i, w: Math.round(i.w * k * 1000) / 1000, p: i.p.map((q) => [q[0] * k, q[1] * k]) });
  return {
    ...D0,
    items: D0.items.map(f),
    fills: (D0.fills || []).map(f),
    texts: D0.texts.map((t) => ({ ...t, x: t.x * k, y: t.y * k, h: t.h * k, w: t.w * k })),
    W: D0.W * k,
    H: D0.H * k,
  };
}
// 화면에 보여 줄 글자 상자
export function labels(texts, dims, lead, extra) {
  const u = new Set(
      dims
        .filter((d) => d.s)
        .map((d) => d.ti)
        .concat(
          lead.map((l) => l.ti),
          [...(extra || [])],
        ),
    ),
    MH = minH(texts);
  return texts
    .map((t, i) => ({ t, i }))
    .filter(({ t, i }) => t.man || u.has(i) || (t.h >= MH && t.h < MH * 1.8))
    .filter(({ t }) => /\d/.test(t.s))
    .map(({ t, i }) => ({
      s: t.s.replace(/-$/, ''),
      x: t.x,
      y: t.y,
      a: t.a,
      h: t.h,
      w: Math.max(0.62, t.s.length * 0.78) * t.h,
      used: u.has(i),
      man: t.man,
      key: t.key,
    }));
}
// 치수 글자의 기준 높이(공차 글자는 이보다 작다)
export function minH(texts) {
  const a = texts
    .filter((t) => /^\(?[∅MRC]?\d/.test(t.s) && !/^\(?0/.test(t.s))
    .map((t) => t.h)
    .sort((a, b) => a - b);
  return a.length ? a[a.length >> 1] * 0.78 : 6;
}
export function linearDims(items, texts, terms) {
  const segs = { H: [], V: [] },
    MH = minH(texts);
  texts.forEach((t) => {
    if (/^\d+([+±-].*)$/.test(t.s) && /±/.test(t.s)) t.s = t.s.split('±')[0];
  });
  for (const i of items) {
    if (i.f) continue;
    for (let k = 0; k + 1 < i.p.length; k++) {
      const a = i.p[k],
        b = i.p[k + 1];
      if (Math.abs(a[1] - b[1]) < 0.06 && Math.abs(a[0] - b[0]) > 0.5)
        segs.H.push([a[1], Math.min(a[0], b[0]), Math.max(a[0], b[0]), i.w]);
      else if (Math.abs(a[0] - b[0]) < 0.06 && Math.abs(a[1] - b[1]) > 0.5)
        segs.V.push([a[0], Math.min(a[1], b[1]), Math.max(a[1], b[1]), i.w]);
    }
  }
  const dims = [];
  for (const ax of ['H', 'V']) {
    const I = ax === 'H' ? 0 : 1,
      J = 1 - I;
    const T = terms
      .map((t, i) => ({
        t,
        i,
        u: t.p[I],
        v: t.p[J],
        dir: t.k === 'A' ? (Math.abs(t.d[J]) < 0.05 ? Math.sign(t.d[I]) : null) : 0,
      }))
      .filter((t) => t.dir != null);
    // 같은 높이끼리
    const used = new Set();
    for (const s of T) {
      if (used.has(s.i)) continue;
      const row = T.filter((t) => Math.abs(t.v - s.v) < 0.35);
      row.forEach((t) => used.add(t.i));
      if (row.length < 2 && row[0].dir) continue;
      row.sort((a, b) => a.u - b.u);
      const v = row.reduce((q, t) => q + t.v, 0) / row.length;
      // 이 높이의 선 덮임
      const L = segs[ax]
          .filter((g) => Math.abs(g[0] - v) < 0.35)
          .concat(
            row
              .filter((t) => t.dir)
              .map((t) => [v, Math.min(t.u, t.u - t.dir * t.t.l), Math.max(t.u, t.u - t.dir * t.t.l), 0]),
          )
          .sort((a, b) => a[1] - b[1]),
        M = [];
      for (const g of L) {
        const l = M[M.length - 1];
        if (l && g[1] <= l[1] + 0.6) l[1] = Math.max(l[1], g[2]);
        else M.push([g[1], g[2]]);
      }
      const cov = (a, b) => M.some((m) => m[0] <= a + 1 && m[1] >= b - 1);
      // 같은 자리에 겹친 끝점 묶기
      const pos = [];
      for (const t of row) {
        const l = pos[pos.length - 1];
        if (l && t.u - l.u < 0.5) l.ts.push(t);
        else pos.push({ u: t.u, ts: [t] });
      }
      // 끝 표시가 빠진 칸: 치수선 두 토막이 맞닿고 보조선이 지나가는 자리도 끝점이다
      {
        const sg = segs[ax].filter((g) => Math.abs(g[0] - v) < 0.35 && g[2] - g[1] > 3);
        for (const g of sg)
          for (const h of sg)
            if (
              g !== h &&
              Math.abs(g[2] - h[1]) < 0.15 &&
              !pos.some((p) => Math.abs(p.u - g[2]) < 1.5) &&
              segs[ax === 'H' ? 'V' : 'H'].some(
                (q) => Math.abs(q[0] - g[2]) < 0.15 && q[1] < v - 3 && q[2] > v - 0.6 && q[3] < 0.9,
              )
            )
              pos.push({ u: g[2], ts: [{ u: g[2], v, dir: 0 }] });
        if (row.every((t) => !t.dir))
          for (const g of sg)
            for (const u of [g[1], g[2]])
              if (
                !pos.some((p) => Math.abs(p.u - u) < 1.5) &&
                segs[ax === 'H' ? 'V' : 'H'].some(
                  (q) => Math.abs(q[0] - u) < 0.15 && q[1] < v - 3 && q[2] > v - 0.6 && q[3] < 0.9,
                )
              )
                pos.push({ u, ts: [{ u, v, dir: 0 }] });
        pos.sort((a, b) => a.u - b.u);
      }
      // 끝점이 서로 엇갈린 이웃 치수: 한 토막짜리 치수선의 양 끝과 꼭 맞는 짝을 먼저 쓴다
      const exact = (a, b) =>
        a.ts.some((p) =>
          b.ts.some((q) => {
            const pa = p.dir < 0 ? p.u + p.t.l : p.u,
              qb = q.dir > 0 ? q.u - q.t.l : q.u;
            return (
              p.dir !== 0 &&
              q.dir !== 0 &&
              p.dir < 0 === q.dir > 0 &&
              segs[ax].some((g) => Math.abs(g[0] - v) < 0.35 && Math.abs(g[1] - pa) < 0.5 && Math.abs(g[2] - qb) < 0.5)
            );
          }),
        );
      const skip = new Set();
      for (let k = 0; k + 2 < pos.length; k++) {
        const a = pos[k],
          m = pos[k + 1],
          b = pos[k + 2];
        if (
          Math.min(m.u - a.u, b.u - m.u) < 4 &&
          m.u - a.u > 0.5 &&
          exact(a, b) &&
          !exact(m.u - a.u < b.u - m.u ? m : a, m.u - a.u < b.u - m.u ? b : m)
        ) {
          dims.push({ ax, a: a.u, b: b.u, v, m: [a.u, b.u] });
          skip.add(k);
          skip.add(k + 1);
        }
      }
      for (let k = 0; k + 1 < pos.length; k++) {
        if (skip.has(k)) continue;
        const a = pos[k],
          b = pos[k + 1];
        const inside = a.ts.some((t) => t.dir <= 0) && b.ts.some((t) => t.dir >= 0),
          outside = a.ts.some((t) => t.dir >= 0) && b.ts.some((t) => t.dir <= 0);
        const la = 1,
          lb = 1;
        if (
          (inside || outside) &&
          (b.u - a.u <= la + lb
            ? cov(a.u + la, b.u - lb) ||
              cov(a.u + 1.5, b.u - 1.5) ||
              M.some((m) => m[0] <= a.u + la && m[1] >= b.u - lb)
            : cov(a.u + la, b.u - lb))
        )
          dims.push({
            ax,
            a: a.u,
            b: b.u,
            v,
            m: M.find((m) => m[0] <= a.u + la + 1 && m[1] >= b.u - lb - 1) || [a.u, b.u],
          });
        else if (outside && !inside && b.u - a.u < 60) {
          const m0 = M.find((m) => m[1] >= a.u - 1 && m[0] < a.u - 1),
            m1 = M.find((m) => m[0] <= b.u + 1 && m[1] > b.u + 1);
          if (m0 || m1) dims.push({ ax, a: a.u, b: b.u, v, m: [m0 ? m0[0] : a.u, m1 ? m1[1] : b.u] });
        }
      }
    }
  }
  // 글자 연결: 치수선 위(H) / 왼쪽(V), 방향 일치
  // 이웃한 두 치수의 숫자가 붙어 읽힌 것("5|16")은 보조선 자리에서 나눈다
  for (let q = 0; q < texts.length; q++) {
    const t = texts[q];
    if (!t.cs || t.cs.length < 2 || /[RCM(]/.test(t.s)) continue;
    const ax = Math.abs(t.a) < 4 ? 'H' : Math.abs(t.a + 90) < 4 ? 'V' : null;
    if (!ax) continue;
    const I = ax === 'H' ? 0 : 1,
      al = [...t.s].map((ch, i) => (/[0-9]/.test(ch) ? i : -1)).filter((i) => i >= 0);
    if (al.length !== t.cs.length) continue;
    const bx = t.cs.map((c) => bbox(c.st.flat())).map((b) => [b[I], b[I + 2]]),
      ord = t.cs.map((_, i) => i);
    if (ax === 'V' ? bx[0][0] < bx[bx.length - 1][0] : bx[0][0] > bx[bx.length - 1][0]) continue;
    const v = ax === 'H' ? t.y : t.x;
    let hit = null;
    for (const d of dims) {
      if (d.ax !== ax) continue;
      const off = d.v - v;
      if (off < 1 || off > t.h * 1.9) continue;
      for (const u of [d.a, d.b])
        for (let k = 1; k < bx.length; k++) {
          const lo = ax === 'H' ? bx[k - 1][1] : bx[k][1],
            hi = ax === 'H' ? bx[k][0] : bx[k - 1][0];
          if (u > lo - 0.3 && u < hi + 0.3) hit = k;
        }
    }
    if (!hit) continue;
    const cut = al[hit],
      mk = (s, cs) => {
        const b = bbox(cs.flatMap((c) => c.st.flat()));
        return { ...t, s, cs, lone: 0, alt: [], x: (b[0] + b[2]) / 2, y: (b[1] + b[3]) / 2 };
      };
    if (/[.]/.test(t.s[cut - 1])) continue;
    const A = mk(t.s.slice(0, cut), t.cs.slice(0, hit)),
      B = mk(t.s.slice(cut), t.cs.slice(hit));
    Object.assign(t, A);
    texts.push(B);
    q--;
  }
  const c = [];
  texts.forEach((t, ti) => {
    if (t.h < MH || num(t.s) == null || /^[RC]|R|°/.test(t.s)) return;
    dims.forEach((d, di) => {
      const opts = [t, ...(t.alt || []).map((a) => ({ ...t, a: a.a, s: t.s.replace(/[0-9]/, a.s) }))];
      for (const o of opts) {
        if (Math.abs(o.a - (d.ax === 'H' ? 0 : -90)) > 4 && !o.man) continue;
        const u = d.ax === 'H' ? t.x : t.y,
          v = d.ax === 'H' ? t.y : t.x,
          off = d.v - v;
        if (off < 1 || off > t.h * 1.9) continue;
        const lo = Math.min(d.a, d.m[0]),
          hi = Math.max(d.b, d.m[1]);
        let cost;
        const mid = (d.a + d.b) / 2;
        if (u >= d.a - 1 && u <= d.b + 1) cost = Math.abs(u - mid) / (d.b - d.a + 10);
        else if (u >= lo - 3 && u <= hi + 3) cost = 1 + (u < d.a ? d.a - u : u - d.b) / 40;
        else continue;
        c.push({ ti, di, cost: cost + Math.abs(off - t.h * 0.85) / 40, s: o.s });
      }
    });
  });
  c.sort((a, b) => a.cost - b.cost);
  const ut = new Set();
  for (const x of c) {
    if (ut.has(x.ti) || dims[x.di].s) continue;
    ut.add(x.ti);
    const d = dims[x.di];
    d.s = x.s;
    d.val = num(x.s);
    d.dia = /∅/.test(x.s);
    d.ti = x.ti;
  }
  // 그려진 길이와 터무니없이 다른 숫자는 잘못 읽었거나 다른 치수의 것이다 (비척도 도면도 2mm·30% 안쪽)
  {
    const r = dims
        .filter((d) => d.s && d.val >= 5)
        .map((d) => (d.b - d.a) / d.val)
        .sort((a, b) => a - b),
      m = r[r.length >> 1];
    if (r.length > 4)
      for (const d of dims)
        if (d.s && !texts[d.ti].man && Math.abs(d.val - (d.b - d.a) / m) > Math.max(2, 0.3 * d.val)) {
          ut.delete(d.ti);
          d.odd = d.s;
          d.s = d.val = d.ti = undefined;
          d.dia = false;
        }
  }
  // 자리가 좁아 치수선 반대쪽이나 옆으로 밀려난 글자: 남은 치수와 남은 글자를 축척이 맞을 때만 잇는다
  const rt = dims
      .filter((d) => d.s && d.val >= 5)
      .map((d) => (d.b - d.a) / d.val)
      .sort((a, b) => a - b),
    ms = rt[rt.length >> 1];
  if (ms)
    for (const tol of [0.06, 0.12])
      texts.forEach((t, ti) => {
        if (ut.has(ti) || t.h < MH || num(t.s) == null || !/^\(?∅?\d/.test(t.s)) return;
        const c = dims
          .filter(
            (d) =>
              !d.s && Math.abs(t.a - (d.ax === 'H' ? 0 : -90)) < 4 && Math.abs((d.b - d.a) / num(t.s) / ms - 1) < tol,
          )
          .map((d) => {
            const u = d.ax === 'H' ? t.x : t.y,
              v = d.ax === 'H' ? t.y : t.x;
            return { d, e: Math.max(0, d.a - u, u - d.b) + Math.abs(d.v - v) };
          })
          .filter((q) => q.e < t.h * 3)
          .sort((a, b) => a.e - b.e)[0];
        if (c && (tol < 0.1 || /∅/.test(t.s))) {
          ut.add(ti);
          c.d.s = t.s;
          c.d.val = num(t.s);
          c.d.dia = /∅/.test(t.s);
          c.d.ti = ti;
        }
      });
  return dims;
}
// ===== 치수로 좌표 풀기: 그려진 좌표(mm) → 적힌 치수로 계산한 좌표 =====
// edges: [{a,b,val,s}] (a<b, 그려진 mm), anchor: 값 0인 그려진 좌표
export function solveAxis(edges, anchor, tol = 0.12) {
  const N = [];
  const node = (v) => {
    let b = -1,
      m = tol;
    N.forEach((n, i) => {
      const d = Math.abs(n.d - v);
      if (d < m) {
        m = d;
        b = i;
      }
    });
    if (b >= 0) return b;
    N.push({ d: v, val: null });
    return N.length - 1;
  };
  const o = node(anchor);
  N[o].val = 0;
  const E = edges.map((e) => ({ ...e, i: node(e.a), j: node(e.b) })).filter((e) => e.i !== e.j);
  // 그림과 맞는 치수를 먼저 써서 퍼뜨린다
  const dev = (e) => Math.abs(e.val - (e.b - e.a));
  for (let g = 0; g < 500; g++) {
    const c = E.filter((e) => !e.u && (N[e.i].val == null) !== (N[e.j].val == null)).sort((p, q) => dev(p) - dev(q))[0];
    if (!c) break;
    c.u = 1;
    if (N[c.i].val == null) N[c.i].val = N[c.j].val - c.val;
    else N[c.j].val = N[c.i].val + c.val;
  }
  const bad = E.filter(
    (e) => N[e.i].val != null && N[e.j].val != null && Math.abs(N[e.j].val - N[e.i].val - e.val) > 0.011,
  );
  const free = E.filter((e) => N[e.i].val == null || N[e.j].val == null);
  const K = N.filter((n) => n.val != null).sort((a, b) => a.d - b.d);
  const snap = (v) => {
    const g = Math.round(v * 2) / 2;
    return Math.abs(v - g) < 0.08 ? g : Math.round(v * 1000) / 1000;
  };
  // 치수가 있으면 그 값(k=2), 양옆 치수점의 어긋남이 같으면 그림에서 잰 값(k=1), 다르면 추정(k=0)
  const at = (v) => {
    let b = null;
    for (const n of K) if (Math.abs(n.d - v) < tol && (!b || Math.abs(n.d - v) < Math.abs(b.d - v))) b = n;
    if (b) return { v: Math.round(b.val * 1e6) / 1e6, k: 2 };
    let l = null,
      r = null;
    for (const n of K) {
      if (n.d < v) l = n;
      else if (!r) r = n;
    }
    const sl = l ? l.val - l.d : null,
      sr = r ? r.val - r.d : null;
    if (sl == null) return { v: snap(v + (sr || 0)), k: 1 };
    if (sr == null) return { v: snap(v + sl), k: 1 };
    if (Math.abs(sl - sr) < 0.12) return { v: snap(v + (Math.abs(sl) < 0.1 ? 0 : sl)), k: 1 };
    return { v: snap(v + sl + ((sr - sl) * (v - l.d)) / (r.d - l.d)), k: 0 };
  };
  return { at, bad, free, nodes: K };
}
// ===== 비선형 최소제곱 (가우스-뉴턴 + 어긋난 조건은 가중치를 줄여 골라냄) =====
// cons: [{f(x), w, hard, off}] · pri: [{p, w}] (약한 기준값). 조건마다 쓰는 변수만 미분한다.
export function lsq(x0, cons, pri, opt = {}) {
  const n = x0.length,
    x = x0.slice();
  let L = null;
  for (const c of cons)
    if (!c.dep) {
      const s = new Set();
      c.f(
        new Proxy(x, {
          get: (t, k) => {
            if (typeof k === 'string' && /^\d+$/.test(k)) s.add(+k);
            return t[k];
          },
        }),
      );
      c.dep = [...s];
    }
  const on = cons.filter((c) => !c.off);
  for (let it = 0; it < (opt.iter || 40); it++) {
    const A = Array.from({ length: n }, () => new Float64Array(n)),
      b = new Float64Array(n);
    for (const c of on) {
      const r = c.f(x),
        z = Math.max(Math.abs(r), 0.004) / 0.004,
        w = c.hard && !opt.flat ? c.w / (it < (opt.l1 || 8) ? Math.sqrt(z) : z) : opt.flat ? 1 : c.w,
        J = [];
      for (const i of c.dep) {
        const o = x[i];
        x[i] = o + 1e-5;
        const d = Math.max(-300, Math.min(300, (c.f(x) - r) / 1e-5)) * w;
        x[i] = o;
        if (Math.abs(d) > 1e-9) J.push([i, d]);
      }
      for (const [i, di] of J) {
        b[i] -= di * r * w;
        for (const [j, dj] of J) A[i][j] += di * dj;
      }
    }
    for (let i = 0; i < n; i++) {
      const w = pri[i].w * 0.002;
      A[i][i] += w * w + 1e-12;
      b[i] -= w * w * (x[i] - pri[i].p);
    }
    L = fac(A);
    if (!L || opt.flat) break;
    const dx = sol(L, b);
    let mx = 0;
    for (let i = 0; i < n; i++) {
      const s = Math.max(-3, Math.min(3, dx[i]));
      x[i] += s;
      mx = Math.max(mx, Math.abs(s));
    }
    if (mx < 1e-6 && it > 3) break;
  }
  return { x, L };
}
function fac(A) {
  const n = A.length;
  for (let j = 0; j < n; j++) {
    const Lj = A[j];
    let s = Lj[j];
    for (let k = 0; k < j; k++) s -= Lj[k] * Lj[k];
    if (!(s > 0)) {
      if (!(s > -1e-3)) return null;
      s = 1e-10;
    }
    const d = Math.sqrt(s);
    Lj[j] = d;
    for (let i = j + 1; i < n; i++) {
      const Li = A[i];
      let t = Li[j];
      for (let k = 0; k < j; k++) t -= Li[k] * Lj[k];
      Li[j] = t / d;
    }
  }
  return A;
}
function sol(L, b) {
  const n = b.length,
    y = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    let t = b[i];
    for (let k = 0; k < i; k++) t -= L[i][k] * y[k];
    y[i] = t / L[i][i];
  }
  for (let i = n - 1; i >= 0; i--) {
    let t = y[i];
    for (let k = i + 1; k < n; k++) t -= L[k][i] * y[k];
    y[i] = t / L[i][i];
  }
  return y;
}
// 조건만으로 정해지는 정도: 0 = 정해짐, 1에 가까울수록 정해지지 않음
export function freedom(x, cons, pri) {
  const L = lsq(
    x,
    cons.filter((c) => c.hard),
    pri,
    { flat: 1, iter: 1 },
  ).L;
  return x.map((_, i) => {
    const e = new Float64Array(x.length);
    e[i] = 1;
    return sol(L, e)[i] * (pri[i].w * 0.002) ** 2;
  });
}
