import type { Cell, Groove, Segment, Thread, TurningProject, TurningToolKey } from '@/app/models/turning-project';
import { CHUCK_Z, fmt, GROOVE_SAFE, GROOVE_W, nz, type Prim, primPts, THREAD_Z } from './geometry';
import {
  diaAt,
  type Envelope,
  expandProfile,
  maxDiaIn,
  mergeLines,
  pocketPasses,
  type Profile,
  splitEnvelope,
} from './profile';

export type NcLine = [code: string, note: string];
export type MessageLevel = 'err' | 'warn' | 'info' | 'ok';
export type ProjectMessage = [level: MessageLevel, text: string];
export interface GeneratedPrograms {
  op1: NcLine[];
  op2: NcLine[];
  msgs: ProjectMessage[];
  geo: { g1: Profile; g2: Profile; e1: Envelope; e2: Envelope };
}
type Push = (code: string, note?: string) => void;
type Say = (level: MessageLevel, text: string) => void;
interface NumericGroove {
  zl: number;
  w: number;
  d: number;
}
interface NumericThread {
  m: number;
  p: number;
  zs: number;
  ze: number;
}
interface ModalState {
  g: string;
  x: number;
  z: number;
}

// 피치별 [나사산 높이(반경), G76 첫 절입 Q(μm)]  — 골지름 = M − 2×높이
// P1.5: 0.35+0.20+0.14+0.10+0.05+0.05 = 0.89 (2026 자료)
// P2.0: 0.35+0.25+0.20+0.15+0.10+0.10+0.04 = 1.19
export const THR: Record<number, [height: number, firstCut: number]> = {
  1: [0.6, 250],
  1.5: [0.89, 350],
  2: [1.19, 350],
};
export const PITCHES = [1, 1.5, 2];
export function thrCalc(r: { m: Cell; p: Cell; ze: Cell }, thrOver: number): string {
  if (!(+r.m > 0 && +r.p > 0)) return '';
  const d = thrData(+r.p);
  return `X${fmt(+r.m - 2 * d.h)} Z${fmt(+r.ze - thrOver)} P${Math.round(d.h * 1000)} Q${d.q}`;
}
export function thrData(p: number) {
  const k = THR[+p];
  if (k) return { h: k[0], q: k[1] };
  return { h: Math.round(0.5953 * p * 100) / 100, q: 350 };
}
export function primNote(pr: Prim) {
  if (pr.corner === 'C') return `모따기 C${fmt(pr.cv!)}`;
  if (pr.corner === 'R' && pr.k === 'A')
    return `모서리 R${fmt(pr.R)} (${pr.dir === 'G03' ? '볼록 → G03 반시계' : '오목 → G02 시계'})`;
  if (pr.pocketFill) return '오목 원호 구간은 직선으로 처리 (정삭 후 별도 가공)';
  if (pr.k === 'A') return `원호 R${fmt(pr.R)} 가공 (${pr.dir === 'G03' ? '볼록: G03 반시계' : '오목: G02 시계'})`;
  if (Math.abs(pr.a.z - pr.b.z) < 1e-6) return `X방향 직선 (단면/단차, ∅${fmt(pr.b.r * 2)}까지)`;
  if (Math.abs(pr.a.r - pr.b.r) < 1e-6) return `Z방향 직선 (∅${fmt(pr.b.r * 2)} 바깥지름)`;
  return '테이퍼 직선 가공';
}
export function emitPrims(push: Push, prims: Prim[], st: ModalState) {
  prims.forEach((pr) => {
    const X = pr.b.r * 2,
      Z = pr.b.z;
    const dx = fmt(X) !== fmt(st.x),
      dz = fmt(Z) !== fmt(st.z);
    if (!dx && !dz) return;
    const w: string[] = [];
    if (pr.k === 'L') {
      if (st.g !== 'G01') w.push('G01');
      st.g = 'G01';
    } else {
      w.push(pr.dir);
      st.g = pr.dir;
    }
    if (dx) w.push('X' + fmt(X));
    if (dz) w.push('Z' + fmt(Z));
    if (pr.k === 'A') w.push('R' + fmt(pr.R));
    st.x = X;
    st.z = Z;
    push(w.join(' '), primNote(pr));
  });
}
// 1차 형상의 마지막 바깥지름 구간을 Z-40에서 끝나도록 맞춤
export function fixOp1(segs: Segment[], msg?: Say): Segment[] {
  const s = segs.map((x) => ({ ...x }));
  if (!s.length) return s;
  const last = s[s.length - 1],
    prev = s.length > 1 ? s[s.length - 2] : { x: 0, z: 0 };
  const horiz = last.t === 'G01' && Math.abs(nz(last.x, 0) - nz(prev.x, 0)) < 1e-9 && s.length > 1;
  if (horiz) {
    if (Math.abs(nz(last.z, 0) - CHUCK_Z) > 1e-9) {
      msg?.('info', `[1차] 척킹부 바깥지름 끝을 Z${fmt(nz(last.z, 0))} → Z${fmt(CHUCK_Z)}(고정)으로 맞췄습니다.`);
      last.z = CHUCK_Z;
    }
  } else if (nz(last.z, 0) > CHUCK_Z) s.push({ t: 'G01', x: last.x, z: CHUCK_Z, r: '', ct: '', cv: '' });
  return s;
}
// 좌표값(X Z U W R I K)의 정수에 소수점 붙이기: X55 → X55.  Z-40 → Z-40.  X0 → X0.  (0도 소수점, 괄호 설명 제외)
// 표에서 온 값은 숫자가 아닐 수 있다. 다 채워진 줄만 숫자로 바꿔 쓴다
const numeric = <K extends string>(row: Record<K, Cell>) =>
  Object.fromEntries(Object.entries(row).map(([k, v]) => [k, v === '' ? NaN : Number(v)])) as Record<K, number>;
