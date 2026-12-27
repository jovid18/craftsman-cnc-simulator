import type { TurningProject, TurningToolKey } from '@/app/models/turning-project';
import type { MadeAnswer } from '../grading';
import type { Check } from '../simulation';
import { checkTurning } from './check';
import { generate, type NcLine } from './gcode';
import type { TurningJob } from './grade';

const code = (lines: NcLine[]) => lines.map(([line]) => line).join('\n');

// 채점기의 공구 번호로 교재 방식의 G코드를 만든다
export function makeTurningAnswer(read: TurningProject, job: TurningJob): MadeAnswer<TurningJob> {
  const project = structuredClone(read),
    { s } = project;
  for (const key of Object.keys(job.tools) as TurningToolKey[]) s.tools[key].t = job.tools[key];
  const { op1, op2, msgs, geo } = generate(project),
    errors = msgs.filter(([level]) => level === 'err').map(([, text]) => text);
  if (errors.length) throw new Error(errors.join(' '));
  const texts = { 1: code(op1), 2: code(op2) },
    { stockD, stockL, partL, chuckL } = s;
  return {
    texts,
    job: { ...job, stockD, stockL, partL, chuckL },
    notes: [
      ...msgs.flatMap(([level, text]): Check[] => (level === 'warn' ? [['warn', text]] : [])),
      ...checkTurning(project, texts, geo).filter(([level]) => level !== 'ok'),
    ],
  };
}
