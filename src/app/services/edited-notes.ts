// 움직임을 정하는 G코드. 다음 줄에 G가 없으면 이것을 이어서 따른다
const MOTION = /G(?:0?[0-3]|7\d|8\d|94)(?!\d)/g;
const lastMotion = (lines: string[]) => lines.join('\n').match(MOTION)?.at(-1);
const hasPosition = (line: string) => /[XYZUW]-?[\d.]/.test(line);

// 두 글에서 순서대로 같은 줄의 짝을 찾는다 (가장 긴 공통 부분)
function samePairs(a: string[], b: string[]): [number, number][] {
  const w = b.length + 1,
    len = new Uint16Array((a.length + 1) * w);
  for (let i = a.length - 1; i >= 0; i--)
    for (let j = b.length - 1; j >= 0; j--)
      len[i * w + j] =
        a[i] === b[j] ? len[(i + 1) * w + j + 1] + 1 : Math.max(len[(i + 1) * w + j], len[i * w + j + 1]);
  const pairs: [number, number][] = [];
  for (let i = 0, j = 0; i < a.length && j < b.length;)
    if (a[i] === b[j]) pairs.push([i++, j++]);
    else if (len[(i + 1) * w + j] >= len[i * w + j + 1]) i++;
    else j++;
  return pairs;
}

// 직접 고친 G코드의 해설. 그대로인 줄은 원래 해설을 쓰고, 고친 줄은 고치기 전을 보여 준다.
// 고친 줄 때문에 뜻이 달라질 수 있는 줄에는 원래 해설을 붙이지 않는다
export function notesAfterEdit(before: string[], notes: string[], after: string[]): string[] {
  let head = 0;
  while (head < before.length && head < after.length && before[head] === after[head]) head++;
  let tail = 0;
  while (tail < Math.min(before.length, after.length) - head && before.at(-1 - tail) === after.at(-1 - tail)) tail++;
  const pairs = samePairs(before.slice(head, before.length - tail), after.slice(head, after.length - tail));
  const same: [number, number][] = [
    ...pairs.map(([i, j]): [number, number] => [i + head, j + head]),
    ...Array.from({ length: tail }, (_, k): [number, number] => [before.length - tail + k, after.length - tail + k]),
  ];
  const out = notes.slice(0, head);
  let a = head,
    motionChanged = false;
  for (const [i, j] of [...same, [before.length, after.length]]) {
    const old = before.slice(a, i),
      now = after.slice(out.length, j);
    if (old.length || now.length) {
      const next = lastMotion(now),
        prev = lastMotion(old);
      if (next !== prev) motionChanged = true;
      now.forEach((_, k) =>
        out.push(old.length === now.length ? `직접 고친 줄 – 고치기 전: ${old[k].trim() || '빈 줄'}` : '직접 고친 줄'),
      );
    }
    if (j >= after.length) break;
    if (lastMotion([after[j]])) motionChanged = false;
    out.push(motionChanged && hasPosition(after[j]) ? '앞에서 고친 G코드를 이어서 따르는 줄' : notes[i]);
    a = i + 1;
  }
  return out;
}
