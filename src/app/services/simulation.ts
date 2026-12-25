// 밀링과 선반의 가공 시뮬레이션이 함께 따르는 재생 규칙.
// 진행 위치(progress)와 advance의 단위는 가공 시간(초)이다
export interface Simulation {
  readonly total: number;
  readonly progress: number;
  /** 지금 하고 있거나 방금 끝낸 G코드 줄 (0부터). 시작 전이면 null */
  readonly line: number | null;
  readonly finished: boolean;
  /** 조금 더 가공한다. 계속 재생할 수 있으면 true */
  advance(amount: number): boolean;
  reset(): void;
  seek(progress: number): void;
  seekLine(line: number): void;
  seekTool(tool: number): void;
  stepBack(): void;
  /** 한 줄 앞으로. true면 그 줄이 끝날 때까지 재생해야 한다 */
  stepForward(): boolean;
  end(): void;
  /** 사람이 재생을 멈췄다. 한 줄 실행도 끝낸다 */
  pause(): void;
}
// 문제가 있는 G코드 줄 (0부터). op는 선반의 1차·2차 가공이다
export interface CheckPlace {
  line: number;
  op?: 1 | 2;
}
// 검사 결과 한 줄
export type Check = readonly [level: 'ok' | 'warn' | 'err', text: string, at?: CheckPlace];

// 기계 상태 카드에 보일 값
export interface MachineStatus {
  motion: string;
  spindle: string;
  coolant: boolean;
}

export interface ToolBlock {
  tool: number;
  /** 0부터 세는 줄 번호 */
  start: number;
  end: number;
}
// 공구를 바꾸는 줄마다 프로그램을 나눈다. toolOf는 그 줄이 부르는 공구 번호를 돌려준다
export function toolBlocks(lines: string[], toolOf: (line: string) => number | null): ToolBlock[] {
  const blocks: ToolBlock[] = [];
  lines.forEach((line, i) => {
    const tool = toolOf(line),
      last = blocks.at(-1);
    if (tool != null && tool !== last?.tool) {
      if (last) last.end = i - 1;
      blocks.push({ tool, start: i, end: lines.length - 1 });
    }
  });
  return blocks;
}

// 공구별 요약 한 줄
export interface ToolUse {
  no: number;
  pill: string;
  name: string;
  work: string;
  spindle: string;
  feed: string;
  /** 깎으며 움직인 거리(mm)와 시간(초) */
  length: number;
  seconds: number;
  /** 0부터 세는 줄 번호 */
  start: number;
  end: number;
}
