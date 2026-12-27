import { hasError, type Inspection, type Timing } from './grading';
import type { ProgramTexts } from './turning/simulation';

// 시간을 줄이는 추천. 고친 G코드를 다시 가공해 보고, 에러가 없고 결과가 같을 때만 내놓는다

type Op = 1 | 2;
export type SuggestionKind = 'rapid' | 'approach' | 'drop' | 'feed';
export interface Edit {
  op: Op;
  /** 0부터 세는 줄 번호 */
  line: number;
  before: string;
  /** 비어 있으면 줄을 뺀다 */
  after: string;
}
export interface Suggestion {
  kind: SuggestionKind;
  op: Op;
  /** 고칠 까닭이 있는 첫 줄과 끝 줄 */
  from: number;
  to: number;
  edits: Edit[];
  /** 줄어드는 시간(초) */
  seconds: number;
  tool?: number;
}
/** 추천을 가리키는 값. 다시 검사해도 같은 자리면 같은 추천이다 */
export type SuggestionSpot = Pick<Suggestion, 'kind' | 'op' | 'from' | 'tool'>;
export interface Suggestions {
  items: Suggestion[];
  /** 추천을 모두 넣은 G코드 */
  texts: ProgramTexts;
  /** 이 가운데 몇 개만 고른 추천. 고른 것끼리의 결과는 다시 가공해서 확인해야 한다 */
  pick: (keep: (spot: SuggestionSpot) => boolean) => Suggestions;
  /** 추천을 모두 넣으면 이 줄이 몇 번째 줄이 되는지 */
  moved: (op: Op, line: number) => number;
}
export const noSuggestions = (texts: ProgramTexts): Suggestions => ({
  items: [],
  texts,
  pick: () => noSuggestions(texts),
  moved: (_, line) => line,
});

/** 한 줄이 한 일 */
export interface LineWork {
  line: number;
  /** 깎는 이송에 걸린 시간과 그 가운데 깎은 것이 없는 시간(초) */
  feed: number;
  idle: number;
  /** 급속으로 바꿔도 될 만큼 소재에서 떨어져 있고 한 축으로만 움직인다 */
  clear: boolean;
  start: number[];
  end: number[];
}
export interface Candidate {
  kind: SuggestionKind;
  op: Op;
  from: number;
  to: number;
  tool?: number;
  rapid?: number[];
  drop?: number[];
  /** 그 줄의 코드를 바꾼다 */
  replace?: Map<number, (code: string) => string>;
}
export interface Dialect {
  /** 한 번 쓰면 다음 줄에도 이어지는 사이클 */
  cycles: number[];
  coords: RegExp;
}

// 이보다 적게 줄면 추천하지 않는다 (초)
const WORTH_SECONDS = 4;
const MAX_CANDIDATES = 40;
const MAX_TRIES = 10;

const codeOf = (line: string) => line.replace(/\([^)]*\)/g, (s) => ' '.repeat(s.length)).replace(/;.*/, '');
export const gWords = (line: string) =>
  [
    ...codeOf(line)
      .toUpperCase()
      .matchAll(/G\s*(\d+)/g),
  ].map((m) => Number(m[1]));
