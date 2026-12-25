import { type ReactNode, useDeferredValue, useMemo } from 'react';
import { CopyButton } from '@/app/components/CopyButton';
import { CheckNotice, PrintButton, printPrograms, ProgramEditor, ToolSummary } from '@/app/components/ProgramEditor';
import { downloadNc } from '@/app/libs/browser';
import type { Operation } from '@/app/models/turning-project';
import { checkTurning } from '@/app/services/turning/check';
import { drawPreview } from '@/app/services/turning/preview';
import { joinPrograms, programNumber } from '@/app/services/turning/project';
import { turningToolUse } from '@/app/services/turning/tool-use';
import type { Turning } from '../use-turning';

export const TOOL_CHANGE = /T\d{4}/;
export const NAMES: Record<Operation, string> = { 1: '1차 가공 · 척킹부', 2: '2차 가공' };

export function GcodeTab({ turning, active, next }: { turning: Turning; active: boolean; next: ReactNode }) {
  const { project, geometry, texts, notes } = turning;
  // 보고 있을 때만, 입력을 막지 않게 뒤이어 검사한다
  const shown = useDeferredValue(active ? texts : null);
  const checks = useMemo(() => (shown ? checkTurning(project, shown, geometry) : []), [project, shown, geometry]);
  const number = programNumber(project.s.o3 || '3000');
  const joined = () => joinPrograms(texts[1], texts[2], project.s.o3);
  const print = () =>
    printPrograms({
      title: 'CNC 선반 프로그램',
      drawShape: (cv) => drawPreview(cv, project, geometry),
      programs: ([1, 2] as const).map((op) => ({
        title: `${NAMES[op]} (${programNumber(project.s[`o${op}`])})`,
        text: texts[op],
        notes: notes[op],
      })),
    });
  return (
    <>
      <CheckNotice checks={checks} />
      <div className="card joinbar">
        <span className="muted">
          <b>1·2차 연속 프로그램 ({number}.nc)</b> – 1차가 <code>M00</code>에서 멈추면 소재를 돌려 물리고, 2차 원점을
          설정한 뒤 시작을 누릅니다.
        </span>
        <span className="row">
          <PrintButton onPrint={print} />
          <CopyButton className="small" label="연속 프로그램 복사" getText={joined} />
          <button type="button" className="small" onClick={() => downloadNc(`${number}.nc`, joined() + '\n')}>
            연속 프로그램 .nc 저장
          </button>
          {next}
        </span>
      </div>
      <div className="grid2">
        <ProgramColumn turning={turning} op={1} />
        <ProgramColumn turning={turning} op={2} />
      </div>
    </>
  );
}

function ProgramColumn({ turning, op }: { turning: Turning; op: Operation }) {
  const { project, texts, notes, edits, editProgram } = turning;
  const number = programNumber(project.s[`o${op}`]);
  const tools = useMemo(() => turningToolUse(project, op, texts[op]), [project, op, texts]);
  return (
    <div className="ncstack">
      <ProgramEditor
        title={`${NAMES[op]} (${number})`}
        label={`${op}차 G코드`}
        fileName={`${number}.nc`}
        text={texts[op]}
        notes={notes[op]}
        edited={edits[op] != null}
        isToolChange={TOOL_CHANGE}
        onEdit={(text) => editProgram(op, text)}
      />
      <div className="card">
        <h3>공구별 요약</h3>
        <ToolSummary tools={tools} />
      </div>
    </div>
  );
}
