import { useMemo } from 'react';
import { PrintButton, printPrograms, ProgramEditor, ToolSummary } from '@/app/components/ProgramEditor';
import type { MillingProgram } from '@/app/services/milling/build';
import { view2d } from '@/app/services/milling/plan-view';
import { millingToolUse } from '@/app/services/milling/tool-use';
import type { Milling } from '../use-milling';

const TOOL_CHANGE = /M06/;

export function GcodeTab({
  milling: { program, notes, text, edit, editProgram },
  generated,
}: {
  milling: Milling;
  generated: MillingProgram;
}) {
  const { project } = generated;
  const tools = useMemo(() => program && millingToolUse(program), [program]);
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
          <PrintButton onPrint={print} />
        </div>
        {tools && <ToolSummary tools={tools} />}
      </div>
    </div>
  );
}
