import { type ReactNode, useMemo, useState } from 'react';
import { CopyButton } from '@/app/components/CopyButton';
import { DrawingView } from '@/app/components/DrawingTab';
import { CodeArea, NotesTable } from '@/app/components/ProgramEditor';
import { CheckResult } from '@/app/components/SimulationPanel';
import { downloadNc } from '@/app/libs/browser';
import type { Operation, TurningProject, TurningToolKey } from '@/app/models/turning-project';
import type { CheckPlace } from '@/app/services/simulation';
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
const PLACEHOLDER: Record<Operation, string> = {
  1: '여기에 1차 G코드를 쓰세요.\n원점은 도면의 왼쪽 끝입니다.\n\n2차만 연습하려면 비워 두세요.\n정답대로 깎은 소재로 2차를 검사합니다.',
  2: '여기에 2차 G코드를 쓰세요.\n원점은 도면의 오른쪽 끝입니다.',
};

// 도면을 보면서 빈 칸에 G코드를 직접 쓰고 검사한다
export function WriteTab({ turning, onReveal, next }: { turning: Turning; onReveal: () => void; next: ReactNode }) {
  const { project, title, own, revealed, checked, answers, write, check, reveal } = turning;
  const [op, setOp] = useState<Operation>(own[1].trim() || !own[2].trim() ? 1 : 2);
  const [side, setSide] = useState<'drawing' | 'answer'>('drawing');
  const [place, setPlace] = useState<CheckPlace | null>(null);
  const checks = useMemo(
    () => checked && checkTurning(checked.project, checked.texts, checked.geometry, checked),
    [checked],
  );
  const stale = checked && (checked.texts !== own || checked.project !== project);
  const skipped = checked ? OPS.filter((n) => !checked.texts[n].trim()) : [];
  const showAnswer = revealed && side === 'answer';
  const number = programNumber(project.s[`o${op}`]);
  const go = (at: CheckPlace) => {
    if (at.op) setOp(at.op);
    setPlace({ ...at });
  };
  return (
    <>
      <div className="card writebar">
        <div className="row spread">
          <h3>
            직접 작성{' '}
            <span className="muted">
              {project.no ? `공개도면 ${project.no}번` : title}
              {!revealed && ' · 좌표가 나온 ② 형상은 정답과 함께 열립니다'}
            </span>
          </h3>
          <span className="row">
            <button
              type="button"
              className="small"
              onClick={() => {
                setSide('answer');
                if (revealed) reveal(false);
                else onReveal();
              }}
            >
              {revealed ? '정답 가리기' : '정답 열기'}
            </button>
            <button
              type="button"
              className="small primary"
              disabled={!own[1].trim() && !own[2].trim()}
              onClick={() => {
                setPlace(null);
                check();
              }}
            >
              검사
            </button>
            {next}
          </span>
        </div>
        <Given project={project} />
      </div>
      <div className="grid2 writecode">
        <div className="nccol">
          <div className="nchead">
            {revealed ? (
              <Choice
                label="왼쪽에 볼 것"
                value={side}
                options={[
                  ['drawing', '도면'],
                  ['answer', `${op}차 정답`],
                ]}
                onChange={setSide}
              />
            ) : (
              <b>도면</b>
            )}
            <span className="muted">
              {showAnswer
                ? '글자가 달라도 검사에 걸리지 않으면 됩니다'
                : !turning.drawing.source && '형상의 치수로 그린 연습용 도면 · 공차는 뺐습니다'}
            </span>
          </div>
          {showAnswer ? (
            <NotesTable
              lines={answers[op].map(([line]) => line)}
              notes={answers[op].map(([, note]) => note)}
              isToolChange={TOOL_CHANGE}
            />
          ) : (
            <Paper turning={turning} />
          )}
        </div>
        <div className="writeside">
          {checks && (
            <div className="writeresult">
              {stale && <div className="msg info">검사한 뒤에 내용이 바뀌었습니다. [검사]를 다시 누르세요.</div>}
              {skipped.map((n) => (
                <div key={n} className="muted">
                  {n}차는 비어 있어 검사하지 않았습니다.
                </div>
              ))}
              <CheckResult checks={checks} onGo={go} />
            </div>
          )}
          <div className="nccol">
            <div className="nchead">
              <Choice
                label="쓸 단계"
                value={op}
                options={[
                  [1, '1차 가공 · 척킹부'],
                  [2, '2차 가공'],
                ]}
                onChange={setOp}
              />
              <span className="row">
                <CopyButton className="small" getText={() => own[op]} />
                <button type="button" className="small" onClick={() => downloadNc(`${number}.nc`, own[op] + '\n')}>
                  .nc 저장
                </button>
              </span>
            </div>
            {OPS.map((n) => (
              <div key={n} className="writearea" hidden={n !== op}>
                <CodeArea
                  label={`내가 쓴 ${n}차 G코드`}
                  text={own[n]}
                  placeholder={PLACEHOLDER[n]}
                  go={place?.op === n ? place : null}
                  onEdit={(text) => write(n, text)}
                />
              </div>
            ))}
          </div>
        </div>
      </div>
    </>
  );
}

function Choice<T extends string | number>({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: T;
  options: (readonly [value: T, name: string])[];
  onChange: (value: T) => void;
}) {
  return (
    <span className="row choice" role="group" aria-label={label}>
      {options.map(([v, name]) => (
        <button key={v} type="button" className="small" aria-pressed={v === value} onClick={() => onChange(v)}>
          {name}
        </button>
      ))}
    </span>
  );
}

// 연 도면이 있으면 그것을, 없으면 형상의 치수로 그린 도면을 보여 준다
function Paper({ turning: { drawing, project, geometry } }: { turning: Turning }) {
  const { source } = drawing;
  return (
    <div className="paper">
      {source?.kind === 'pdf' && <DrawingView source={source} read={null} selected={null} onFix={() => {}} />}
      {source?.kind === 'image' && <img src={source.url} alt="도면" />}
      {!source && <DrawingSheet project={project} geometry={geometry} />}
    </div>
  );
}

// 도면에 없어서 알려 주어야 쓸 수 있는 값
function Given({ project }: { project: TurningProject }) {
  const { s } = project,
    front = machineEnv(project, 1).e1;
  return (
    <ul className="given">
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
    </ul>
  );
}
