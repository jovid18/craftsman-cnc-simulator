// @ts-nocheck 기존 HTML의 판독 계산을 그대로 옮긴 파일이다. 결과는 tests/run.py 채점으로 확인한다
import * as DR from '../drawing/drawing-reader';
// ===== 선반 도면 → 부품 ①의 윤곽·홈·나사 =====
// D={items,texts,W,H} (pdfItems 결과). 도면에 그려진 선과 적힌 치수만 쓴다.
export function readLathe(D) {
  const PT = 72 / 25.4,
    { texts, W: PW, H: PH } = D,
    items = [...D.items, ...(D.fills || [])],
    ask = [],
    warn = [],
    info = [],
    hyp = Math.hypot;
  const fail = (m) => {
    throw new Error(m);
  };
  if (items.filter((i) => !i.f).length < 30)
    fail('이 PDF에는 선(벡터) 정보가 없습니다. 스캔하거나 사진으로 만든 PDF는 자동으로 읽을 수 없습니다.');
  const rt = DR.readTexts(items, PW, PH);
  rt.texts.push(...DR.realTexts(texts));
  DR.applyFix(rt.texts, D.fix);
  const tm = DR.terminators(items),
    dims = DR.linearDims(items, rt.texts, tm),
    ld = DR.leaders(items, rt.texts, tm, dims);
  const note = texts.map((t) => t.s.replace(/\s/g, '')).join('|');
  // 1) 외형선 굵기 = 치수선보다 굵은 선 가운데 가장 많이 쓰인 굵기 (표·테두리 제외)
  const bb = (p) => {
    let a = [1e9, 1e9, -1e9, -1e9];
    for (const q of p) a = [Math.min(a[0], q[0]), Math.min(a[1], q[1]), Math.max(a[2], q[0]), Math.max(a[3], q[1])];
    return a;
  };
  const len = {};
  for (const i of items) {
    if (i.f) continue;
    const b = bb(i.p);
    if (b[2] - b[0] > 0.8 * PW || b[3] - b[1] > 0.8 * PH) continue;
    len[i.w] = (len[i.w] || 0) + 1;
  }
  const ws = Object.keys(len)
    .map(Number)
    .filter((w) => w >= 0.85 && len[w] >= 20)
    .sort((a, b) => len[b] - len[a]);
  if (!ws.length) {
    const all = Object.keys(len)
        .map(Number)
        .filter((w) => len[w] >= 20),
      thinW = all.sort((a, b) => len[b] - len[a])[0];
    ws.push(...all.filter((w) => w >= thinW * 1.2).sort((a, b) => len[b] - len[a]));
  } // 전체가 가늘게 출력된 도면: 가장 흔한 선보다 뚜렷이 굵은 선
  if (!ws.length) fail('외형선(굵은 선)을 찾지 못했습니다.');
  const LW = ws[0];
  // 2) 붙어 있는 외형선끼리 묶기
  const th = items.filter((i) => !i.f && Math.abs(i.w - LW) < 0.02).map((i) => ({ p: i.p, b: bb(i.p) })),
    par = th.map((_, i) => i),
    f = (i) => {
      while (par[i] !== i) i = par[i] = par[par[i]];
      return i;
    };
  for (let i = 0; i < th.length; i++)
    for (let j = i + 1; j < th.length; j++) {
      const a = th[i].b,
        b = th[j].b;
      if (a[0] - 1 <= b[2] && b[0] - 1 <= a[2] && a[1] - 1 <= b[3] && b[1] - 1 <= a[3]) par[f(i)] = f(j);
    }
  const gm = {};
  th.forEach((t, i) => (gm[f(i)] = gm[f(i)] || []).push(t));
  const thin = items.filter((i) => !i.f && i.w < LW - 0.1);
  let gs = Object.values(gm)
    .filter((g) => g.length >= 8)
    .map((g) => {
      const b = bb(g.flatMap((t) => t.p));
      // 빗금(20~70° 가는 선)이 안에 있으면 단면(②번 부품·조립도)
      let h = 0;
      for (const i of thin)
        for (let k = 1; k < i.p.length; k++) {
          const p = i.p[k - 1],
            q = i.p[k],
            a = ((Math.abs(Math.atan2(q[1] - p[1], q[0] - p[0])) * 180) / Math.PI) % 90,
            m = [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2];
          if (
            i.p.length === 2 &&
            a > 20 &&
            a < 70 &&
            hyp(p[0] - q[0], p[1] - q[1]) > 3 &&
            m[0] > b[0] + 1 &&
            m[0] < b[2] - 1 &&
            m[1] > b[1] + 1 &&
            m[1] < b[3] - 1
          )
            h++;
        }
      return { g, b, h, w: b[2] - b[0], t: b[3] - b[1] };
    })
    .filter((g) => g.w > 60 && g.t > 30);
  if (!gs.length) fail('부품 그림을 찾지 못했습니다.');
  const inD = (g) =>
    dims.filter(
      (d) =>
        d.ax === 'H' &&
        d.val != null &&
        d.a > g.b[0] - 3 &&
        d.b < g.b[2] + 3 &&
        d.v > g.b[1] - 90 &&
        d.v < g.b[3] + 130,
    ).length;
  gs.forEach((g) => {
    g.nd = inD(g);
    g.sc = g.nd * 2 + g.w / 40 - (g.h > 12 ? 14 : g.h * 0.4);
  });
  gs.sort((a, b) => b.sc - a.sc);
  const G = gs[0];
  // 3) 축(중심선)
  const [xL, yT, xR, yB] = G.b,
    yc = (yT + yB) / 2,
    others = gs.filter((g) => g !== G);
  const near = (d) => {
    const v = d.v,
      x0 = d.a,
      x1 = d.b;
    return others.every((o) => {
      const dy = (g) => (v < g.b[1] ? g.b[1] - v : v > g.b[3] ? v - g.b[3] : 0);
      return !(x1 > o.b[0] && x0 < o.b[2]) || dy(G) <= dy(o);
    });
  };
  const hd = dims.filter(
    (d) =>
      d.ax === 'H' &&
      d.val != null &&
      d.val >= 1 &&
      d.a > xL - 3 &&
      d.b < xR + 3 &&
      d.v > yT - 120 &&
      d.v < yB + 170 &&
      near(d),
  );
  // 부품 오른쪽 바깥의 지름 치수: 보조선이 왼쪽(부품 ①)에서 온 것만
  const fromLeft = (d) => {
    let x = d.v;
    for (let k = 0, ch = 1; ch && k < 20; k++) {
      ch = 0;
      for (const i of thin)
        for (let j = 1; j < i.p.length; j++) {
          const p = i.p[j - 1],
            q = i.p[j];
          if (Math.abs(p[1] - d.a) < 0.5 && Math.abs(q[1] - d.a) < 0.5) {
            const lo = Math.min(p[0], q[0]),
              hi = Math.max(p[0], q[0]);
            if (lo < x - 0.5 && hi > x - 3) {
              x = lo;
              ch = 1;
            }
          }
        }
    }
    return x < xR + 12;
  };
  const vd = dims.filter(
    (d) =>
      d.ax === 'V' &&
      d.val != null &&
      Math.abs((d.a + d.b) / 2 - yc) < 1.2 &&
      d.b - d.a > 4 &&
      d.v > xL - 70 &&
      (d.v < xR + 4 || fromLeft(d)) &&
      !others.some((o) => o.b[1] < yc && o.b[3] > yc && d.v > o.b[0] && d.v < o.b[2] && !(d.v > xL && d.v < xR)),
  );
  const rat = [...hd, ...vd].map((d) => (d.b - d.a) / PT / d.val).sort((a, b) => a - b);
  if (rat.length < 4) fail('부품 ①의 치수를 읽지 못했습니다.');
  const sc = rat[rat.length >> 1],
    K = PT * sc;
  const zx = (x) => (x - xR) / K,
    rr = (y) => (yc - y) / K; // 오른쪽 끝 Z0, 반지름(mm)
  const ZL = zx(xL);
  // 4) 위쪽 윤곽(가장 바깥 선): 위 반쪽 + 뒤집은 아래 반쪽
  const el = [];
  for (const t of G.g) {
    const up = t.b[3] < yc + 1,
      dn = t.b[1] > yc - 1;
    if (!up && !dn) continue;
    const P = t.p.map((q) => [zx(q[0]), up ? rr(q[1]) : -rr(q[1])]);
    if (P.length >= 5) {
      const fc = fitC(P);
      if (fc && fc.res < 0.12 && fc.r < 120) {
        const a = P[0][0] <= P[P.length - 1][0] ? P : P.slice().reverse();
        el.push({ t: 'A', P: a, a: a[0], b: a[a.length - 1], c: fc.c, r: fc.r, lo: dn });
        continue;
      }
      for (let k = 1; k < P.length; k++) pushL(P[k - 1], P[k], dn);
      continue;
    }
    for (let k = 1; k < P.length; k++) pushL(P[k - 1], P[k], dn);
  }
  // 가운데를 지나는 원호(공 모양 끝)는 위 반쪽만 자른다
  for (const t of G.g)
    if (t.b[1] < yc - 1 && t.b[3] > yc + 1 && t.p.length >= 5) {
      const P = t.p.map((q) => [zx(q[0]), rr(q[1])]),
        fc = fitC(P);
      if (!fc || fc.res > 0.12 || fc.r > 120) continue;
      let U = P.filter((q) => q[1] >= 0);
      if (U.length < 2) continue;
      if (U[0][0] > U[U.length - 1][0]) U.reverse();
      const e = U[U.length - 1];
      if (Math.abs(e[1]) > 0.02)
        U.push([fc.c[0] + Math.sign(e[0] - fc.c[0]) * Math.sqrt(Math.max(0, fc.r ** 2 - fc.c[1] ** 2)), 0]);
      el.push({ t: 'A', P: U, a: U[0], b: U[U.length - 1], c: fc.c, r: fc.r, ball: 1 });
    }
  function pushL(p, q, lo) {
    if (Math.abs(p[0] - q[0]) < 0.05) return;
    const [a, b] = p[0] < q[0] ? [p, q] : [q, p];
    if (Math.max(a[1], b[1]) < 0.3) return;
    el.push({ t: 'L', a, b, lo });
  }
  const yAt = (e, x) => {
    if (e.t === 'L') return e.a[1] + ((e.b[1] - e.a[1]) * (x - e.a[0])) / (e.b[0] - e.a[0]);
    const P = e.P;
    let m = 0;
    for (let k = 1; k < P.length; k++)
      if ((P[k - 1][0] - x) * (P[k][0] - x) <= 0) {
        const d = P[k][0] - P[k - 1][0];
        m = Math.max(
          m,
          Math.abs(d) < 1e-6
            ? Math.max(P[k][1], P[k - 1][1])
            : P[k - 1][1] + ((P[k][1] - P[k - 1][1]) * (x - P[k - 1][0])) / d,
        );
      }
    return m;
  };
  const trace = (E) => {
    const xs = [
        ...new Set(E.flatMap((e) => [e.a[0], e.b[0], ...(e.t === 'A' ? [Math.max(...e.P.map((q) => q[0]))] : [])])),
      ].sort((a, b) => a - b),
      out = [];
    for (let k = 1; k < xs.length; k++) {
      const x0 = xs[k - 1],
        x1 = xs[k];
      if (x1 - x0 < 0.04) continue;
      const m = (x0 + x1) / 2;
      let b = null,
        by = -1;
      for (const e of E) {
        const hi = e.t === 'A' ? Math.max(...e.P.map((q) => q[0])) : e.b[0];
        if (e.a[0] > m || hi < m) continue;
        const y = yAt(e, m);
        if (y > by + 0.02 || (b && y > by - 0.02 && b.lo && !e.lo)) {
          by = y;
          b = e;
        }
      }
      const l = out[out.length - 1];
      if (!b) {
        out.push({ gap: 1, x0, x1 });
        continue;
      }
      if (l && l.e === b) l.x1 = x1;
      else out.push({ e: b, x0, x1 });
    }
    return out;
  };
  let pc = trace(el.filter((e) => !e.lo));
  if (pc.some((p) => p.gap) || pc.length < 3) pc = trace(el);
  if (pc.some((p) => p.gap)) warn.push('윤곽선이 끊긴 곳이 있습니다. 도면과 비교하세요.');
  pc = pc.filter((p) => !p.gap);
  // 조각마다 양 끝 반지름, 같은 직선은 합치기
  pc.forEach((p) => {
    if (p.e.t === 'A' && Math.abs(p.e.c[1]) < 0.35) p.e.ball = 1;
    p.r0 = yAt(p.e, p.x0 + 1e-4);
    p.r1 = yAt(p.e, p.x1 - 1e-4);
    if (p.e.ball && p.x1 > -0.1 && Math.abs(p.e.c[0] + p.e.r) < 0.25) p.r1 = 0;
    p.t = p.e.t === 'A' ? 'A' : Math.abs(p.r0 - p.r1) < 0.06 ? 'H' : 'S';
  });
  for (let k = 1; k < pc.length; k++) {
    const a = pc[k - 1],
      b = pc[k];
    if (a.t === 'H' && b.t === 'H' && Math.abs(a.r1 - b.r0) < 0.06) {
      a.x1 = b.x1;
      a.r1 = b.r1;
      pc.splice(k--, 1);
    } else if (
      a.t === 'S' &&
      b.t === 'S' &&
      Math.abs(a.r1 - b.r0) < 0.06 &&
      Math.abs((a.r1 - a.r0) / (a.x1 - a.x0) - (b.r1 - b.r0) / (b.x1 - b.x0)) < 0.05
    ) {
      a.x1 = b.x1;
      a.r1 = b.r1;
      pc.splice(k--, 1);
    } else if (
      a.t === 'A' &&
      b.t === 'A' &&
      Math.abs(a.e.r - b.e.r) < 0.3 &&
      hyp(a.e.c[0] - b.e.c[0], a.e.c[1] - b.e.c[1]) < 0.3
    ) {
      a.x1 = b.x1;
      a.r1 = b.r1;
      pc.splice(k--, 1);
    }
  }
  // 5) 모서리(R·C): 수평선과 수직면 사이의 작은 1/4 원호·45° 선 → 꼭짓점 + 표시
  const corners = [];
  for (let k = 0; k < pc.length; k++) {
    const p = pc[k],
      w = p.x1 - p.x0,
      h = Math.abs(p.r1 - p.r0),
      up = p.r1 > p.r0 ? 1 : -1;
    if (w > 7 || h > 7) continue;
    const L = pc[k - 1],
      R = pc[k + 1],
      lj = L ? L.r1 : 0,
      rj = R ? R.r0 : 0;
    if (p.t === 'A') {
      const r = p.e.r;
      if (p.e.ball || w < r * 0.55 || h < r * 0.55 || r > 7) continue;
    } else if (p.t === 'S') {
      if (Math.abs(w / h - 1) > 0.12 || w > 4.5) continue;
    } else continue;
    // 어느 쪽이 수평선에 이어지고 어느 쪽이 수직면인가
    const flatL = L && L.t !== 'A' && Math.abs(L.r1 - p.r0) < 0.12,
      flatR = R && R.t !== 'A' && Math.abs(R.r0 - p.r1) < 0.12;
    let vx, hr, side;
    if (p.t === 'A') {
      const cx = p.e.c[0],
        cy = p.e.c[1]; // 원호: 중심의 위치로 수평 접선 쪽을 안다
      const hL = Math.abs(p.x0 - cx) < Math.abs(p.x1 - cx);
      side = hL ? 1 : -1;
      vx = hL ? p.x1 : p.x0;
      hr = hL ? p.r0 : p.r1;
    } else {
      // 45° 선: 바깥 모서리(높은 쪽이 수평, 낮은 쪽이 수직면)
      side = up > 0 ? -1 : 1;
      vx = side < 0 ? p.x0 : p.x1;
      hr = side < 0 ? p.r1 : p.r0;
      const out = side < 0 ? lj : rj,
        low = side < 0 ? p.r0 : p.r1;
      const nb = side < 0 ? R : L;
      if (!nb || nb.t !== 'H' || Math.abs((side < 0 ? nb.r0 : nb.r1) - hr) > 0.12) continue;
      if (out > low + 0.15 && out > hr) continue;
    }
    corners.push({
      k,
      p,
      vx,
      hr,
      side,
      t: p.t === 'A' ? 'R' : 'C',
      v: p.t === 'A' ? p.e.r : w,
      in: p.t === 'A' && p.e.c[1] > Math.min(p.r0, p.r1) + p.e.r * 0.5,
    });
  }
  // 지시선 값 붙이기
  const tipP = (l) => [zx(l.tip[0]), Math.abs(rr(l.tip[1]))],
    segDist = (q, p) => {
      let m = 1e9;
      for (let i = 0; i <= 12; i++) {
        const x = p.x0 + ((p.x1 - p.x0) * i) / 12;
        m = Math.min(m, hyp(q[0] - x, q[1] - yAt(p.e, Math.min(p.x1 - 1e-4, Math.max(p.x0 + 1e-4, x)))));
      }
      return m;
    };
  const tags = ld
    .map((l) => {
      const m = /^(?:(\d)?-)?(SR|R|C)(\d+(?:\.\d+)?)$/.exec(l.s);
      return m && { n: +(m[1] || 1), t: m[2], v: +m[3], q: tipP(l), raw: l };
    })
    .filter(
      (t) => t && t.raw.tip[0] > xL - 8 && t.raw.tip[0] < xR + 8 && t.raw.tip[1] > yT - 10 && t.raw.tip[1] < yB + 10,
    );
  const nR = /지시(?:없는|되지않은)(?:\|?)라운드\|?R(\d+(?:\.\d+)?)/.exec(note),
    nC = /지시(?:없는|되지않은)(?:\|?)모[따떼]기\|?C(\d+(?:\.\d+)?)/.exec(note),
    noteR = nR ? +nR[1] : null,
    noteC = nC ? +nC[1] : null;
  const pairs = [];
  for (const t of tags)
    if (t.t !== 'SR')
      for (const c of corners)
        if (c.t === t.t) {
          const d = segDist(t.q, c.p),
            q = t.v / c.v;
          if (d < 1.6 && q < 2.6 && q > 0.38) pairs.push({ t, c, d: d + Math.abs(t.v - c.v) * 0.3 });
        }
  pairs.sort((a, b) => a.d - b.d);
  for (const { t, c } of pairs)
    if (!t.used && !c.val) {
      t.used = c;
      c.val = t.v;
      c.src = '글자';
    }
  for (const t of tags)
    if (t.used && t.n > 1)
      corners
        .filter((c) => !c.val && c.t === t.t)
        .sort((a, b) => Math.abs(a.v - t.used.v) - Math.abs(b.v - t.used.v))
        .slice(0, t.n - 1)
        .forEach((c) => {
          if (Math.abs(c.v - t.used.v) < 0.5) {
            c.val = t.v;
            c.src = '글자';
          }
        });
  // 짧은 45° 테이퍼: 지시가 없고 주서 크기보다 훨씬 크게 그려졌으며 작은 쪽 지름이 따로 적혀 있으면 모따기가 아니다
  if (noteC)
    for (let i = corners.length - 1; i >= 0; i--) {
      const c = corners[i],
        p = c.p,
        q = c.v / noteC;
      if (c.t !== 'C' || c.val || q < 1.6) continue;
      const low = Math.min(p.r0, p.r1),
        out = c.side < 0 ? (pc[c.k - 1] ? pc[c.k - 1].r1 : 0) : pc[c.k + 1] ? pc[c.k + 1].r0 : 0;
      if ((Math.abs(p.x1) < 0.2 || q > 2.2) && vd.some((d) => Math.abs((d.b - d.a) / 2 / K - low) < 0.12))
        corners.splice(i, 1);
    }
  const late = [];
  for (const c of corners)
    if (!c.val) {
      const n = c.t === 'R' ? noteR : noteC;
      if (n != null) {
        c.val = n;
        c.src = '주서';
        if (Math.abs(c.v / n - 1) > 0.18) late.push(c);
      } else {
        c.val = Math.max(0.5, Math.round(c.v * 2) / 2);
        c.src = '그림';
        ask.push({ t: (c.t === 'R' ? '라운드' : '모따기') + ' 크기', v: c.t + c.val, z: c.vx, r: c.hr });
      }
    }
  // 지시가 붙지 않은 모서리의 그려진 크기가 주서 값과 다르면, 남은 글자 가운데 그 크기인 것을 쓰고 없으면 확인을 부탁한다
  const lone = rt.texts
    .filter((t, i) => !ld.some((l) => l.ti === i) && t.x > xL - 20 && t.x < xR + 40 && t.y > yT - 75 && t.y < yB + 90)
    .map((t) => /^(?:\d-)?(R|C)(\d+(?:\.\d+)?)$/.exec(t.s))
    .filter(Boolean);
  for (const c of late) {
    const m = lone.find((m) => m[1] === c.t && Math.abs(c.v / m[2] - 1) < 0.06);
    if (m) {
      c.val = +m[2];
      c.src = '글자';
    } else
      info.push({
        t: (c.t === 'R' ? '라운드' : '모따기') + ' 크기: 주서는 ' + c.t + c.val + '인데 그림은 ' + c.t + c.v.toFixed(1),
        v: c.t + c.val,
        z: c.vx,
        r: c.hr,
      });
  }
  // 큰 원호의 R
  const arcs = pc.filter((p) => p.t === 'A' && !corners.some((c) => c.p === p));
  for (const p of arcs) {
    const c = tags
      .filter((t) => t.t !== 'C' && !t.used)
      .map((t) => ({ t, d: segDist(t.q, p), q: Math.abs(t.v / p.e.r - 1) }))
      .sort((a, b) => a.d + a.q * 4 - (b.d + b.q * 4))[0];
    if (c && (c.d < 2.5 || (c.q < 0.12 && c.d < 14))) {
      p.R = c.t.v;
      c.t.used = p;
      p.sr = c.t.t === 'SR';
    }
  }
  for (const p of arcs)
    if (!p.R) {
      const s = tags.find((t) => t.t !== 'C' && !t.used);
      if (s && arcs.filter((a) => !a.R).length === 1) {
        p.R = s.v;
        s.used = p;
      } else {
        p.R = Math.round(p.e.r * 2) / 2;
        ask.push({ t: '원호 R', v: 'R' + p.R, z: (p.x0 + p.x1) / 2, r: p.r0 });
      }
    }
  // 6) 길이 치수 → Z 좌표 (모서리의 접점에 걸린 치수는 R·C 크기로 이어 준다)
  const eH = hd.map((d) => ({ a: zx(d.a), b: zx(d.b), val: d.val, s: d.s, d }));
  // 치수 끝이 윤곽의 꺾인 자리에서 조금 벗어나 그려진 경우: 가장 가까운 자리로 보고 확인을 부탁한다
  const FX = [...new Set(pc.flatMap((p) => [p.x0, p.x1]))];
  for (const e of eH)
    for (const k of ['a', 'b']) {
      const n = FX.slice().sort((p, q) => Math.abs(p - e[k]) - Math.abs(q - e[k]))[0],
        d = Math.abs(n - e[k]);
      if (d > 0.2 && d < 1.6 && Math.abs(n - e[k === 'a' ? 'b' : 'a']) > 1.6) {
        e[k] = n;
        e.sn = 1;
        ask.push({ t: '치수 ' + e.s + '의 끝이 윤곽과 어긋나게 그려짐', v: e.s, z: n, r: 0 });
      }
    }
  for (const c of corners) {
    const far = c.vx === c.p.x1 ? c.p.x0 : c.p.x1;
    if (
      eH.some((e) => Math.abs(e.a - far) < 0.12 || Math.abs(e.b - far) < 0.12) &&
      !pc.some((p) => p !== c.p && !(p.t === 'H') && (Math.abs(p.x0 - far) < 0.12 || Math.abs(p.x1 - far) < 0.12))
    )
      eH.push({ a: Math.min(far, c.vx), b: Math.max(far, c.vx), val: c.val, s: c.t + c.val, cor: 1 });
  }
  const AZ = DR.solveAxis(eH, 0);
  for (const e of AZ.bad) ask.push({ t: '길이 치수가 서로 안 맞음', v: e.s, z: (e.a + e.b) / 2, r: 0, conf: 1 });
  // 7) 지름
  const DV = vd
    .filter((d) => /∅|^\d/.test(d.s || ''))
    .map((d) => ({ r: (d.b - d.a) / 2 / K, val: d.val, x: zx(d.v), d }));
  const thrT =
    /M(\d+(?:\.\d+)?)[xX×](\d+(?:\.\d+)?)/.exec(note) ||
    /M(\d+(?:\.\d+)?)[xX×](\d+(?:\.\d+)?)/.exec(rt.texts.map((t) => t.s).join(' '));
  const mT = ld
    .filter((l) => /^M\d/.test(l.s) && l.tip[0] > xL && l.tip[0] < xR && l.tip[1] > yT - 3 && l.tip[1] < yB + 3)
    .map((l) => ({ m: parseFloat(l.s.slice(1)), pi: +(/X(\d+(?:\.\d+)?)/.exec(l.s) || [])[1] || null, q: tipP(l) }))
    .sort((a, b) => (thrT ? (b.m === +thrT[1]) - (a.m === +thrT[1]) : 0));
  const hs = pc.filter((p) => p.t === 'H');
  let thr = null;
  // 나사 자리: M 지시선이 닿은 곳, 없으면 골지름 가는 선이 안쪽에 나란한 곳
  if (thrT) {
    const m = +thrT[1];
    let c = mT.length ? hs.map((p) => ({ p, d: segDist(mT[0].q, p) })).sort((a, b) => a.d - b.d)[0] : null;
    if (c && c.d < 1.5) thr = c.p;
    if (!thr) {
      const tl = [];
      for (const i of thin)
        for (let k = 1; k < i.p.length; k++) {
          const p = i.p[k - 1],
            q = i.p[k];
          if (Math.abs(p[1] - q[1]) < 0.1 && p[0] !== q[0])
            tl.push([Math.min(zx(p[0]), zx(q[0])), Math.max(zx(p[0]), zx(q[0])), Math.abs(rr(p[1]))]);
        }
      const c = hs
        .filter(
          (p) =>
            p.x1 - p.x0 > 4 &&
            tl.some(
              (t) =>
                t[2] < p.r0 - 0.3 &&
                t[2] > p.r0 - 1.8 &&
                Math.min(t[1], p.x1) - Math.max(t[0], p.x0) > 0.6 * (p.x1 - p.x0),
            ),
        )
        .sort((a, b) => Math.abs(2 * a.r0 - m) - Math.abs(2 * b.r0 - m))[0];
      if (c) thr = c;
    }
    if (thr) thr.D = m;
  }
  // 나사가 두 군데 이상인 부품: 다른 지름의 M 지시마다 하나씩
  const thr2 = [];
  if (thr)
    for (const t of mT.slice(1)) {
      if (t.m === +thrT[1] && Math.abs(t.q[0] - mT[0].q[0]) < 3) continue;
      const c = hs
        .filter((p) => p !== thr && !thr2.some((o) => o.h === p))
        .map((p) => ({ p, d: segDist(t.q, p) }))
        .sort((a, b) => a.d - b.d)[0];
      if (c && c.d < 1.5) {
        c.p.D = t.m;
        thr2.push({ h: c.p, m: t.m, p: t.pi || +thrT[2] });
      } else ask.push({ t: '나사 위치', v: 'M' + t.m });
    }
  // 치수선 화살표가 걸린 높이 = 그 지름. 같은 높이가 여럿이면 치수선 가까운 쪽부터
  const reachP = (v, p) => {
    const a = v.x >= p.x0 - 0.3 && v.x <= p.x1 + 0.3 ? 0 : Math.min(Math.abs(v.x - p.x0), Math.abs(v.x - p.x1));
    return a;
  };
  const lev = [];
  for (const p of hs)
    if (p.D == null) {
      lev.push(p);
    }
  const cand = [];
  for (const v of DV)
    for (const p of lev) {
      const d = Math.abs(v.r - p.r0);
      if (d < 0.2) cand.push({ v, p, c: d * 20 + reachP(v, p) });
    }
  cand.sort((a, b) => a.c - b.c);
  const uv = new Set();
  for (const { v, p } of cand) {
    if (p.D != null || uv.has(v)) continue;
    p.D = v.val;
    uv.add(v);
  }
  // 같은 높이의 다른 면(치수를 하나만 적은 경우)
  for (const p of hs)
    if (p.D == null) {
      const c = [...uv].filter((v) => Math.abs(v.r - p.r0) < 0.12).sort((a, b) => reachP(a, p) - reachP(b, p))[0];
      if (c) p.D = c.val;
    }
  const DAt = (r) => {
    const c = DV.filter((v) => Math.abs(v.r - r) < 0.15).sort((a, b) => Math.abs(a.r - r) - Math.abs(b.r - r))[0];
    return c ? c.val : null;
  };
  // 공 모양 끝에 접한 원기둥: 지름 = 2×SR
  for (const p of arcs)
    if (p.e.ball) {
      const n = pc[pc.indexOf(p) - 1];
      p.ballR = p.R;
      if (n && n.t === 'H' && n.D == null && Math.abs(n.r0 - p.e.r) < 0.35 && Math.abs(p.e.c[1]) < 0.3) n.D = 2 * p.R;
    }
  for (const p of hs)
    if (p.D == null) {
      p.D = Math.round(p.r0 * 4) / 2;
      ask.push({ t: '지름', v: '∅' + p.D, z: (p.x0 + p.x1) / 2, r: p.r0 });
    }
  // 8) 윤곽점 만들기: 오른쪽 끝에서 왼쪽으로
  const Zfix = [];
  const Zof = (x, what, r) => {
    const fx = Zfix.find((q) => Math.abs(q[0] - x) < 0.12);
    if (fx) return fx[1];
    const s = AZ.at(x);
    if (s.k < 2) ask.push({ t: what || 'Z 위치', v: 'Z' + s.v, z: x, r: r || 0 });
    return s.v;
  };
  const rD = (r, x) => {
    // 경사·원호 끝의 지름: 이웃 수평면 → 치수 → 비율
    const n = hs.filter(
      (p) =>
        (Math.abs(p.x0 - x) < 0.15 && Math.abs(p.r0 - r) < 0.2) ||
        (Math.abs(p.x1 - x) < 0.15 && Math.abs(p.r1 - r) < 0.2),
    )[0];
    if (n) return n.D;
    const d = DAt(r);
    if (d != null) return d;
    const g = Math.round(r * 4) / 2;
    ask.push({ t: '지름', v: '∅' + g, z: x, r });
    return g;
  };
  // 모서리 조각을 없애고 꼭짓점으로 이웃 조각을 늘인다
  const Q = pc.map((p) => ({ ...p, src: p })),
    cm = new Map(corners.map((c) => [c.p, c]));
  let seq = [];
  for (const p of Q) {
    const c = cm.get(p.src);
    if (c) {
      p.cor = c;
    }
    seq.push(p);
  }
  for (let k = 0; k < seq.length; k++) {
    const p = seq[k];
    if (!p.cor) continue;
    const c = p.cor,
      nb = c.side > 0 ? seq[k - 1] : seq[k + 1];
    if (nb && !nb.cor && nb.t !== 'A' && Math.abs((c.side > 0 ? nb.r1 : nb.r0) - c.hr) < 0.25) {
      if (c.side > 0) {
        nb.x1 = c.vx;
        nb.cR = c;
      } else {
        nb.x0 = c.vx;
        nb.cL = c;
      }
    } else {
      seq[k] = {
        t: 'H',
        x0: p.x0,
        x1: p.x1,
        r0: c.hr,
        r1: c.hr,
        D: rD(c.hr, c.side > 0 ? p.x0 : p.x1),
        [c.side > 0 ? 'cR' : 'cL']: c,
        tiny: 1,
      };
      continue;
    }
    seq.splice(k--, 1);
  }
  // 9) 홈: 양옆보다 낮고 바닥이 평평한 구간
  const G1 = [];
  const Dmax = Math.max(...seq.map((p) => Math.max(p.r0, p.r1)));
  const grooves = [];
  for (let k = 1; k < seq.length - 1; k++) {
    const p = seq[k];
    if (p.t !== 'H' || p.tiny) continue;
    const l = seq[k - 1],
      r = seq[k + 1];
    if (l.r1 > p.r0 + 0.25 && r.r0 > p.r0 + 0.25 && !(l.t === 'A' && !l.tiny && Math.abs(l.r1 - p.r0) < 0.3))
      grooves.push(p);
  }
  // 10) 가장 굵은 몸통(1차 가공 쪽)과 2차 가공 쪽의 경계
  const body = seq.filter((p) => p.t === 'H' && Math.abs(p.r0 - Dmax) < 0.12),
    bR = Math.max(...body.map((p) => p.x1)),
    bL = Math.min(...body.map((p) => p.x0)),
    BD = body[0].D;
  const zEnd = Zof(ZL, '전체 길이'),
    partL = Math.round(-zEnd * 1000) / 1000,
    zB = Zof(bR, '몸통 길이'),
    chuckL = Math.round((partL + zB) * 1000) / 1000;
  const R3 = (v) => Math.round(v * 1000) / 1000,
    op1 = { segs: [], grooves: [] },
    op2 = { segs: [], grooves: [], threads: [] };
  const gList = grooves.map((p) => ({ p, z0: Zof(p.x0, '홈 위치', p.r0), z1: Zof(p.x1, '홈 위치', p.r0), d: p.D }));
  for (const g of gList) {
    const w = R3(g.z1 - g.z0);
    if ((g.p.x0 + g.p.x1) / 2 < bR) op1.grooves.push({ zl: R3(-(g.z1 - zEnd)), w, d: g.d });
    else op2.grooves.push({ zl: R3(g.z0), w, d: g.d });
  }
  const seg = (t, x, z, r, c) => ({ t, x: R3(x), z: R3(z), r: r || '', ct: c ? c.t : '', cv: c ? c.val : '' });
  // 2차 가공 쪽 윤곽: 홈은 옆면으로 메운다
  const S2 = seq.filter((p) => p.x1 > bR + 0.02 && !grooves.some((g) => g === p)).reverse();
  S2.forEach((p, i) => {
    const n = S2[i + 1];
    const nx = n ? n.x1 : bR;
    if (p.x0 > nx + 0.1) p.x0 = nx; /* 홈 자리 */
  });
  const out = [];
  let cur = null; // cur={x,z}
  const push = (t, x, z, r) => {
    const l = out[out.length - 1];
    if (l && l.x === R3(x) && l.z === R3(z)) return l;
    const s = seg(t, x, z, r);
    out.push(s);
    return s;
  };
  const mark = (s, c) => {
    if (s && c) {
      s.ct = c.t;
      s.cv = c.val;
    }
  };
  S2.forEach((p, i) => {
    const z1 = i === 0 ? 0 : Zof(p.x1, 'Z 위치', p.r1);
    if (p.t === 'H') {
      let a = null;
      if (!(i === 0 && p.D === 0))
        a =
          cur && Math.abs(cur.x - p.D) < 1e-6 && Math.abs(cur.z - z1) < 1e-6
            ? out[out.length - 1]
            : push('G01', p.D, z1);
      // 꺾인 점의 R·C: 오른쪽 끝 모서리(cR)는 시작점, 왼쪽 끝 모서리(cL)는 끝점
      mark(a, p.cR);
      const z0 = Zof(p.x0, 'Z 위치', p.r0),
        b = push('G01', p.D, z0);
      mark(b, p.cL);
      cur = { x: p.D, z: z0 };
    } else {
      const dR =
          cur && Math.abs(cur.z - z1) < 0.02 && Math.abs(cur.dr - p.r1) < 0.2
            ? cur.x
            : p.r1 < 0.12
              ? 0
              : rD(p.r1, p.x1),
        dL = rD(p.r0, p.x0);
      if (!cur ? dR > 0 : Math.abs(cur.x - dR) > 1e-6 || Math.abs(cur.z - z1) > 1e-6) push('G01', dR, z1);
      let z0;
      if (p.t === 'A') {
        const hx = p.R;
        let s = AZ.at(p.x0); // 치수가 없는 공 끝: SR과 지름으로 계산
        if (p.e.ball && s.k < 2 && dR === 0) {
          z0 = R3(z1 - (hx - Math.sqrt(Math.max(0, hx * hx - (dL * dL) / 4))));
          Zfix.push([p.x0, z0]);
        } else z0 = Zof(p.x0, '원호 끝', p.r0);
        const conv = p.e.c[1] < (p.r0 + p.r1) / 2;
        push(conv ? 'G03' : 'G02', dL, z0, p.R);
      } else {
        z0 = Zof(p.x0, '경사 끝', p.r0);
        push('G01', dL, z0);
      }
      cur = { x: dL, z: z0, dr: p.r0 };
    }
  });
  // 몸통으로 올라가는 끝점
  const bseg = body.find((p) => Math.abs(p.x1 - bR) < 0.02);
  const e = push('G01', BD, zB);
  mark(e, bseg.cR);
  op2.segs = out.filter((s, i) => {
    const a = out[i - 1],
      b = out[i + 1];
    return !(a && b && s.t === 'G01' && b.t === 'G01' && !s.ct && a.x === s.x && s.x === b.x);
  });
  op2.grooves.sort((a, b) => b.zl - a.zl);
  // 1차 가공 쪽
  const S1 = seq.filter((p) => p.x0 < bL - 0.02);
  let first = null;
  if (!S1.length) {
    const b0 = body.find((p) => Math.abs(p.x0 - bL) < 0.02);
    first = seg('G01', BD, 0);
    mark(first, b0.cL);
    op1.segs.push(first);
  } else {
    warn.push('왼쪽 끝에 단이 있습니다. 1차 가공 윤곽을 도면과 비교하세요.');
    for (const p of S1) {
      if (p.t !== 'H') continue;
      const a = seg('G01', p.D, -(Zof(p.x0) - zEnd));
      mark(a, p.cL);
      op1.segs.push(a, seg('G01', p.D, -(Zof(p.x1) - zEnd)));
    }
    const b0 = body.find((p) => Math.abs(p.x0 - bL) < 0.02),
      a = seg('G01', BD, -(Zof(bL) - zEnd));
    mark(a, b0.cL);
    op1.segs.push(a);
  }
  op1.segs.push(seg('G01', BD, -40));
  // 11) 나사
  if (thrT && !thr) ask.push({ t: '나사 위치', v: 'M' + thrT[1] + '×' + thrT[2] });
  if (thr)
    for (const { h: thr1, m, p } of [{ h: thr, m: +thrT[1], p: +thrT[2] }, ...thr2].sort((a, b) => b.h.x1 - a.h.x1)) {
      {
        const thr = thr1,
          z1 = Zof(
            thr.x1 > bR
              ? (seq.find((p) => p.src === thr || (Math.abs(p.x0 - thr.x0) < 0.02 && p.t === 'H'))?.x1 ?? thr.x1)
              : thr.x1,
            '나사 시작',
          ),
          g = op2.grooves.filter((g) => g.zl + g.w <= z1 + 0.01).sort((a, b) => b.zl - a.zl)[0],
          zr = Zof(seq.find((p) => p.src === thr)?.src.x0 ?? thr.x0, '나사 끝');
        op2.threads.push({ m, p, zs: R3(z1), ze: R3(g && Math.abs(g.zl + g.w - zr) < 2 ? g.zl + g.w : zr) });
      }
    }
  for (const t of tags) if (!t.used) warn.push(`"${t.raw.s}" 표시가 어디를 가리키는지 정하지 못했습니다.`);
  // 부품 ① 둘레의 글자 가운데 아무 데도 쓰이지 않은 것을 드러낸다 (못 읽은 채 지나가지 않게)
  const usedTi = new Set(
      [...hd, ...vd]
        .map((d) => d.ti)
        .concat(
          ld.map((l) => l.ti),
          dims.filter((d) => d.s).map((d) => d.ti),
        ),
    ),
    MH = DR.minH(rt.texts);
  const inCirc = (t) =>
    items.some(
      (i) =>
        !i.f &&
        i.p.length > 8 &&
        ((b) =>
          b[2] - b[0] > t.h * 1.3 && b[2] - b[0] < t.h * 5 && b[0] < t.x && b[2] > t.x && b[1] < t.y && b[3] > t.y)(
          bb(i.p),
        ),
    );
  rt.texts.forEach((t, i) => {
    if (
      usedTi.has(i) ||
      t.h < MH ||
      t.h > MH * 1.8 ||
      !/^\(?(\d-)?(SR|R|C|∅|M)?\d/.test(t.s) ||
      t.x < xL - 60 ||
      t.x > xR + 60 ||
      t.y < yT - 75 ||
      t.y > yB + 110 ||
      others.some(
        (o) =>
          Math.hypot(Math.max(0, o.b[0] - t.x, t.x - o.b[2]), Math.max(0, o.b[1] - t.y, t.y - o.b[3])) <
          Math.hypot(Math.max(0, xL - t.x, t.x - xR), Math.max(0, yT - t.y, t.y - yB)),
      )
    )
      return;
    if (
      /^M/.test(t.s) &&
      thrT &&
      (parseFloat(t.s.slice(1)) === +thrT[1] || thr2.some((o) => o.m === parseFloat(t.s.slice(1))))
    )
      return;
    if (thrT && t.s === thrT[2] && rt.texts.some((m) => /^M\d/.test(m.s) && Math.hypot(m.x - t.x, m.y - t.y) < 50))
      return;
    if (/^\d$/.test(t.s) && inCirc(t)) return;
    const q = /^(?:\d-)?(R|C)(\d+(?:\.\d+)?)$/.exec(t.s);
    if (q && (corners.some((c) => c.t === q[1] && c.val === +q[2]) || arcs.some((a) => q[1] === 'R' && a.R === +q[2])))
      return;
    warn.push(`"${t.s}" 글자가 어느 치수인지 정하지 못했습니다.`);
  });
  // 화면 표시용 (종이 좌표)
  const xp = (z) => xR + z * K,
    pth = pc.flatMap((p) =>
      [1, -1].map((sg) => ({
        kind: p === thr ? 'thread' : p.x1 <= bR + 0.1 ? 'chuck' : 'body',
        pts:
          p.t === 'A'
            ? p.e.P.filter((q) => q[0] >= p.x0 - 0.05 && q[0] <= p.x1 + 0.05).map((q) => [xp(q[0]), yc - sg * q[1] * K])
            : [
                [xp(p.x0), yc - sg * p.r0 * K],
                [xp(p.x1), yc - sg * p.r1 * K],
              ],
      })),
    );
  const view = {
    paths: pth,
    labels: DR.labels(
      rt.texts,
      dims,
      ld,
      rt.texts.map((t, i) => (/^M\d/.test(t.s) ? i : -1)),
    ).filter((t) => t.man || (t.x > xL - 70 && t.x < xR + 75 && t.y > yT - 75 && t.y < yB + 150)),
    pt: (z, r) => [xp(z), yc - (r || 0) * K],
  };
  return {
    view,
    prj: { s: { partL, chuckL, noteR: noteR ?? 1, noteC: noteC ?? 1 }, op1, op2 },
    ask,
    warn,
    info,
    dbg: { pc, corners, AZ, hd, vd, DV, sc, seq, G, LW, tags },
  };
  function fitC(pts) {
    const n = pts.length;
    let mx = 0,
      my = 0;
    for (const p of pts) {
      mx += p[0];
      my += p[1];
    }
    mx /= n;
    my /= n;
    let a = 0,
      b = 0,
      c = 0,
      d = 0,
      e = 0;
    for (const p of pts) {
      const u = p[0] - mx,
        v = p[1] - my,
        w = u * u + v * v;
      a += u * u;
      b += u * v;
      c += v * v;
      d += (u * w) / 2;
      e += (v * w) / 2;
    }
    const q = a * c - b * b;
    if (Math.abs(q) < 1e-9) return null;
    const U = (d * c - b * e) / q,
      V = (a * e - b * d) / q,
      r = Math.sqrt(U * U + V * V + (a + c) / n),
      ce = [mx + U, my + V];
    return { c: ce, r, res: Math.max(...pts.map((p) => Math.abs(hyp(p[0] - ce[0], p[1] - ce[1]) - r))) };
  }
}