const validGrooves = (rows: Groove[]): NumericGroove[] =>
  rows.map((r) => numeric<'zl' | 'w' | 'd'>({ ...r })).filter((g) => isFinite(g.zl) && g.w > 0 && g.d > 0);
const validThreads = (rows: Thread[]): NumericThread[] =>
  rows
    .map((r) => numeric<'m' | 'p' | 'zs' | 'ze'>({ ...r }))
    .filter((t) => t.m > 0 && t.p > 0 && isFinite(t.zs) && isFinite(t.ze));
export function decPoint(code: string) {
  const k = code.indexOf('('),
    body = k < 0 ? code : code.slice(0, k),
    tail = k < 0 ? '' : code.slice(k);
  return (
    body.replace(/([XZUWRIK])(-?\d+)(?![\d.])/g, (_, a: string, n: string) => a + (+n === 0 ? '0' : n) + '.') + tail
  ); // 0도 소수점: X0. Z0. U0. W0. (사용자 지시 2026-11-27)
}
export function generate(prj: TurningProject): GeneratedPrograms {
  const S = prj.s,
    T = S.tools,
    msgs: ProjectMessage[] = [];
  const msg: Say = (l, t) => msgs.push([l, t]);
  const sx = S.stockD + 5,
    sz = S.startZ;
  const tt = (k: TurningToolKey) => String(T[k].t).padStart(2, '0');
  const onum = (o: string) => 'O' + String(o).replace(/^O/i, '').padStart(4, '0');
  const segs1 = fixOp1(prj.op1.segs, msg);
  const g1 = expandProfile(segs1),
    g2 = expandProfile(prj.op2.segs);
  // 홈 시작점 X = 홈 왼쪽 구간의 지름(홈 왼쪽 Z보다 왼쪽에 있는 첫 점의 X) + 5  (사용자 지시 2026-11-27)
  const grooveX = (segs: Segment[], prims: Prim[], g: NumericGroove, op: string) => {
    // 홈 왼쪽 벽 위 지름: 홈 왼쪽 Z에 있는 단차 점 중 최대 지름, 없으면 왼쪽 첫 점의 지름 (테이퍼는 시작 지름)
    const at = segs.filter((p) => Math.abs(nz(p.z, 0) - g.zl) < 1e-6).map((p) => nz(p.x, 0));
    const s = segs.find((p) => nz(p.z, 0) < g.zl - 1e-6);
    const L = at.length ? Math.max(...at) : s ? nz(s.x, 0) : S.stockD;
    const R = maxDiaIn(prims, g.zl, 0);
    if (R > L + 1e-6)
      msg(
        'warn',
        `[${op}] 홈 Z${fmt(g.zl)}: 오른쪽 지름 ∅${fmt(R)}이(가) 왼쪽 지름 ∅${fmt(L)}보다 큽니다 – 시작점 X를 확인하세요.`,
      );
    return Math.max(L, g.d) + GROOVE_SAFE;
  };
  if (prj.s.chuckL > -CHUCK_Z)
    msg('warn', `척킹부 길이(${fmt(prj.s.chuckL)})가 1차 외경 가공 끝 Z${fmt(CHUCK_Z)}보다 깁니다.`);
  g1.errs.forEach((e) => msg('err', '[1차] ' + e));
  g1.warns.forEach((e) => msg('warn', '[1차] ' + e));
  g2.errs.forEach((e) => msg('err', '[2차] ' + e));
  g2.warns.forEach((e) => msg('warn', '[2차] ' + e));
  const e1 = splitEnvelope(g1.prims),
    e2 = splitEnvelope(g2.prims);
  e1.errs.forEach((e) => msg('err', '[1차] ' + e));
  e2.errs.forEach((e) => msg('err', '[2차] ' + e));
  const res: GeneratedPrograms = { op1: [], op2: [], msgs, geo: { g1, g2, e1, e2 } };
  const Lp = S.partL,
    L1 = S.chuckL;
  if (S.stockL < Lp) msg('err', '소재 길이가 제품 길이보다 짧습니다.');
  const end1 = g1.end,
    end2 = g2.end;
  if (prj.op1.segs.length && end1.z > -L1 + 1e-6)
    msg('warn', `[1차] 형상이 척킹부 길이(${fmt(L1)})까지 가공되지 않습니다 (끝 Z${fmt(end1.z)}).`);
  if (prj.op2.segs.length && end2.z > -(Lp - L1) + 1e-6)
    msg(
      'warn',
      `[2차] 형상 끝 Z${fmt(end2.z)}이(가) 2차 가공 길이 Z${fmt(-(Lp - L1))}(= ${fmt(Lp)} − ${fmt(L1)})에 못 미칩니다.`,
    );
  [...g1.prims, ...g2.prims].forEach((p) => {
    if (p.b.r * 2 > S.stockD + 1e-6) msg('err', `지름 ∅${fmt(p.b.r * 2)}이(가) 소재 지름보다 큽니다.`);
  });

  const toolHead = (push: Push, key: TurningToolKey, cm: string) => {
    const t = T[key];
    push(`T${tt(key)}00`, `${t.t}번 공구 선택 – ${cm}`);
    push(
      `${t.css ? 'G96' : 'G97'} S${fmt(t.s)} M03`,
      t.css ? `절삭속도 일정 제어 ${fmt(t.s)}m/min, 주축 정회전` : `회전수 일정 제어 ${fmt(t.s)}rpm, 주축 정회전`,
    );
  };
  const approach = (push: Push, key: TurningToolKey, x: number, z: number, what: string) =>
    push(
      `G00 X${fmt(x)} Z${fmt(z)} T${tt(key)}${tt(key)} M08`,
      `${what} (X${fmt(x)}, Z${fmt(z)})로 급속 이동, 공구 보정 ${tt(key)}번, 절삭유 ON`,
    );
  const home = (push: Push) => push('G28 U0 W0 M09', '기계 원점 복귀 (현재 위치 경유), 절삭유 OFF');

  const g71 = (push: Push, env: Envelope) => {
    push(
      `G71 U${fmt(S.g71d)} R${fmt(S.g71e)}`,
      `황삭 사이클(G71) – 1회 절입량 ${fmt(S.g71d)}mm(반경), 도피량 ${fmt(S.g71e)}mm`,
    );
    push(
      `G71 P100 Q200 U${fmt(S.allowU)} W${fmt(S.allowW)} F${fmt(T.rough.f)}`,
      `N100~N200 형상, 정삭 여유 X${fmt(S.allowU)}(지름)·Z${fmt(S.allowW)}, 이송 ${fmt(T.rough.f)}mm/rev`,
    );
    push('N100 G00 X0', '형상 시작 – X축 중심(X0)으로 (G71 첫 블록은 X만 지령)');
    push('G01 Z0', '가공 원점 Z0으로 이동');
    emitPrims(push, mergeLines(env.rough), { g: 'G01', x: 0, z: 0 });
    push(`N200 G01 X${fmt(sx)}`, '형상 끝 – 소재 밖으로 빠져나옴');
  };
  const finish = (push: Push, env: Envelope, cm: string) => {
    toolHead(push, 'finish', cm);
    approach(push, 'finish', sx, sz, '정삭 시작점');
    push(`G70 P100 Q200 F${fmt(T.finish.f)}`, `정삭 사이클(G70) – N100~N200 형상대로 다듬질, 이송 ${fmt(T.finish.f)}`);
    let cur = { x: sx, z: sz },
      first = true;
    env.pockets.forEach((pk) => {
      const pp = pocketPasses(pk, S.pocketStep);
      const D = pk.L * 2,
        ax = D + 2;
      msg(
        'info',
        `오목 원호 Z${fmt(pk.start.z)} ~ Z${fmt(pk.end.z)} (∅${fmt(D)}, 깊이 ${fmt(pp.depth)}): G71에서는 직선으로 처리하고 정삭(G70) 후 T${tt('finish')}로 ${pp.n > 1 ? pp.n + '회 나누어 ' : ''}별도 가공합니다.`,
      );
      if (pp.depth > 1 && pp.n === 1)
        msg('warn', `오목 구간 깊이 ${fmt(pp.depth)}mm – 정삭 공구 1회 가공으로는 깊습니다.`);
      pp.passes.forEach((pr, pi) => {
        const s0 = pr[0].a;
        if (first) {
          push(`G00 X${fmt(ax)} Z${fmt(s0.z)}`, `오목 원호 시작점 위(∅${fmt(D)}+2)로 급속 이동`);
          first = false;
        } else {
          if (ax > cur.x + 1e-9) push(`G00 X${fmt(ax)}`, '다음 오목 구간 높이로 후퇴');
          push(`G00 Z${fmt(s0.z)}`, `오목 원호 시작점 Z${fmt(s0.z)}로 이동`);
        }
        push(
          `G01 X${fmt(s0.r * 2)}`,
          `원호 시작점 ∅${fmt(s0.r * 2)}까지 절입${pp.n > 1 ? ` (${pi + 1}/${pp.n}회)` : ''}`,
        );
        const st = { g: 'G01', x: s0.r * 2, z: s0.z };
        emitPrims(push, pr, st);
        push(`G01 X${fmt(ax)}`, '원호 가공 후 X방향 후퇴');
        cur = { x: ax, z: st.z };
      });
    });
    home(push);
  };
  // fromRight(1차): 공구 왼쪽 모서리 기준, 시작 Z = 홈 오른쪽 끝 − 공구폭(zl+w−4), 폭 > 4면 W−로 넓힘 (사용자 지시 2026-12-09: 홈 Z-6~-11 → G00 X54. Z-10. … W-1.)
  const grooveBlk = (
    push: Push,
    grooves: NumericGroove[],
    apx: (g: NumericGroove) => number,
    cm: string,
    fromRight?: boolean,
  ) => {
    toolHead(push, 'groove', cm);
    let cur = 0;
    const sg = fromRight ? -1 : 1,
      side = fromRight ? '오른쪽' : '왼쪽';
    grooves
      .slice()
      .sort((a, b) => b.zl - a.zl)
      .forEach((g, gi) => {
        const ax = apx(g),
          d = g.d,
          w = g.w,
          tw = GROOVE_W,
          gz = fromRight ? g.zl + g.w - tw : g.zl;
        if (w < tw - 1e-9) msg('err', `홈 폭 ${fmt(w)}이(가) 홈 공구 폭 ${fmt(tw)}보다 좁습니다.`);
        if (gi === 0)
          approach(
            push,
            'groove',
            ax,
            gz,
            fromRight
              ? '홈 가공 시작점(홈 오른쪽 끝 − 공구 폭 4, 홈 왼쪽 지름보다 X 5mm 위)'
              : '홈 가공 시작점(홈의 왼쪽 Z, 홈 왼쪽 지름보다 X 5mm 위)',
          );
        else {
          if (ax > cur + 1e-9) {
            push(`G00 X${fmt(ax)}`, '다음 홈 높이로 후퇴');
            push(`Z${fmt(gz)}`, `다음 홈 ${side} 위로 이동`);
          } else {
            push(`G00 Z${fmt(gz)}`, `다음 홈 ${side} 위로 이동`);
            if (ax < cur - 1e-9) push(`X${fmt(ax)}`, '');
          }
        }
        push(`G01 X${fmt(d)} F${fmt(T.groove.f)}`, `홈 지름 ∅${fmt(d)}까지 절입 (가공 끝점)`);
        push(`G04 P${fmt(S.dwell)}`, `${fmt(S.dwell / 1000)}초 일시 정지(드웰) – 홈 바닥 다듬질`);
        push(`X${fmt(ax)}`, '가공 시작점 높이로 복귀');
        const rem = w - tw;
        if (rem > 1e-6) {
          const n = Math.ceil(rem / tw - 1e-9),
            step = rem / n;
          for (let k = 0; k < n; k++) {
            push(
              `W${fmt(sg * step)}`,
              `Z방향 ${sg < 0 ? '−' : '+'}${fmt(step)} 이동 (홈 폭 ${fmt(w)} > 공구 폭 ${fmt(tw)})`,
            );
            push(`X${fmt(d)}`, '홈 지름까지 절입');
            push(`G04 P${fmt(S.dwell)}`, '드웰');
            push(`X${fmt(ax)}`, '복귀');
          }
        }
        cur = ax;
      });
    home(push);
  };

  /* ---------- 1차 가공 ---------- */
  {
    const out = res.op1,
      push: Push = (c, n) => out.push([c, n || '']);
    const blocks: NcLine[][] = [];
    let B: NcLine[] = [];
    const bp: Push = (c, n) => B.push([c, n || '']);
    let mnR = Infinity;
    g1.prims.forEach((p) =>
      [p.a, ...primPts(p, 0.1)].forEach((q) => {
        if (q.z <= -3) mnR = Math.min(mnR, q.r);
      }),
    );
    const direct = !isFinite(mnR) || S.stockD / 2 - mnR <= S.directMax + 1e-9;
    toolHead(bp, 'rough', '척킹부 바깥지름 가공');
    approach(bp, 'rough', sx, sz, '시작점');
    let face = false;
    if (S.faceOn && S.faceZ > 0) {
      const step = S.faceStep > 0 ? S.faceStep : 1;
      const zs: number[] = [];
      for (let z = S.faceZ; z > 1e-9; z = Math.round((z - step) * 1000) / 1000) zs.push(z);
      zs.push(0);
      bp(`G94 X-2 Z${fmt(zs[0])} F${fmt(T.rough.f)}`, '단면 절삭 사이클(G94) – X-2까지 단면 가공');
      zs.slice(1).forEach((z) => bp(`Z${fmt(z)}`, `단면 Z${fmt(z)}까지 (G94 반복)`));
      face = true;
    }
    if (prj.op1.segs.length) {
      if (direct) {
        bp('G00 X0', 'X축 원점(중심)으로 이동');
        bp(`G01 Z0${face ? '' : ' F' + fmt(T.rough.f)}`, 'Z축 원점으로 절삭 이송');
        const st = { g: 'G01', x: 0, z: 0 };
        emitPrims(bp, mergeLines(g1.prims), st);
        bp(`${st.g === 'G01' ? '' : 'G01 '}X${fmt(sx)}`, '소재 밖으로 빠져나옴');
        home(bp);
        blocks.push(B);
        if (e1.pockets.length) msg('warn', '[1차] 오목 구간이 있지만 1차는 직접 가공(T01)으로 처리됩니다.');
      } else {
        msg('info', `[1차] 외경 절입량이 커서(${fmt(S.stockD / 2 - mnR)}mm) G71 황삭 + G70 정삭으로 생성했습니다.`);
        g71(bp, e1);
        home(bp);
        blocks.push(B);
        B = [];
        finish(bp, e1, '척킹부 정삭');
        blocks.push(B);
      }
    } else {
      home(bp);
      blocks.push(B);
    }
    const gr1 = validGrooves(prj.op1.grooves);
    // 1차 홈도 2차와 같이: 시작 X = 홈 자리의 바깥지름(보통 ∅49) + 5
    if (gr1.length) {
      B = [];
      grooveBlk(bp, gr1, (g) => grooveX(segs1, g1.prims, g, '1차'), '척킹부 홈', true);
      blocks.push(B);
    }
    push('%', '');
    push(onum(S.o1), '프로그램 번호 – 1차 가공(척킹부)');
    push('G28 U0 W0', '기계 원점 복귀');
    push(`G50 S${fmt(S.smax)}`, `주축 최고 회전수 ${fmt(S.smax)}rpm 제한`);
    blocks.forEach((b, i) => {
      b.forEach((l) => out.push(l));
      if (i < blocks.length - 1) push('M00', '프로그램 정지 (공구 가공 끝 – 칩 제거·치수 확인 후 재시작)');
    });
    push('M05', '주축 정지');
    push('M00', '프로그램 정지 – 1차 가공 끝. 소재를 돌려 물리고 2차 원점(Z0) 설정 후 시작 → 2차 가공으로 이어짐');
    push('%', '');
  }

  /* ---------- 2차 가공 ---------- */
  {
    const out = res.op2,
      push: Push = (c, n) => out.push([c, n || '']);
    const blocks: NcLine[][] = [];
    let B: NcLine[] = [];
    const bp: Push = (c, n) => B.push([c, n || '']);
    if (prj.op2.segs.length) {
      toolHead(bp, 'rough', '황삭');
      approach(bp, 'rough', sx, sz, '황삭 시작점');
      g71(bp, e2);
      home(bp);
      blocks.push(B);
      B = [];
      finish(bp, e2, '정삭');
      blocks.push(B);
    }
    const gr2 = validGrooves(prj.op2.grooves);
    if (gr2.length) {
      B = [];
      grooveBlk(bp, gr2, (g) => grooveX(prj.op2.segs, g2.prims, g, '2차'), '홈');
      blocks.push(B);
      gr2.forEach((g) => {
        const m = maxDiaIn(g2.prims, g.zl, g.zl + g.w);
        if (m && g.d >= m - 1e-6)
          msg('warn', `홈 Z${fmt(g.zl)}: 홈 지름 ∅${fmt(g.d)}이(가) 바깥지름(∅${fmt(m)}) 이상입니다.`);
      });
    }
    const th = validThreads(prj.op2.threads);
    if (th.length) {
      B = [];
      toolHead(bp, 'thread', '나사');
      let cur = 0;
      th.forEach((t, i) => {
        const d = thrData(t.p),
          root = t.m - 2 * d.h,
          zs = THREAD_Z,
          ze = t.ze - S.thrOver,
          x0 = t.m + 2;
        const front = maxDiaIn(g2.prims, +t.zs + 1e-3, 0);
        if (front > root + 1e-6)
          msg(
            'warn',
            `나사 M${fmt(t.m)} 앞쪽에 골지름(∅${fmt(root)})보다 큰 지름 ∅${fmt(front)}이 있어 Z5에서 시작하면 깎입니다.`,
          );
        if (i === 0) approach(bp, 'thread', x0, zs, `나사 시작점 – X = 바깥지름(M${fmt(t.m)}) + 2`);
        else {
          if (x0 > cur + 1e-9) bp(`G00 X${fmt(x0)}`, '');
          bp(`G00 Z${fmt(zs)}`, '다음 나사 시작점');
          if (x0 < cur - 1e-9) bp(`X${fmt(x0)}`, '');
        }
        const P = String(S.g76p);
        bp(
          `G76 P${P} Q${fmt(S.g76q)}`,
          `나사 사이클 ① – 다듬질 ${+P.slice(0, 2)}회, 면취 ${+P.slice(2, 4) / 10}리드, 나사산 ${+P.slice(4, 6)}°, 최소 절입 ${fmt(S.g76q / 1000)}mm`,
        );
        bp(
          `G76 X${fmt(root)} Z${fmt(ze)} P${Math.round(d.h * 1000)} Q${d.q} F${Number.isInteger(+t.p) ? (+t.p).toFixed(1) : fmt(t.p)}`,
          `나사 사이클 ② – 골지름 ${fmt(t.m)}−2×${fmt(d.h)}=${fmt(root)}, Z=나사 끝(${fmt(t.ze)})−${fmt(S.thrOver)}, 산 높이 ${fmt(d.h)}, 첫 절입 ${fmt(d.q / 1000)}, 피치 ${fmt(t.p)}`,
        );
        cur = x0;
        const md = diaAt(g2.prims, (t.zs + t.ze) / 2);
        if (md != null && Math.abs(md - t.m) > 0.01)
          msg(
            'warn',
            `나사 M${fmt(t.m)} 구간의 형상 지름이 ∅${fmt(md)}입니다. 형상 지름을 나사 바깥지름과 같게 입력하세요.`,
          );
        if (!gr2.some((g) => Math.abs(g.zl + g.w - t.ze) < 0.01 || (ze >= g.zl - 1e-6 && ze <= g.zl + g.w + 1e-6)))
          msg('warn', `나사 끝 Z${fmt(ze)}이(가) 도피홈 안에 있지 않습니다. 나사 끝 Z와 홈 위치를 확인하세요.`);
      });
      home(bp);
      blocks.push(B);
    }
    push('%', '');
    push(onum(S.o2), '프로그램 번호 – 2차 가공');
    push('G28 U0 W0', '기계 원점 복귀');
    push(`G50 S${fmt(S.smax)}`, `주축 최고 회전수 ${fmt(S.smax)}rpm 제한`);
    blocks.forEach((b, i) => {
      b.forEach((l) => out.push(l));
      if (i < blocks.length - 1) push('M00', '프로그램 정지 (공구 가공 끝 – 칩 제거·치수 확인 후 재시작)');
    });
    push('M05', '주축 정지');
    push('M30', '프로그램 끝 (리셋 · 처음으로 되감기)');
    push('%', '');
  }
  [res.op1, res.op2].forEach((a) =>
    a.forEach((l) => {
      l[0] = decPoint(l[0]);
    }),
  );
  if (!prj.op2.segs.length)
    msg('warn', '2차 가공 형상이 비어 있습니다. 도면 PDF를 열거나 왼쪽 표에 좌표를 입력하세요.');
  else if (!msgs.some((m) => m[0] === 'err'))
    msg('ok', '프로그램이 생성되었습니다. ‘가공 시뮬레이션’ 탭에서 확인하세요.');
  return res;
}
