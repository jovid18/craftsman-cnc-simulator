import { arcCenter, type ArcDir, fmt, primPts, type Pt, V } from './geometry';

export interface NcBlock {
  line: number;
  g: number[];
  m: number[];
  w: Record<string, number | undefined>;
  n: number | null;
  /** 읽지 못한 낱말 */
  bad: string[];
  /** 소수점이 없는 좌표 */
  noPoint: string[];
}
export interface NcWarning {
  line: number;
  msg: string;
  /** 소수점이 빠진 줄 */
  kind?: 'point';
}
export type MotionKind = 'rapid' | 'feed' | 'thread' | 'dwell' | 'stop';
interface MotionExtra {
  lead?: number;
  phase?: number;
  t?: number;
  code?: number;
  end?: boolean;
}
export interface TurningMotion extends MotionExtra {
  kind: MotionKind;
  pts: Pt[];
  line: number;
  tool: number;
  F: number;
  S: number;
  css: boolean;
  smax: number;
  sp: number;
  cool: boolean;
  t0: number;
  cum: number[];
  dur: number;
}
export interface RunEnv {
  home: { x: number; z: number };
  rapid: number;
  smax?: number;
}
export interface RunResult {
  mot: TurningMotion[];
  warns: NcWarning[];
  total: number;
  blocks: NcBlock[];
}
interface XZ {
  x: number;
  z: number;
}

const WORD = /([A-NP-Z])([+-]?(?:\d+\.?\d*|\.\d+))/g;
// 소수점이 없으면 0.001mm 단위로 읽는 기계가 있다. 0은 어느 쪽이든 같다
const needsPoint = (letter: string, value: string) =>
  'XZUWRIK'.includes(letter) && !value.includes('.') && Number(value) !== 0;

