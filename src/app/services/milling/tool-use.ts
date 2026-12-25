import type { ToolUse } from '../simulation';
import { type MillingProgram, toolOf } from './build';

// 공구마다 무엇을 얼마나 깎는지 모은다
export function millingToolUse({ blocks, parsed, settings }: MillingProgram): ToolUse[] {
  return blocks.map((b) => {
    const { t, pill } = toolOf(settings, b.tool),
      cuts = parsed.mot.filter((m) => m.type !== 'rapid' && m.line >= b.start && m.line <= b.end);
    return {
      no: b.tool,
      pill,
      name: `${b.name} Ø${t.d}`,
      work: b.desc,
      spindle: cuts[0] ? `S${cuts[0].rpm}` : '-',
      feed: [...new Set(cuts.map((m) => `F${m.feed}`))].join(', '),
      length: cuts.reduce((sum, m) => sum + m.len, 0),
      seconds: cuts.reduce((sum, m) => sum + m.dur, 0),
      start: b.start,
      end: b.end,
    };
  });
}
