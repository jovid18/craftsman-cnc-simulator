import type { Check, CheckPlace } from './simulation';

// 모의 정답과 학생 G코드를 채점할 때 밀링과 선반이 함께 쓰는 것

/** 이만큼까지는 같은 결과로 본다 (mm). 밀링은 옆면과 깊이, 선반은 지름과 길이 */
export const SAME_MM = 0.05;
// 정답보다 이만큼 더 걸리면 알린다
const SLOW_RATIO = 1.2;
const MAX_SHOWN = 5;

export interface ToolTime {
  no: number;
  name: string;
  /** 쓴 이송 속도 F */
  feeds: number[];
  /** 깎는 이송(G01·G02·G03)에 걸린 시간(초) */
  seconds: number;
}
/** 깎는 이송으로 움직였지만 깎은 것이 없는 줄 */
export interface Idle extends CheckPlace {
  /** 이미 깎은 곳을 또 지나갔다. 아니면 소재 밖이다 */
  again: boolean;
  seconds: number;
}
export interface Timing {
  /** 예상 가공 시간(초) */
  total: number;
  tools: ToolTime[];
  idles: Idle[];
}
/** G코드 하나를 끝까지 돌려 본 결과 */
export interface Inspection {
  errors: Check[];
  timing: Timing;
}

/** 도면에서 만든 모의 정답 */
export interface MadeAnswer<Job> {
  texts: Record<1 | 2, string>;
  /** 도면의 소재 크기를 넣은 값 */
  job: Job;
  /** 사람이 확인할 것 */
  notes: Check[];
}

export const hasError = (checks: Check[]) => checks.some(([level]) => level === 'err');

export function clock(seconds: number): string {
  const s = Math.round(seconds);
  return s < 60 ? `${s}초` : `${Math.floor(s / 60)}분${s % 60 ? ` ${s % 60}초` : ''}`;
}

// 같은 종류가 많으면 앞의 몇 개만 보이고 나머지는 개수로 알린다
export function shorten(checks: Check[], rest: string): Check[] {
  if (checks.length <= MAX_SHOWN) return checks;
  return [...checks.slice(0, MAX_SHOWN), [checks[0][0], `${rest} ${checks.length - MAX_SHOWN}곳 더 있습니다`]];
}

export class TimingLog {
  private tools = new Map<number, ToolTime>();
  private idles = new Map<string, Idle>();

  feed(no: number, name: string, f: number, seconds: number) {
    const row = this.tools.get(no) ?? { no, name, feeds: [], seconds: 0 };
    if (!row.feeds.includes(f)) row.feeds.push(f);
    row.seconds += seconds;
    this.tools.set(no, row);
  }
  idle(at: CheckPlace, again: boolean, seconds: number) {
    const key = `${at.op}|${at.line}|${again}`,
      row = this.idles.get(key) ?? { ...at, again, seconds: 0 };
    row.seconds += seconds;
    this.idles.set(key, row);
  }
  result(total: number): Timing {
    return {
      total,
      tools: [...this.tools.values()],
      idles: [...this.idles.values()].sort((a, b) => b.seconds - a.seconds),
    };
  }
}

export const idleSeconds = ({ idles }: Timing) => idles.reduce((sum, i) => sum + i.seconds, 0);

/** advised는 이송을 올리라고 이미 추천한 공구다 */
export function timeChecks(answer: Timing, student: Timing, advised: number[] = []): Check[] {
  const more = student.total - answer.total,
    compared = `정답 ${clock(answer.total)}, 학생 ${clock(student.total)}`,
    out: Check[] = [
      student.total > answer.total * SLOW_RATIO
        ? ['warn', `가공 시간이 정답보다 ${clock(more)} 더 걸립니다 (${compared})`]
        : ['ok', `가공 시간이 알맞습니다 (${compared})`],
    ];
  for (const tool of student.tools) {
    const same = answer.tools.find((t) => t.no === tool.no);
    if (!same) continue;
    const name = `T${String(tool.no).padStart(2, '0')} ${tool.name}`,
      list = (feeds: number[]) => feeds.map((f) => `F${f}`).join('·'),
      feeds = `학생 ${list(tool.feeds)}, 정답 ${list(same.feeds)}`;
    if (!advised.includes(tool.no) && Math.min(...tool.feeds) < Math.min(...same.feeds))
      out.push(['warn', `${name}: 이송이 느립니다 (${feeds})`]);
    if (Math.max(...tool.feeds) > Math.max(...same.feeds))
      out.push(['warn', `${name}: 이송이 정답보다 빠릅니다. 공구에 무리가 없는지 확인하세요 (${feeds})`]);
  }
  return out;
}
