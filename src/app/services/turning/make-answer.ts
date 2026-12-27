import type { TurningProject } from '@/app/models/turning-project';
import type { MadeAnswer } from '../grading';
import type { Check } from '../simulation';
import { checkTurning } from './check';
import { generate, type NcLine } from './gcode';
import { runTurning, TURNING_TOOLS, type TurningJob, turningProject } from './grade';
import { suggestTurning } from './suggest';

const code = (lines: NcLine[]) => lines.map(([line]) => line).join('\n');

// 채점기의 공구 번호로 G코드를 만든다. 교재 방식에서 헛도는 시간을 줄인 것이라 추천이 없다
export function makeTurningAnswer(read: TurningProject, job: TurningJob): MadeAnswer<TurningJob> {
  const project = structuredClone(read),
    { s } = project;
  const {
    s: { tools },
    moreTools,
  } = turningProject(job);
  for (const { kind } of TURNING_TOOLS) s.tools[kind].t = tools[kind].t;
  project.moreTools = moreTools;
  const { op1, op2, msgs, geo } = generate(project),
    errors = msgs.filter(([level]) => level === 'err').map(([, text]) => text);
  if (errors.length) throw new Error(errors.join(' '));
  const lines = `${code(op1)}\n${code(op2)}`,
    lacking = TURNING_TOOLS.filter(({ kind }) => tools[kind].t < 0 && lines.includes(`T${tools[kind].t}`));
  if (lacking.length) throw new Error(`①의 공구에 ${lacking.map((k) => k.name).join(', ')} 공구가 없습니다.`);
  const { stockD, stockL, partL, chuckL } = s,
    made = { ...job, stockD, stockL, partL, chuckL },
    textbook = { 1: code(op1), 2: code(op2) },
    { texts } = suggestTurning(made, textbook, runTurning(made, textbook));
  return {
    texts,
    job: made,
    notes: [
      ...msgs.flatMap(([level, text]): Check[] => (level === 'warn' ? [['warn', text]] : [])),
      ...checkTurning(project, texts, geo).filter(([level]) => level !== 'ok'),
    ],
  };
}
