import type { MillingProject } from '@/app/models/milling-project';
import type { MadeAnswer } from '../grading';
import { openMilling } from '../preset-gcode/saved-milling';
import type { Check } from '../simulation';
import { checkResults } from './check';
import type { GradeToolKind, MillingJob } from './grade';
import { mergeSet } from './settings';

// 채점기의 공구 번호와 지름으로 교재 방식의 G코드를 만든다
export function makeMillingAnswer(project: MillingProject, job: MillingJob): MadeAnswer<MillingJob> {
  const settings = mergeSet(null),
    first = (kind: GradeToolKind) => job.tools.find((t) => t.kind === kind),
    [spot, drill, end] = [first('spot'), first('drill'), first('fin')],
    holes = project.holes ?? [];
  if (!end) throw new Error('① 소재와 공구에 엔드밀이 없습니다.');
  if (holes.length && !(spot && drill)) throw new Error('구멍이 있는 도면입니다. ①에 센터드릴과 드릴을 넣으세요.');
  if (spot) Object.assign(settings.t1, { no: spot.no, d: spot.d });
  if (drill) Object.assign(settings.t3, { no: drill.no, d: drill.d });
  Object.assign(settings.t5, { no: end.no, d: end.d });

  const build = openMilling(project, settings);
  if (!build.ok) throw new Error(build.errors.join(' '));
  const { program } = build,
    // 도면을 읽을 때 이미 확인한 것은 다시 알리지 않는다
    seen = new Set(project.importWarn),
    notes = checkResults(program).filter(([level, text]) => level !== 'ok' && !seen.has(text)),
    other = drill && holes.find((h) => Math.abs(h.d - drill.d) > 0.01),
    { w, h, t, top = 0 } = project.stock;
  if (other)
    notes.unshift([
      'err',
      `도면의 구멍은 Ø${other.d}인데 드릴은 Ø${drill.d}입니다. ①에서 드릴 지름을 고치고 다시 만드세요`,
    ] satisfies Check);
  return { texts: { 1: program.lines.join('\n'), 2: '' }, job: { ...job, stock: { w, h, t, top } }, notes };
}
