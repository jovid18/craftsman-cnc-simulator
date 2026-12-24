// 밀링과 선반의 가공 시뮬레이션이 함께 따르는 재생 규칙.
// 진행 위치(progress)의 단위는 기계마다 다르다. 밀링은 동작 수, 선반은 시간(초)이다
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
