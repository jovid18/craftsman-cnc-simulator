import type { Operation } from '@/app/models/turning-project';
import { clock } from '@/app/services/grading';
import type { Check, CheckPlace } from '@/app/services/simulation';
import type { Suggestion } from '@/app/services/suggest';

type Level = 'err' | 'warn' | 'tip';
/** 한 줄을 이렇게 바꾸라는 추천. after가 비면 줄을 뺀다 */
export interface LineChange {
  before: string;
  after: string[];
  /** 떨어져 있는 줄이면, 어느 줄과 한 묶음인지 */
  link: string;
}
/** G코드의 한 곳에 대한 말 */
export interface LineNote {
  level: Level;
  text: string;
  at: Required<CheckPlace>;
  /** 문제는 그 줄 옆에 적을 말, 추천은 바꿀 줄 */
  rows: { line: number; says?: string; change?: LineChange }[];
  /** 추천이면 그 추천 */
  item?: Suggestion;
}
export interface LineMark {
  problems: { level: Level; text: string }[];
  change?: LineChange;
  /** 이 줄에서 적용하거나 무시할 추천. 여러 줄을 함께 고치는 추천은 첫 줄에만 있다 */
  picks: Suggestion[];
}

// 바로 그 줄 옆에 적으므로 몇 행인지는 뺀다
const ROW = /(\d차 )?\d+행( 근처)?[:,] /;
const RANK = { err: 0, warn: 1, tip: 2 };
const REASONS: Record<Suggestion['kind'], { full: string; short: string }> = {
  rapid: { full: '깎는 것이 없는 길입니다. 급속이송(G00)으로 움직이세요', short: '깎는 것이 없는 길' },
  approach: { full: '소재 바로 위까지는 빠르게 내려가세요', short: '빠르게 내려가기' },
  drop: {
    full: '이미 지나간 길을 한 번 더 돕니다. 다듬질하려는 것이 아니면 빼세요',
    short: '이미 지나간 길',
  },
  feed: { full: '이송을 정답만큼 올리세요. 공구에 무리가 없는지 확인하세요', short: '정답만큼 빠르게' },
};

/** 추천 묶음 위에 한 번만 적는 말 */
export function adviceTitle({ kind, edits, seconds }: Suggestion): string {
  const many =
    kind === 'drop'
      ? `${edits.filter((e) => !e.after).length}줄 빼기`
      : edits.length > 1 && `${edits.length}줄 함께 바꾸기`;
  return [REASONS[kind].short, many, `${clock(seconds)} 단축`].filter(Boolean).join(' · ');
}

function adviceNote(
  item: Suggestion,
  ops: Operation[],
  whole: Map<string, { before: string; after: string }>,
): LineNote {
  const { kind, op, from, to, seconds, tool, edits } = item,
    where = [
      ops.length > 1 && `${op}차`,
      kind === 'feed' && `T${String(tool).padStart(2, '0')}`,
      from === to || kind === 'feed' ? `${from + 1}행` : `${from + 1}~${to + 1}행`,
    ]
      .filter(Boolean)
      .join(' '),
    saved = `${clock(seconds)} 단축`;
  return {
    level: 'tip',
    item,
    at: { op, line: from },
    text: `${where}: ${REASONS[kind].full} (${saved})`,
    rows: edits.map(({ line }, i) => {
      const { before, after } = whole.get(`${op}-${line}`)!;
      // 까닭은 묶음 위에 있으므로, 앞줄과 떨어진 줄에만 어느 줄과 함께인지 적는다
      const link = i && line !== edits[i - 1].line + 1 ? `${edits[0].line + 1}행과 함께 바뀝니다` : '';
      return { line, change: { before, after: after ? after.split('\n') : [], link } };
    }),
  };
}

/** 줄을 아는 문제와 추천을 급한 것부터, 그다음에는 줄 순서로 모은다 */
export function lineNotes(checks: Check[], advice: Suggestion[], ops: Operation[]): LineNote[] {
  const found = checks.flatMap(([level, text, at]): LineNote[] =>
    at && level !== 'ok'
      ? [{ level, text, at: { op: at.op ?? 1, line: at.line }, rows: [{ line: at.line, says: text.replace(ROW, '') }] }]
      : [],
  );
  // 같은 줄을 두 번 고치면 처음과 마지막만 비교한다
  const whole = new Map<string, { before: string; after: string }>();
  for (const { op, line, before, after } of advice.flatMap((item) => item.edits)) {
    const key = `${op}-${line}`;
    whole.set(key, { before: whole.get(key)?.before ?? before, after });
  }
  return [...found, ...advice.map((item) => adviceNote(item, ops, whole))].sort(
    (a, b) => RANK[a.level] - RANK[b.level] || a.at.op - b.at.op || a.at.line - b.at.line,
  );
}

export function lineMarks(notes: LineNote[], op: Operation): Map<number, LineMark> {
  const marks = new Map<number, LineMark>();
  for (const { level, at, rows, item } of notes) {
    if (at.op !== op) continue;
    for (const { line, says, change } of rows) {
      const mark = marks.get(line) ?? { problems: [], picks: [] };
      if (says) mark.problems.push({ level, text: says });
      mark.change ??= change;
      if (item && line === rows[0].line) mark.picks.push(item);
      marks.set(line, mark);
    }
  }
  return marks;
}
