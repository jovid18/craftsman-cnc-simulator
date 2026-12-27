import type { TurningProject, TurningToolKey } from '@/app/models/turning-project';
import type { MadeAnswer } from '../grading';
import type { Check } from '../simulation';
import { checkTurning } from './check';
import { generate, type NcLine } from './gcode';
import { runTurning, type TurningJob } from './grade';
import { suggestTurning } from './suggest';

const code = (lines: NcLine[]) => lines.map(([line]) => line).join('\n');

// 채점기의 공구 번호로 G코드를 만든다. 교재 방식에서 헛도는 시간을 줄인 것이라 추천이 없다
export function makeTurningAnswer(read: TurningProject, job: TurningJob): MadeAnswer<TurningJob> {
  const project = structuredClone(read),
    { s } = project;
  for (const key of Object.keys(job.tools) as TurningToolKey[]) s.tools[key].t = job.tools[key];
  const { op1, op2, msgs, geo } = generate(project),
    errors = msgs.filter(([level]) => level === 'err').map(([, text]) => text);
  if (errors.length) throw new Error(errors.join(' '));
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
