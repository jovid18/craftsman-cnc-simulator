import type { ProgramTexts } from './turning/simulation';

// 틀린 학생 G코드에서, 정답의 줄로 바꿔야 합격하는 곳을 찾는다.
// 글자가 달라도 결과가 같은 줄은 다시 가공해 보고 뺀다

type Op = 1 | 2;
/** 학생의 at번째 줄부터 count줄을 정답의 lines로 바꾼다. count가 0이면 그 앞에 빠뜨린 줄이다 */
export interface AnswerLines {
  op: Op;
  at: number;
  count: number;
  lines: string[];
}

// 이보다 닮지 않았으면 다른 방법으로 깎은 것이라 줄끼리 견주지 않는다
const ALIKE = 0.7;
const MAX_TRIES = 20;
// 이보다 길면 한 줄의 실수가 아니다
const MAX_LINES = 12;

// 설명·빈칸·줄 번호와 G01/G1, 10./10.0처럼 뜻이 같은 차이는 없앤다. 소수점이 빠진 것은 뜻이 다르다
const plain = (line: string) =>
  line
    .replace(/\([^)]*\)|;.*/g, '')
    .toUpperCase()
    .replace(/\s+/g, '')
    .replace(/^N\d+/, '')
    .replace(/([A-Z])([-+]?[\d.]+)/g, (_, word: string, n: string) =>
      n.includes('.') ? `${word}${Number(n)}.` : 'GMTHD'.includes(word) ? `${word}${Number(n)}` : word + n,
    );

/** 두 G코드에서 다른 곳. 많이 다르면 null */
function differences(op: Op, student: string, answer: string): AnswerLines[] | null {
  const rows = (text: string) =>
      text.split(/\r?\n/).flatMap((line, at) => (plain(line) ? [{ at, line, key: plain(line) }] : [])),
    a = rows(student),
    b = rows(answer),
    // 뒤에서부터 센 가장 긴 공통 줄 수
    same = Array.from({ length: a.length + 1 }, () => new Uint16Array(b.length + 1));
  for (let i = a.length - 1; i >= 0; i--)
    for (let j = b.length - 1; j >= 0; j--)
      same[i][j] = a[i].key === b[j].key ? same[i + 1][j + 1] + 1 : Math.max(same[i + 1][j], same[i][j + 1]);
  if (same[0][0] < Math.max(a.length, b.length) * ALIKE) return null;

  const out: AnswerLines[] = [];
  for (let i = 0, j = 0; i < a.length || j < b.length;) {
    if (a[i] && a[i].key === b[j]?.key) {
      i++;
      j++;
      continue;
    }
    const [i0, j0] = [i, j];
    while ((i < a.length || j < b.length) && a[i]?.key !== b[j]?.key)
      if (j >= b.length || (i < a.length && same[i + 1][j] >= same[i][j + 1])) i++;
      else j++;
    const mine = a.slice(i0, i),
      right = b.slice(j0, j).map((r) => r.line);
    // 줄 수가 같으면 한 줄씩 견준다
    if (mine.length === right.length) out.push(...mine.map(({ at }, k) => ({ op, at, count: 1, lines: [right[k]] })));
    else {
      const at = mine[0]?.at ?? (i0 ? a[i0 - 1].at + 1 : 0);
      out.push({ op, at, count: mine.length ? mine.at(-1)!.at - at + 1 : 0, lines: right });
    }
  }
  return out;
}

function replaceLines(texts: ProgramTexts, changes: AnswerLines[]): ProgramTexts {
  const of = (op: Op) => {
    const lines = texts[op].split(/\r?\n/);
    for (const c of changes.filter((x) => x.op === op).sort((x, y) => y.at - x.at))
      lines.splice(c.at, c.count, ...c.lines);
    return lines.join('\n');
  };
  return { 1: of(1), 2: of(2) };
}

/** passes는 G코드를 끝까지 가공해 합격인지 본다 */
export function answerLines(
  student: ProgramTexts,
  answer: ProgramTexts,
  passes: (texts: ProgramTexts) => boolean,
): AnswerLines[] {
  const [first, second] = ([1, 2] as const).map((op) => differences(op, student[op], answer[op]));
  if (!first || !second) return [];
  const all = [...first, ...second];
  let tries = 0;
  const good = (list: AnswerLines[]) => {
    if (++tries > MAX_TRIES) throw new RangeError();
    return passes(replaceLines(student, list));
  };
  // rest를 넣은 채로, list에서 꼭 있어야 하는 것만 남긴다. 절반씩 빼 보아 가공 횟수를 줄인다
  const needed = (list: AnswerLines[], rest: AnswerLines[]): AnswerLines[] => {
    if (!list.length || good(rest)) return [];
    if (list.length === 1) return list;
    const half = Math.ceil(list.length / 2),
      left = needed(list.slice(0, half), [...rest, ...list.slice(half)]);
    return [...left, ...needed(list.slice(half), [...rest, ...left])];
  };
  try {
    return all.length && good(all) ? needed(all, []).filter((c) => Math.max(c.count, c.lines.length) <= MAX_LINES) : [];
  } catch (e) {
    if (e instanceof RangeError) return [];
    throw e;
  }
}
