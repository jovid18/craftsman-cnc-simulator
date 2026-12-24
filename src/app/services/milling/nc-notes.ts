import { type MillingProgram, toolOf } from './build';
import { levels, num, tip } from './gcode';
import { orderList, pkTool, XTYPES } from './settings';

const pad = (n: number) => String(n).padStart(2, '0');
const word = (line: string, letter: string) => line.match(new RegExp(`${letter}(-?[\\d.]+)`))?.[1];
const place = (line: string) =>
  ['X', 'Y']
    .filter((k) => word(line, k))
    .map((k) => k + word(line, k))
    .join(' ');

const CYCLE: Record<string, (line: string) => string> = {
  G81: (l) => `드릴 사이클(G81) – Z${word(l, 'Z')}까지 한 번에 뚫기`,
  G82: (l) => `카운터보어 사이클(G82) – Z${word(l, 'Z')}까지 깎고 바닥에서 잠깐 멈춤`,
  G83: (l) => `펙 드릴 사이클(G83) – Z${word(l, 'Z')}까지 ${word(l, 'Q')}mm씩 나누어 뚫기`,
  G84: (l) => `탭 사이클(G84) – Z${word(l, 'Z')}까지 나사 내기`,
  G85: (l) => `리머 사이클(G85) – Z${word(l, 'Z')}까지 다듬기`,
};
const FIXED: Record<string, string> = {
  '%': '프로그램의 시작과 끝 표시',
  'G40 G49 G80': '공구 지름 보정 · 길이 보정 · 고정 사이클 취소',
  G80: '고정 사이클 취소',
  'G00 Z100.': '공구를 Z100까지 급속으로 올림',
  M5: '주축 정지',
  M05: '주축 정지',
  M9: '절삭유 OFF',
  'G49 Z150.': '공구 길이 보정 취소, Z150까지 올림',
  M02: '프로그램 끝',
};
const MOVE: Record<string, string> = {
  G0: '급속 이동',
  G1: '직선 절삭',
  G2: '원호 절삭 (시계 방향)',
  G3: '원호 절삭 (반시계 방향)',
};

// G코드 한 줄마다 쉬운 설명. 이어지는 줄(모달)은 앞줄의 G코드를 따른다
export function explainLines({ lines, settings }: Pick<MillingProgram, 'lines' | 'settings'>): string[] {
  let move = 'G0',
    inCycle = false;
  return lines.map((raw) => {
    const line = raw.trim();
    if (line === 'G80') inCycle = false;
    if (FIXED[line]) return FIXED[line];
    if (/^O\d/.test(line)) return '프로그램 번호';
    if (/M06/.test(line)) {
      const { name, t } = toolOf(settings, Number(word(line, 'T')));
      return `T${pad(t.no)} ${name} Ø${t.d}(으)로 공구 교환`;
    }
    if (/^S\d+ M3$/.test(line)) return `주축 정회전 ${word(line, 'S')}rpm`;
    if (line.startsWith('G90 G54')) return `절대 좌표 · 공작물 좌표계 G54, ${place(line)}(으)로 급속 이동`;
    if (line.startsWith('G43')) return `공구 길이 보정 H${word(line, 'H')}, Z${word(line, 'Z')}까지 내려옴, 절삭유 ON`;
    const cycle = Object.keys(CYCLE).find((g) => line.includes(g));
    if (cycle) {
      inCycle = true;
      return CYCLE[cycle](line);
    }
    if (inCycle) return `${place(line)}(으)로 옮겨 같은 사이클 반복`;
    move = line.match(/^G[0-3]\b/)?.[0] ?? move;
    const z = word(line, 'Z');
    if (z) return `${MOVE[move]}으로 Z${z}까지 ${move === 'G0' ? '이동' : '내려감'}`;
    const r = word(line, 'R');
    return `${MOVE[move]} → ${place(line)}${r ? `, 반지름 ${r}` : ''}`;
  });
}

