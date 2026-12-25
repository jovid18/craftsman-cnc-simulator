import { type ReactNode, useMemo } from 'react';
import { Paper, WritingTab } from '@/app/components/WritingTab';
import type { MillingProject, MillingSettings } from '@/app/models/milling-project';
import type { MillingProgram } from '@/app/services/milling/build';
import { checkResults } from '@/app/services/milling/check';
import { round } from '@/app/services/milling/drawing-sheet';
import { explainLines } from '@/app/services/milling/nc-notes';
import { toolList } from '@/app/services/milling/settings';
import type { Milling } from '../use-milling';
import { DrawingSheet } from './DrawingSheet';
import { TOOL_CHANGE } from './GcodeTab';

const PLACEHOLDER =
  '여기에 G코드를 쓰세요.\n원점은 도면의 왼쪽 아래, 소재 윗면이 Z0입니다.\n\n공구경 보정(G41·G42)을 써도 되고,\n공구 반지름만큼 비켜난 좌표를 직접 계산해도 됩니다.';

export function WriteTab({
  milling,
  generated,
  onReveal,
  next,
}: {
  milling: Milling;
  generated: MillingProgram;
  onReveal: (next: boolean) => void;
  next: ReactNode;
}) {
  const { drawing, title, own, revealed, checked, testing, write, check } = milling,
    { project, settings } = generated;
  const answer = useMemo(() => ({ lines: generated.lines, notes: explainLines(generated) }), [generated]);
  const checks = useMemo(() => checked && { list: checkResults(checked.program), skipped: [] }, [checked]);
  return (
    <WritingTab
      title={title}
      given={<Given project={project} settings={settings} />}
      drawing={
        <Paper source={drawing.source}>
          <DrawingSheet project={project} />
        </Paper>
      }
      drawingNote={drawing.source ? '' : '형상의 치수로 그린 연습용 도면 · 원점에서 잰 치수입니다'}
      answerNote="정답은 엣지캠 방식이라 깁니다. 짧게 써도 검사에 걸리지 않으면 됩니다"
      parts={[
        {
          op: 1,
          name: `머시닝센터 가공 (O${project.prog})`,
          label: '내가 쓴 G코드',
          text: own,
          placeholder: PLACEHOLDER,
          fileName: `O${project.prog}.nc`,
          answer,
        },
      ]}
      isToolChange={TOOL_CHANGE}
      revealed={revealed}
      checks={checks}
      stale={checked != null && (checked.text !== own || checked.of !== generated)}
      checking={testing}
      onEdit={(_, text) => write(text)}
      onCheck={check}
      onReveal={onReveal}
      next={next}
    />
  );
}

// 도면에 없어서 알려 주어야 쓸 수 있는 값
function Given({ project: { stock }, settings }: { project: MillingProject; settings: MillingSettings }) {
  return (
    <>
      <li>
        <b>소재</b> {round(stock.w)}×{round(stock.h)}×{round(stock.t)} · 원점은 왼쪽 아래, 윗면이 Z0
      </li>
      {toolList(settings)
        .filter(({ t }) => t.use !== false)
        .map(({ key, name, kind, t }) => {
          const no = String(t.no).padStart(2, '0');
          return (
            <li key={key}>
              <b>
                T{no} {name}
              </b>{' '}
              Ø{t.d} S{t.S} F{t.F} · H{no}
              {kind === 'em' && ` D${no}`}
              {key === 't1' && ` · 깊이 ${t.depth}`}
              {key === 't3' && ` · 한 번에 ${t.q}씩`}
            </li>
          );
        })}
    </>
  );
}
