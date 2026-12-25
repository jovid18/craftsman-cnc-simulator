import type { Operation, TurningProject } from '@/app/models/turning-project';
import { toolBlocks, type ToolUse } from '../simulation';
import { fmt } from './geometry';
import { machineEnv, runProgram } from './simulation';
import { TOOL_NAMES } from './tool-names';

const CYCLES: [code: RegExp, name: string][] = [
  [/G94/, '단면 G94'],
  [/G71/, '황삭 G71'],
  [/G70/, '정삭 G70'],
  [/G76/, '나사 G76'],
];
const toolOf = (line: string) => {
  const m = line.match(/T(\d{2})\d{2}/);
  return m ? Number(m[1]) : null;
};

// 공구마다 무엇을 얼마나 깎는지 모은다
export function turningToolUse(project: TurningProject, op: Operation, text: string): ToolUse[] {
  const env = machineEnv(project, op),
    lines = text.split(/\r?\n/),
    { mot } = runProgram(text, env);
  return toolBlocks(lines, toolOf).map((b) => {
    const type = env.tools[b.tool],
      // G70은 앞의 형상 줄을 다시 실행하므로 줄이 아니라 공구로 찾는다
      cuts = mot.filter((m) => m.tool === b.tool && (m.kind === 'feed' || m.kind === 'thread')),
      code = lines.slice(b.start, b.end + 1).join('\n'),
      first = cuts[0];
    const length = (pts: { z: number; r: number }[]) =>
      pts.reduce((sum, p, i) => (i ? sum + Math.hypot(p.z - pts[i - 1].z, p.r - pts[i - 1].r) : 0), 0);
    return {
      no: b.tool,
      pill: type ? `k-${type}` : '',
      name: type ? TOOL_NAMES[type] : '',
      work: CYCLES.filter(([re]) => re.test(code))
        .map(([, name]) => name)
        .join(', '),
      spindle: first ? `${first.css ? 'G96 ' : ''}S${fmt(first.S)}` : '-',
      feed: [...new Set(cuts.map((m) => `F${fmt((m.kind === 'thread' ? m.lead : m.F) ?? 0)}`))].join(', '),
      length: cuts.reduce((sum, m) => sum + length(m.pts), 0),
      seconds: cuts.reduce((sum, m) => sum + m.dur, 0),
      start: b.start,
      end: b.end,
    };
  });
}
