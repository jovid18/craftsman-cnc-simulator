import type { Timing } from '../grading';
import { hasError } from '../grading';
import {
  buildSuggestions,
  type Candidate,
  feedCandidates,
  gWords,
  idleCandidates,
  type LineWork,
  noSuggestions,
  type Suggestions,
} from '../suggest';
import { millingTool } from './build';
import { compareMilling, millingSetup, type MillingJob, type MillingRun, runMilling } from './grade';
import { type Motion, parseNC } from './nc-parser';
import { cutMotion, type CutTools, type HeightMap, makeStock } from './stock';

// 급속으로 움직일 때 소재와 띄울 거리. 드릴과 엔드밀이 다가가는 높이도 같다
const CLEAR_MM = 3;
const CYCLES = [73, 81, 82, 83, 84, 85, 86];
const sum = (motions: Motion[]) => motions.reduce((s, m) => s + m.dur, 0);

// 공구를 둘레와 아래로 키워 지나가 보고, 닿는 것이 없어야 한다
function isClear(stock: HeightMap, m: Motion, tools: CutTools) {
  const tool = tools[m.tool],
    axes = (['x', 'y', 'z'] as const).filter((k) => Math.abs(m.from[k] - m.to[k]) > 1e-6),
    high = Math.min(m.from.z, m.to.z) >= stock.top + CLEAR_MM;
  // 급속은 축마다 따로 움직여 비스듬한 길이 휘어진다
  if (!tool || m.type === 'arc' || (axes.length > 1 && !high)) return false;
  const down = (p: Motion['from']) => ({ ...p, z: p.z - CLEAR_MM }),
    copy = { ...stock, h: stock.h.slice(), removed: 0, rapidLines: new Set<number>() },
    big = { ...tools, [m.tool]: { ...tool, kind: 'em' as const, d: tool.d + 2 * CLEAR_MM } };
  cutMotion(copy, { ...m, from: down(m.from), to: down(m.to) }, 0, 1, big);
  return copy.removed === 0;
}

function lineWork(job: MillingJob, motions: Motion[], tools: CutTools, idles: Timing['idles']): LineWork[] {
  const { project } = millingSetup(job),
    stock = makeStock(project),
    out: LineWork[] = [];
  for (const m of motions) {
    let row = out.at(-1);
    if (row?.line !== m.line) {
      const idle = idles.filter((i) => i.line === m.line).reduce((s, i) => s + i.seconds, 0),
        { x, y, z } = m.from;
      row = { line: m.line, feed: 0, idle, clear: true, start: [x, y, z], end: [] };
      out.push(row);
    }
    row.end = [m.to.x, m.to.y, m.to.z];
    if (m.type !== 'rapid') {
      row.feed += m.dur;
      if (row.idle > 0) row.clear &&= isClear(stock, m, tools);
    }
    cutMotion(stock, m, 0, 1, tools);
  }
  return out;
}

// 소재 위에서 내려가는 줄은 바로 위까지만 급속으로 간다. 드릴은 시작 높이 R을 낮춘다
function approachCandidates(job: MillingJob, text: string, motions: Motion[]): Candidate[] {
  const lines = text.split(/\r?\n/),
    near = job.stock.top + CLEAR_MM,
    out: Candidate[] = [],
    short = /G1(?!\d)/i.test(text);
  let relative = false;
  lines.forEach((line, i) => {
    const gs = gWords(line);
    if (gs.includes(91)) relative = true;
    if (gs.includes(90)) relative = false;
    if (relative) return;
    const at = { kind: 'approach' as const, op: 1 as const, from: i, to: i },
      r = line.match(/R\s*(\d+\.?\d*)/i);
    if (gs.some((g) => CYCLES.includes(g))) {
      if (r && Number(r[1]) > near) {
        const value = near % 1 ? String(near) : near + (r[1].match(/\.0*$/)?.[0] ?? '');
        out.push({ ...at, replace: new Map([[i, (code) => code.replace(r[0], `R${value}`)]]) });
      }
      return;
    }
    const own = motions.filter((m) => m.line === i),
      [m] = own;
    if (own.length !== 1 || m.type !== 'feed' || m.from.z <= near || m.to.z >= near) return;
    if (Math.hypot(m.from.x - m.to.x, m.from.y - m.to.y) > 1e-6 || gs.some((g) => g !== 1)) return;
    const [g0, g1] = short ? ['G0', 'G1'] : ['G00', 'G01'],
      height = `Z${near}${near % 1 ? '' : (line.match(/Z\s*-?\d+(\.0*)(?!\d)/i)?.[1] ?? '.')}`;
    out.push({
      ...at,
      replace: new Map([[i, (code) => `${g0} ${height}\n${gs.length ? code.trim() : `${g1} ${code.trim()}`}`]]),
    });
  });
  return out;
}

/** answer가 있으면 정답보다 느린 이송도 추천한다 */
export function suggestMilling(job: MillingJob, text: string, before: MillingRun, answer?: Timing): Suggestions {
  const texts = { 1: text, 2: '' };
  if (hasError(before.errors)) return noSuggestions(texts);
  const { settings, tools } = millingSetup(job),
    parse = (t: string) => parseNC(t, settings).mot,
    motions = parse(text),
    idle = idleCandidates(1, text, lineWork(job, motions, tools, before.timing.idles), () => false),
    taken = new Set(idle.flatMap((c) => [...(c.rapid ?? []), ...(c.drop ?? [])])),
    candidates = [
      ...idle,
      ...approachCandidates(job, text, motions).filter((c) => !taken.has(c.from)),
      ...(answer ? feedCandidates(1, text, millingTool, before.timing, answer) : []),
    ];
  return buildSuggestions({
    texts,
    before,
    candidates,
    dialect: { cycles: CYCLES, coords: /[XYZ]\s*[-+.\d]/i },
    time: (t) => sum(parse(t[1])),
    run: (t) => runMilling(job, t[1]),
    sameResult: (a, b) => !hasError(compareMilling(job, a, b).checks),
  });
}
