import { type ReactNode, useMemo, useRef } from 'react';
import { CheckNotice, PrintButton, printPrograms, ProgramEditor, ToolSummary } from '@/app/components/ProgramEditor';
import type { MillingProgram } from '@/app/services/milling/build';
import { checkResults } from '@/app/services/milling/check';
import { view2d } from '@/app/services/milling/plan-view';
import { millingToolUse } from '@/app/services/milling/tool-use';
import type { Milling } from '../use-milling';

export const TOOL_CHANGE = /M0?6(?!\d)/;

export function GcodeTab({
  milling: { program, notes, text, edit, editProgram },
  generated,
  next,
}: {
  milling: Milling;
  generated: MillingProgram;
  next: ReactNode;
}) {
  const { project } = generated;
  const tools = useMemo(() => program && millingToolUse(program), [program]);
  // 고친 코드를 다시 검사하는 동안에는 앞의 결과를 그대로 보여 준다
  const checked = useRef(generated);
  if (program) checked.current = program;
  const number = `O${project.prog}`,
    title = `머시닝센터 가공 (${number})`;
  const print = () =>
    printPrograms({
      title: '머시닝센터 프로그램',
      drawShape: (cv) => void view2d(cv, project, {}),
      height: 700,
      programs: [{ title, text, notes }],
    });
  return (
    <>
      <CheckNotice checks={checkResults(checked.current)} />
      <div className="grid2">
        <ProgramEditor
          title={title}
          label="G코드"
          fileName={`${number}.nc`}
          text={text}
          notes={notes}
          edited={edit != null}
          isToolChange={TOOL_CHANGE}
          onEdit={editProgram}
        />
        <div className="card">
          <div className="row spread">
            <h3>공구별 요약</h3>
            <span className="row">
              <PrintButton onPrint={print} />
              {next}
            </span>
          </div>
          {tools && <ToolSummary tools={tools} />}
        </div>
      </div>
    </>
  );
}