// 프로그램 구성 설명. `백틱` 안은 코드 모양으로 보여 준다
export function describeProgram({ project, settings: set, paths }: MillingProgram): string[] {
  const { t1, t3, t5 } = set,
    pk = pkTool(set),
    order = orderList(set),
    top = +project.stock.top! || 0;
  const holes = (project.holes || []).map((h) => `X${h.x} Y${h.y}`).join(', ');
  const outer =
    paths.outer &&
    project.outer &&
    `T${t5.no} 외곽: 소재 밖 X${num(paths.outer.startX - set.lead)} Y${project.outer.entryY}에서 진입(XY회피 ${set.lead}), 동심원 ${paths.outer.offs.length}바퀴(공구중심 오프셋 ${paths.outer.offs.join(', ')}), 시계방향(하향), Z ${levels(project.outer.depth, set.stepDown).join(' → ')}`;
  const pockets = paths.pockets.map((p, i) => {
    const entry = p.open
      ? `열린 홈 — 깎인 외곽 쪽 X${p.entry[0]} Y${p.entry[1]}에서 내려가 옆으로`
      : `드릴점 X${p.entry[0]} Y${p.entry[1]}로`;
    return `T${(pk || t5).no} 포켓${i + 1}: ${entry} 진입, 안쪽→바깥 ${p.loops}바퀴(오프셋 ${p.offs.join(', ')}), 반시계(하향), Z ${levels(project.pockets![i].depth, set.stepDown).join(' → ')}`;
  });
  const extras = set.extra
    .filter((e) => e.use !== false)
    .map((e) => {
      const X = XTYPES[e.type],
        T = `T${pad(e.no)}`,
        z = +e.z! || 0;
      if (e.type === 'face')
        return `${T} 페이스 밀 Ø${e.d}: 윗면 Z${num(z)}을 오른쪽 → 왼쪽 한 방향(피치 ${e.ov}% = ${num((e.d * e.ov!) / 100)}), 줄마다 오른쪽 밖에서 내려가 왼쪽 밖까지 절삭 후 R점 높이로 복귀${top ? ` — 소재 윗면 Z${num(top)}에서 ${num(top - z)} 절삭` : ''} — 공구 번호와 상관없이 맨 먼저`;
      if (e.type === 'fin')
        return `${T} 정삭 엔드밀 Ø${e.d}: 외곽·포켓을 형상에서 ${e.d / 2} 떨어진 경로로 한 바퀴(깊이 한 번에) — 황삭 T${t5.no}는 옆면 여유 ${set.finAllow}을 남김`;
      if (e.type === 'pk') return `${T} 포켓 엔드밀 Ø${e.d}: 외곽을 깎은 뒤 포켓을 형상 깊이까지 가공`;
      const tap = e.type === 'tap' ? ` 피치 ${e.pitch} → F${num(e.S * e.pitch!)}` : '',
        dwell = e.type === 'cbore' ? ` 드웰 P${e.dwell}` : '';
      return `${T} ${X.name} Ø${e.d}: \`${X.cyc.split(' ')[0]}\` 깊이 ${e.depth}${tap}${dwell} — 모든 드릴점`;
    });
  return [
    '`G40 G49 G80` 보정·고정사이클 취소',
    `T${t1.no} 센터드릴 Ø${t1.d}: \`G98 G81 Z-${t1.depth} R${set.appr}\` — 드릴점(${holes})`,
    `T${t3.no} 드릴 Ø${t3.d}: \`G83 Z${num(-(t3.depth + tip(t3)))} Q${t3.q}\` — 깊이 ${t3.depth} + 끝각 ${t3.ang}° 보정 ${tip(t3).toFixed(3)}`,
    ...(outer ? [outer] : []),
    ...pockets,
    ...extras,
    `${order.length ? `가공 순서 T${order.join(' → T')}` : '공구 번호 순서로 가공'}, ${pk ? `외곽(T${t5.no})을 다 깎은 뒤 포켓(T${pk.no})` : '같은 깊이는 외곽 → 포켓 순서'}, 끝: \`G49 Z150. M9 M05 M02\``,
  ];
}
