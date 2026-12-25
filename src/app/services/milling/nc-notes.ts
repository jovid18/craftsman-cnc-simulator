import { type MillingProgram, toolOf } from './build';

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