export function tokenize(text: string): NcBlock[] {
  const lines = text.split(/\r?\n/),
    blocks: NcBlock[] = [];
  for (let i = 0; i < lines.length; i++) {
    let s = lines[i]
      .replace(/\([^)]*\)/g, ' ')
      .replace(/;.*/, '')
      .toUpperCase()
      .trim();
    if (!s || s.startsWith('%')) continue;
    s = s.replace(/^O\d+/, '').trim();
    if (!s) continue;
    const b: NcBlock = { line: i, g: [], m: [], w: {}, n: null, bad: [], noPoint: [] };
    const words = s
      .replace(/^\//, '')
      .replace(/([A-Z])\s+(?=[-+.\d])/g, '$1')
      .split(/\s+/);
    b.bad = words.filter((word) => word.replace(WORD, ''));
    const re = /([A-Z])\s*([+-]?(?:\d+\.?\d*|\.\d+))/g;
    let m;
    while ((m = re.exec(s))) {
      const L = m[1],
        v = parseFloat(m[2]);
      if (L === 'G') b.g.push(Math.round(v * 10) / 10);
      else if (L === 'M') b.m.push(Math.round(v));
      else if (L === 'N') b.n = Math.round(v);
      else b.w[L] = v;
    }
    // G76의 R은 원래 0.001mm 단위다
    b.noPoint = [...words.join(' ').matchAll(WORD)]
      .filter(([, letter, value]) => needsPoint(letter, value) && !(letter === 'R' && b.g.includes(76)))
      .map(([word]) => word);
    blocks.push(b);
  }
  return blocks;
}
export function runNC(text: string, env: RunEnv): RunResult {
  const blocks = tokenize(text),
    mot: TurningMotion[] = [],
    warns: NcWarning[] = [];
  const byN: Record<number, number> = {};
  blocks.forEach((b, i) => {
    if (b.n != null && byN[b.n] == null) byN[b.n] = i;
  });
  const st = {
    x: env.home.x,
    z: env.home.z,
    mg: 0,
    F: 0,
    S: 0,
    css: false,
    smax: env.smax || 99999,
    sp: 0,
    tool: 0,
    offset: 0,
    toolLine: 0,
    cool: false,
    cyc: null as number | null,
    cycA: { x: 0, z: 0 },
    cycX: null as number | null,
    cycZ: null as number | null,
    lead: 0,
    g71: { d: 1, e: 0.5 },
    g76: { m: 1, r: 10, a: 60, dmin: 0.05, fin: 0 },
  };
  const W = (line: number, msg: string, kind?: NcWarning['kind']) => warns.push({ line, msg, kind });
  for (const { line, bad, noPoint } of blocks) {
    if (bad.length) W(line, `읽을 수 없는 글자가 있습니다: ${bad.join(' ')}`);
    if (noPoint.length)
      W(line, `소수점이 없습니다: ${noPoint.join(' ')} → ${noPoint.map((word) => word + '.').join(' ')}`, 'point');
  }
  const P = (x: number, z: number): Pt => ({ z, r: x / 2 });
  const snap = () => ({ tool: st.tool, F: st.F, S: st.S, css: st.css, smax: st.smax, sp: st.sp, cool: st.cool });
  const add = (kind: MotionKind, pts: Pt[], line: number, extra?: MotionExtra) => {
    if (kind === 'feed' || kind === 'thread') {
      if (st.tool && st.offset !== st.tool) {
        const no = String(st.tool).padStart(2, '0');
        W(
          st.toolLine,
          st.offset
            ? `공구는 ${st.tool}번인데 보정번호는 ${st.offset}번입니다. T${no}${no}인지 확인하세요.`
            : `${st.tool}번 공구의 보정번호 없이 깎습니다. 깎기 전에 T${no}${no}을 넣으세요.`,
        );
      }
      // G96 시간 계산을 위해 긴 직선 분할
      const q = [pts[0]];
      for (let i = 1; i < pts.length; i++) {
        const a = pts[i - 1],
          b = pts[i],
          d = Math.hypot(b.z - a.z, b.r - a.r),
          n = Math.max(1, Math.ceil(d / 2));
        for (let k = 1; k <= n; k++) q.push({ z: a.z + ((b.z - a.z) * k) / n, r: a.r + ((b.r - a.r) * k) / n });
      }
      pts = q;
    }
    mot.push({ kind, pts, line, ...snap(), ...extra, t0: 0, cum: [], dur: 0 });
  };
  const lineTo = (kind: MotionKind, x: number, z: number, line: number) => {
    const a = P(st.x, st.z),
      b = P(x, z);
    if (Math.abs(a.z - b.z) > 1e-9 || Math.abs(a.r - b.r) > 1e-9) add(kind, [a, b], line);
    st.x = x;
    st.z = z;
  };
  const arcPts = (
    a: Pt,
    b: Pt,
    dir: ArcDir,
    R: number | undefined,
    I: number | undefined,
    K: number | undefined,
    line: number,
  ): Pt[] => {
    let C: Pt | null = null;
    if (R != null) {
      C = arcCenter(a, b, R, dir);
      if (!C) W(line, `원호 R${fmt(R)}로는 끝점에 도달할 수 없습니다.`);
    } else if (I != null || K != null) C = { z: a.z + (K || 0), r: a.r + (I || 0) };
    else W(line, '원호에 R(또는 I,K)이 없습니다.');
    if (!C) return [a, b];
    return [a, ...primPts({ k: 'A', a, b, c: C, dir }, 0.1)];
  };
  const contour = (pi: number, qi: number, A: XZ) => {
    let x = A.x,
      z = A.z,
      g = 0;
    const res: { kind: MotionKind; pts: Pt[]; line: number }[] = [];
    for (let k = pi; k <= qi; k++) {
      const b = blocks[k],
        w = b.w;
      b.g.forEach((gg) => {
        if ([0, 1, 2, 3].includes(gg)) g = gg;
      });
      if (!['X', 'Z', 'U', 'W'].some((c) => w[c] != null)) continue;
      const tx = w.X != null ? w.X : w.U != null ? x + w.U : x,
        tz = w.Z != null ? w.Z : w.W != null ? z + w.W : z;
      const a = P(x, z),
        bb = P(tx, tz);
      if (g === 2 || g === 3)
        res.push({ kind: 'feed', pts: arcPts(a, bb, g === 2 ? 'G02' : 'G03', w.R, w.I, w.K, b.line), line: b.line });
      else res.push({ kind: g === 0 ? 'rapid' : 'feed', pts: [a, bb], line: b.line });
      x = tx;
      z = tz;
    }
    return res;
  };
  const threadTo = (x: number, z: number, lead: number, phase: number, line: number) => {
    const a = P(st.x, st.z),
      b = P(x, z);
    if (V.len(V.sub(a, b)) > 1e-9) add('thread', [a, b], line, { lead, phase });
    st.x = x;
    st.z = z;
  };

  function G71(b: NcBlock) {
    const w = b.w,
      pi = byN[w.P!],
      qi = byN[w.Q!];
    if (pi == null || qi == null) {
      W(b.line, `G71: N${w.P} 또는 N${w.Q} 블록이 없습니다.`);
      return;
    }
    const A = { x: st.x, z: st.z };
    const mv = contour(pi, qi, A);
    const poly: Pt[] = [];
    mv.forEach((m) => m.pts.slice(1).forEach((q) => poly.push(q)));
    if (!poly.length) return;
    const du = (w.U || 0) / 2,
      dw = w.W || 0;
    const C = poly.map((q) => ({ z: q.z + dw, r: q.r + du }));
    if (blocks[pi].w.Z != null || blocks[pi].w.W != null)
      W(blocks[pi].line, 'G71 Type I: 첫 블록(N' + w.P + ')에는 X만 지령해야 합니다.');
    for (let i = 1; i < C.length; i++) {
      if (C[i].z > C[i - 1].z + 1e-6) {
        W(b.line, 'G71 형상에 Z가 증가하는 구간이 있습니다.');
        break;
      }
    }
    const d = st.g71.d > 0 ? st.g71.d : 1,
      e = st.g71.e,
      rA = A.x / 2;
    let mn = Infinity;
    C.forEach((q) => (mn = Math.min(mn, q.r)));
    for (let lev = rA - d; lev > mn + 1e-6; lev -= d) {
      let zc: number | null = null;
      for (let i = 1; i < C.length; i++) {
        const p = C[i - 1],
          q = C[i];
        if ((p.r - lev) * (q.r - lev) <= 0) {
          let z;
          if (Math.abs(q.r - p.r) < 1e-12) z = Math.max(p.z, q.z);
          else z = p.z + ((q.z - p.z) * (lev - p.r)) / (q.r - p.r);
          if (z < A.z - 1e-6 && (zc == null || z > zc)) zc = z;
        }
      }
      if (zc == null) continue;
      lineTo('rapid', lev * 2, A.z, b.line);
      lineTo('feed', lev * 2, zc, b.line);
      lineTo('feed', (lev + e) * 2, Math.min(A.z, zc + e), b.line);
      lineTo('rapid', (lev + e) * 2, A.z, b.line);
    }
    lineTo('rapid', C[0].r * 2, A.z + dw, b.line);
    add('feed', [P(st.x, st.z), ...C], b.line);
    const L = C[C.length - 1];
    st.x = L.r * 2;
    st.z = L.z;
    lineTo('rapid', A.x, st.z, b.line);
    lineTo('rapid', A.x, A.z, b.line);
  }
  function G70(b: NcBlock) {
    const w = b.w,
      pi = byN[w.P!],
      qi = byN[w.Q!];
    if (pi == null || qi == null) {
      W(b.line, `G70: N${w.P} 또는 N${w.Q} 블록이 없습니다.`);
      return;
    }
    const A = { x: st.x, z: st.z };
    contour(pi, qi, A).forEach((m) => {
      add(m.kind, m.pts, m.line);
      const L = m.pts[m.pts.length - 1];
      st.x = L.r * 2;
      st.z = L.z;
    });
    lineTo('rapid', A.x, A.z, b.line);
  }
  function G76(b: NcBlock) {
    const w = b.w,
      A = { x: st.x, z: st.z };
    const X = w.X != null ? w.X : A.x + (w.U || 0),
      Z = w.Z != null ? w.Z : A.z + (w.W || 0);
    const k = (w.P || 0) / 1000,
      dd = (w.Q || 0) / 1000,
      lead = w.F != null ? w.F : st.lead;
    if (!(k > 0) || !(dd > 0) || !(lead > 0)) {
      W(b.line, 'G76: P(산 높이)·Q(첫 절입)·F(리드)를 확인하세요.');
      return;
    }
    const { m, r, dmin, fin } = st.g76;
    const depths: number[] = [];
    let n = 1,
      prev = 0;
    while (n < 300) {
      let dn = dd * Math.sqrt(n);
      if (dn - prev < dmin) dn = prev + dmin;
      if (dn >= k - fin - 1e-9) break;
      depths.push(dn);
      prev = dn;
      n++;
    }
    if (fin > 0) depths.push(k - fin);
    for (let i = 0; i < Math.max(1, m); i++) depths.push(k);
    const rc = X / 2 + k,
      gam = (r / 10) * lead;
    depths.forEach((dp) => {
      const rr = rc - dp;
      lineTo('rapid', rr * 2, A.z, b.line);
      if (gam > 0 && Z + gam < A.z) {
        threadTo(rr * 2, Z + gam, lead, A.z, b.line);
        threadTo((rr + gam) * 2, Z, lead, A.z, b.line);
      } else threadTo(rr * 2, Z, lead, A.z, b.line);
      lineTo('rapid', A.x, st.z, b.line);
      lineTo('rapid', A.x, A.z, b.line);
    });
  }

  let pc = 0,
    guard = 0;
  while (pc < blocks.length) {
    if (++guard > 60000) {
      W(0, '실행 블록 수 초과(무한 반복?)');
      break;
    }
    const b = blocks[pc],
      w = b.w,
      ln = b.line;
    let next = pc + 1;
    let motion: number | null = null,
      one: number | null = null;
    for (const g of b.g) {
      if ([0, 1, 2, 3, 32].includes(g)) {
        motion = g;
        st.mg = g;
        st.cyc = null;
      } else if ([90, 92, 94].includes(g)) {
        motion = g;
        st.mg = g;
        st.cyc = g;
        st.cycA = { x: st.x, z: st.z };
        st.cycX = null;
        st.cycZ = null;
      } else if ([4, 28, 50, 70, 71, 76].includes(g)) one = g;
      else if (g === 96) st.css = true;
      else if (g === 97) st.css = false;
      else if (![18, 21, 40, 54, 98, 99].includes(g)) W(ln, `G${g}은(는) 시뮬레이션에서 지원하지 않습니다.`);
    }
    if (w.F != null && one !== 76) {
      if (st.mg === 32 || st.mg === 92) st.lead = w.F;
      else st.F = w.F;
    }
    if (w.S != null) {
      if (one === 50) st.smax = w.S;
      else st.S = w.S;
    }
    if (w.T != null) {
      const t = Math.round(w.T);
      st.tool = t >= 100 ? Math.floor(t / 100) : t;
      st.offset = t >= 100 ? t % 100 : 0;
      st.toolLine = ln;
    }
    b.m.forEach((m) => {
      if (m === 3) st.sp = 1;
      else if (m === 4) st.sp = -1;
      else if (m === 5) st.sp = 0;
      else if (m === 8) st.cool = true;
      else if (m === 9) st.cool = false;
    });
    const hasXZ = ['X', 'Z', 'U', 'W'].some((k) => w[k] != null);
    if (one === 4) {
      const t = w.P != null ? w.P / 1000 : w.X != null ? w.X : w.U != null ? w.U : 0;
      const p = P(st.x, st.z);
      add('dwell', [p, p], ln, { t });
    } else if (one === 28) {
      const ix = w.U != null ? st.x + w.U : w.X != null ? w.X : st.x,
        iz = w.W != null ? st.z + w.W : w.Z != null ? w.Z : st.z;
      lineTo('rapid', ix, iz, ln);
      lineTo('rapid', env.home.x, env.home.z, ln);
    } else if (one === 50) {
      if (w.X != null || w.Z != null) W(ln, 'G50 좌표계 설정은 무시합니다.');
    } else if (one === 71) {
      if (w.P != null && w.Q != null) {
        G71(b);
        const qi = byN[w.Q!];
        if (qi != null && qi > pc) next = qi + 1;
      } else {
        if (w.U != null) st.g71.d = w.U;
        if (w.R != null) st.g71.e = w.R;
      }
    } else if (one === 70) {
      G70(b);
    } else if (one === 76) {
      if (hasXZ) G76(b);
      else {
        const pv = Math.round(w.P || 0);
        st.g76.m = Math.floor(pv / 10000);
        st.g76.r = Math.floor(pv / 100) % 100;
        st.g76.a = pv % 100;
        if (w.Q != null) st.g76.dmin = w.Q / 1000;
        if (w.R != null) st.g76.fin = w.R;
      }
    } else if (motion != null || hasXZ) {
      const mg = motion != null ? motion : st.mg;
      if (st.cyc && [90, 92, 94].includes(mg)) {
        const A = st.cycA;
        if (w.X != null) st.cycX = w.X;
        else if (w.U != null) st.cycX = A.x + w.U;
        if (w.Z != null) st.cycZ = w.Z;
        else if (w.W != null) st.cycZ = A.z + w.W;
        const X = st.cycX != null ? st.cycX : A.x,
          Z = st.cycZ != null ? st.cycZ : A.z;
        st.x = A.x;
        st.z = A.z;
        if (mg === 90) {
          lineTo('rapid', X, A.z, ln);
          lineTo('feed', X, Z, ln);
          lineTo('feed', A.x, Z, ln);
          lineTo('rapid', A.x, A.z, ln);
        } else if (mg === 94) {
          lineTo('rapid', A.x, Z, ln);
          lineTo('feed', X, Z, ln);
          lineTo('feed', X, A.z, ln);
          lineTo('rapid', A.x, A.z, ln);
        } else {
          lineTo('rapid', X, A.z, ln);
          threadTo(X, Z, st.lead, A.z, ln);
          lineTo('rapid', A.x, Z, ln);
          lineTo('rapid', A.x, A.z, ln);
        }
      } else {
        const tx = w.X != null ? w.X : w.U != null ? st.x + w.U : st.x,
          tz = w.Z != null ? w.Z : w.W != null ? st.z + w.W : st.z;
        if (mg === 0) lineTo('rapid', tx, tz, ln);
        else if (mg === 1) {
          if (!(st.F > 0)) W(ln, '이송속도 F가 지정되지 않았습니다.');
          lineTo('feed', tx, tz, ln);
        } else if (mg === 2 || mg === 3) {
          const a = P(st.x, st.z),
            bb = P(tx, tz);
          add('feed', arcPts(a, bb, mg === 2 ? 'G02' : 'G03', w.R, w.I, w.K, ln), ln);
          st.x = tx;
          st.z = tz;
        } else if (mg === 32) threadTo(tx, tz, st.lead, st.z, ln);
      }
    }
    let stop = false;
    b.m.forEach((m) => {
      if (m === 0 || m === 1) {
        add('stop', [P(st.x, st.z)], ln, { code: m });
      }
      if (m === 2 || m === 30) {
        add('stop', [P(st.x, st.z)], ln, { code: m, end: true });
        stop = true;
      }
    });
    if (stop) break;
    pc = next;
  }
  // 시간 계산
  let T = 0;
  mot.forEach((m) => {
    m.t0 = T;
    if (m.kind === 'stop') {
      m.cum = [0];
      m.dur = 0;
      return;
    }
    if (m.kind === 'dwell') {
      m.cum = [0, m.t!];
      m.dur = m.t!;
      T += m.t!;
      return;
    }
    const cum = [0];
    let t = 0;
    for (let i = 1; i < m.pts.length; i++) {
      const a = m.pts[i - 1],
        b = m.pts[i],
        L = Math.hypot(b.z - a.z, b.r - a.r);
      let dt;
      if (m.kind === 'rapid') dt = L / (env.rapid / 60);
      else {
        const rm = Math.abs((a.r + b.r) / 2);
        const rpm = m.css ? Math.min(m.smax, (1000 * m.S) / (Math.PI * Math.max(2 * rm, 1))) : m.S;
        const f = (m.kind === 'thread' ? m.lead : m.F) || 0.01;
        dt = L / (Math.max(f * Math.max(rpm, 1), 0.5) / 60);
      }
      t += dt;
      cum.push(t);
    }
    m.cum = cum;
    m.dur = t;
    T += t;
  });
  mot.forEach((m) => {
    if ((m.kind === 'feed' || m.kind === 'thread') && m.sp === 0 && m.tool)
      W(m.line, '주축이 정지된 상태에서 절삭 이송합니다.');
  });
  const seen = new Set();
  const uw = warns.filter((x) => {
    const k = x.line + '|' + x.msg;
    if (seen.has(k)) return false;
    seen.add(k);
    return true;
  });
  return { mot, warns: uw, total: T, blocks };
}
