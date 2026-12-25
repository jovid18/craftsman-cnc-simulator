import { type ReactNode, useMemo } from 'react';
import { Paper, type WritingPart, WritingTab } from '@/app/components/WritingTab';
import type { TurningProject, TurningToolKey } from '@/app/models/turning-project';
import { checkTurning } from '@/app/services/turning/check';
import { thrData } from '@/app/services/turning/gcode';
import { fmt, GROOVE_W } from '@/app/services/turning/geometry';
import { programNumber } from '@/app/services/turning/project';
import { machineEnv } from '@/app/services/turning/simulation';
import { TOOL_NAMES } from '@/app/services/turning/tool-names';
import type { Turning } from '../use-turning';
import { DrawingSheet } from './DrawingSheet';
import { TOOL_CHANGE } from './GcodeTab';

const OPS = [1, 2] as const;
const PARTS = {
  1: {
    name: '1차 가공 · 척킹부',
    placeholder:
      '여기에 1차 G코드를 쓰세요.\n원점은 도면의 왼쪽 끝입니다.\n\n2차만 연습하려면 비워 두세요.\n정답대로 깎은 소재로 2차를 검사합니다.',
  },
  2: { name: '2차 가공', placeholder: '여기에 2차 G코드를 쓰세요.\n원점은 도면의 오른쪽 끝입니다.' },
};

export function WriteTab({
  turning,
  onReveal,
  next,
}: {
  turning: Turning;
  onReveal: (next: boolean) => void;
  next: ReactNode;
}) {
  const { project, geometry, drawing, title, own, revealed, checked, answers, write, check } = turning;
  const checks = useMemo(
    () =>
      checked && {
        list: checkTurning(checked.project, checked.texts, checked.geometry, checked),
        skipped: OPS.filter((n) => !checked.texts[n].trim()).map((n) => `${n}차`),
      },
    [checked],
  );
  return (
    <WritingTab
      title={project.no ? `공개도면 ${project.no}번` : title}
      given={<Given project={project} />}
      drawing={
        <Paper source={drawing.source}>
          <DrawingSheet project={project} geometry={geometry} />
        </Paper>
      }
      drawingNote={drawing.source ? '' : '형상의 치수로 그린 연습용 도면 · 공차는 뺐습니다'}
      answerNote="글자가 달라도 검사에 걸리지 않으면 됩니다"
      parts={OPS.map((n): WritingPart => ({
        op: n,
        ...PARTS[n],
        label: `내가 쓴 ${n}차 G코드`,
        text: own[n],
        fileName: `${programNumber(project.s[`o${n}`])}.nc`,
        answer: { lines: answers[n].map(([line]) => line), notes: answers[n].map(([, note]) => note) },
      }))}
      isToolChange={TOOL_CHANGE}
      revealed={revealed}
      checks={checks}
      stale={checked != null && (checked.texts !== own || checked.project !== project)}
      onEdit={write}
      onCheck={check}
      onReveal={onReveal}
      next={next}
    />
  );
}

// 도면에 없어서 알려 주어야 쓸 수 있는 값
function Given({ project }: { project: TurningProject }) {
  const { s } = project,
    front = machineEnv(project, 1).e1;
  return (
    <>
      <li>
        <b>소재</b> ∅{fmt(s.stockD)} × {fmt(s.stockL)} · 처음 소재 끝은 1차 Z{fmt(front)}, 2차 Z
        {fmt(s.stockL - s.partL - front)} (2차 앞면은 G94로 깎거나, G71 형상을 X0에서 시작해 함께 깎습니다)
      </li>
      {(Object.entries(TOOL_NAMES) as [TurningToolKey, string][]).map(([key, name]) => {
        const { t, css, s: speed, f } = s.tools[key],
          no = String(t).padStart(2, '0');
        return (
          <li key={key}>
            <b>
              T{no}
              {no} {name}
            </b>{' '}
            {css ? 'G96' : 'G97'} S{fmt(speed)}
            {key !== 'thread' && ` F${fmt(f)}`}
            {key === 'groove' && ` · 바이트 폭 ${GROOVE_W}mm, 왼쪽 모서리 기준`}
            {key === 'thread' && ` · 피치 1.5의 산 높이 ${thrData(1.5).h}mm(반경)`}
          </li>
        );
      })}
      <li>
        <b>최고 회전수</b> G50 S{fmt(s.smax)}
      </li>
    </>
  );
}