const F_WORD = /\s*F\s*(\d+\.?\d*|\.\d+)/i;
// 설명이 붙은 줄은 설명을 그대로 두고 코드만 바꾼다
const editCode = (line: string, change: (code: string) => string) => {
  const at = line.search(/[(;]/);
  return at < 0 ? change(line) : change(line.slice(0, at)).trimEnd() + ' ' + line.slice(at);
};
const prepend = (line: string, word: string) =>
  line.replace(/^(\s*\/?\s*(?:N\d+\s*)?)/i, (head) => head.trimStart() + word + ' ');

// 줄을 고치고, 이어지던 G01·F가 바뀌면 다음 줄에 다시 적는다
export function rewrite(text: string, plan: Candidate[], { cycles, coords }: Dialect): (string | null)[] {
  const short = /G1(?!\d)/i.test(text),
    word = (g: number) => (short ? `G${g}` : `G0${g}`),
    rapid = new Set(plan.flatMap((c) => c.rapid ?? [])),
    drop = new Set(plan.flatMap((c) => c.drop ?? []));
  let was = 0,
    now = 0,
    feed: string | null = null;
  return text.split(/\r?\n/).map((source, i) => {
    let line = source;
    for (const { replace } of plan) if (replace?.has(i)) line = editCode(line, replace.get(i)!);
    const gs = gWords(source),
      own = gs.findLast((g) => g <= 3 || cycles.includes(g)),
      moves = coords.test(codeOf(source));
    if (own != null) was = own;
    const f = codeOf(line).match(F_WORD);
    if (drop.has(i)) {
      if (f) feed = f[0].trim();
      return null;
    }
    if (rapid.has(i)) {
      if (f) {
        feed = f[0].trim();
        line = editCode(line, (code) => code.replace(F_WORD, ''));
      }
      if (own != null) line = editCode(line, (code) => code.replace(/G\s*0?1(?!\d)/i, word(0)));
      else if (now !== 0) line = prepend(line, word(0));
      now = 0;
      return line;
    }
    if (own != null) now = own;
    else if (moves && now !== was && was <= 3) {
      line = prepend(line, word(was));
      now = was;
    }
    if (f) feed = null;
    else if (feed && moves && now > 0) {
      line = editCode(line, (code) => `${code.trimEnd()} ${feed}`);
      feed = null;
    }
    return line;
  });
}
const join = (lines: (string | null)[]) => lines.filter((l) => l != null).join('\n');

const wholeIdle = (w: LineWork) => w.feed > 0 && w.idle > w.feed - 1e-6;
const same = (a: number[], b: number[]) => a.every((v, i) => Math.abs(v - b[i]) < 1e-3);

// 공구 보정이 켜진 줄은 급속으로 바꾸지 않는다
function compensated(lines: string[]): boolean[] {
  let on = false;
  return lines.map((line) => {
    const gs = gWords(line),
      off = gs.includes(40),
      start = gs.includes(41) || gs.includes(42),
      here = on || off || start;
    if (off) on = false;
    if (start) on = true;
    return here;
  });
}

/** 줄 목록에서 급속으로 바꿀 곳과 뺄 곳을 찾는다. fixed는 손대면 안 되는 줄이다 */
export function idleCandidates(op: Op, text: string, work: LineWork[], fixed: (line: number) => boolean): Candidate[] {
  const lines = text.split(/\r?\n/),
    comp = compensated(lines),
    out: Candidate[] = [],
    used = new Set<number>(),
    // 이동 말고 다른 일도 하는 줄
    busy = (i: number) => /[TMSO]/i.test(codeOf(lines[i])) || fixed(i);

  // 제자리로 돌아오는 헛바퀴. 빼도 앞뒤의 길이 달라지지 않는다
  for (let a = 0; a < work.length; a++) {
    let end = -1,
      seconds = 0;
    for (let b = a; b < work.length; b++) {
      const w = work[b];
      if (busy(w.line) || (w.feed > 0 && !wholeIdle(w))) break;
      if (b > a && lines.slice(work[b - 1].line + 1, w.line).some((_, k) => busy(work[b - 1].line + 1 + k))) break;
      seconds += w.feed;
      if (seconds >= WORTH_SECONDS && same(work[a].start, w.end)) end = b;
    }
    if (end < 0) continue;
    const from = work[a].line,
      to = work[end].line,
      drop = Array.from({ length: to - from + 1 }, (_, k) => from + k);
    drop.forEach((i) => used.add(i));
    out.push({ kind: 'drop', op, from, to, drop });
    a = end;
  }
  // 윤곽을 도는 중간은 두고, 급속이송과 이어지는 곳만 바꾼다
  let run: number[] = [],
    joined = false;
  const flush = (next?: LineWork) => {
    if (run.length && (joined || !next || next.feed === 0))
      out.push({ kind: 'rapid', op, from: run[0], to: run.at(-1)!, rapid: run });
    run = [];
  };
  for (const [i, w] of work.entries()) {
    const gs = gWords(lines[w.line]),
      ok = wholeIdle(w) && w.clear && !busy(w.line) && !used.has(w.line) && !comp[w.line] && gs.every((g) => g === 1);
    if (!ok) flush(w);
    else {
      if (!run.length) joined = !i || work[i - 1].feed === 0;
      run.push(w.line);
    }
  }
  flush();
  return out;
}

/** 정답보다 느린 F를 정답이 쓴 가장 느린 값으로 올린다 */
export function feedCandidates(
  op: Op,
  text: string,
  toolOf: (line: string) => number | null,
  own: Timing,
  answer: Timing,
): Candidate[] {
  const rows = new Map<string, Candidate>();
  let tool: number | null = null;
  text.split(/\r?\n/).forEach((line, i) => {
    tool = toolOf(codeOf(line)) ?? tool;
    const f = codeOf(line).match(F_WORD)?.[1],
      target = Math.min(...(answer.tools.find((t) => t.no === tool)?.feeds ?? []));
    if (!f || tool == null || !Number.isFinite(target) || Number(f) >= target) return;
    // 나사의 F는 이송이 아니라 피치다
    if (gWords(line).some((g) => [32, 76, 92].includes(g)) || !own.tools.some((t) => t.no === tool)) return;
    const key = `${tool}|${Number(f)}`,
      row = rows.get(key) ?? { kind: 'feed' as const, op, from: i, to: i, tool, replace: new Map() },
      value =
        f.includes('.') && Number.isInteger(target)
          ? target + f.slice(f.indexOf('.')).replace(/[1-9]/g, '0')
          : String(target);
    row.to = i;
    row.replace!.set(i, (code) => code.replace(/F\s*(\d+\.?\d*|\.\d+)/i, `F${value}`));
    rows.set(key, row);
  });
  return [...rows.values()];
}

export function buildSuggestions<Run extends Inspection>({
  texts,
  before,
  candidates,
  dialect,
  time,
  run,
  sameResult,
}: {
  texts: ProgramTexts;
  before: Run;
  candidates: Candidate[];
  dialect: Dialect;
  /** 가공해 보지 않고 걸리는 시간만 센다 */
  time: (texts: ProgramTexts) => number;
  run: (texts: ProgramTexts) => Run;
  sameResult: (a: Run, b: Run) => boolean;
}): Suggestions {
  if (hasError(before.errors) || !candidates.length) return noSuggestions(texts);
  const apply = (plan: Candidate[]): ProgramTexts => {
    const of = (op: Op) => {
      const mine = plan.filter((c) => c.op === op);
      return mine.length ? join(rewrite(texts[op], mine, dialect)) : texts[op];
    };
    return { 1: of(1), 2: of(2) };
  };
  const total = time(texts),
    saved = (c: Candidate) => total - time(apply([c])),
    worth = candidates
      .map((c) => ({ c, seconds: saved(c) }))
      .filter((x) => x.seconds >= WORTH_SECONDS)
      .sort((a, b) => b.seconds - a.seconds)
      .slice(0, MAX_CANDIDATES)
      .map((x) => x.c)
      // 이송을 먼저 올리고, 그 뒤에도 줄일 만한 것만 남긴다
      .sort((a, b) => Number(b.kind === 'feed') - Number(a.kind === 'feed'))
      .reduce<{ plan: Candidate[]; total: number }>(
        ({ plan, total: now }, c) => {
          const next = time(apply([...plan, c]));
          return now - next >= WORTH_SECONDS ? { plan: [...plan, c], total: next } : { plan, total: now };
        },
        { plan: [], total },
      ).plan;

  // 한꺼번에 가공해 보고, 안 되면 반씩 나눠 되는 것만 남긴다
  let good: Candidate[] = [],
    tries = 0;
  const accept = (list: Candidate[]) => {
    if (!list.length || tries >= MAX_TRIES) return;
    tries++;
    const after = run(apply([...good, ...list]));
    if (!hasError(after.errors) && sameResult(before, after)) good = [...good, ...list];
    else if (list.length > 1) {
      const half = Math.ceil(list.length / 2);
      accept(list.slice(0, half));
      accept(list.slice(half));
    }
  };
  accept(worth);

  good.sort((a, b) => Number(b.kind === 'feed') - Number(a.kind === 'feed') || a.op - b.op || a.from - b.from);
  return arrange(good);

  function arrange(good: Candidate[]): Suggestions {
    if (!good.length) return noSuggestions(texts);
    let now = total;
    const items = good.map((c, i): Suggestion => {
      const { kind, op, from, to, tool } = c,
        // 앞의 추천을 넣은 코드에서 무엇이 더 바뀌는지 본다
        lines = (n: number) =>
          rewrite(
            texts[op],
            good.slice(0, n).filter((g) => g.op === op),
            dialect,
          ),
        old = lines(i),
        next = time(apply(good.slice(0, i + 1))),
        seconds = now - next,
        edits = lines(i + 1).flatMap((after, line) =>
          after === old[line] ? [] : [{ op, line, before: (old[line] ?? '').trim(), after: (after ?? '').trim() }],
        );
      now = next;
      return { kind, op, from, to, tool, edits, seconds };
    });
    return {
      items,
      texts: apply(good),
      pick: (keep) => arrange(good.filter(keep)),
      moved: (op, line) =>
        rewrite(
          texts[op],
          good.filter((g) => g.op === op),
          dialect,
        )
          .slice(0, line)
          .reduce((n, l) => n + (l == null ? 0 : l.split('\n').length), 0),
    };
  }
}
