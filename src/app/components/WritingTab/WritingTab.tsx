import { type ReactNode, useState } from 'react';
import { CopyButton } from '@/app/components/CopyButton';
import { CodeArea, NotesTable } from '@/app/components/ProgramEditor';
import { CheckResult } from '@/app/components/SimulationPanel';
import { downloadNc } from '@/app/libs/browser';
import type { Check, CheckPlace } from '@/app/services/simulation';

/** 따로 쓰는 프로그램 하나. 선반은 1차와 2차, 밀링은 하나다 */
export interface WritingPart {
  op: 1 | 2;
  name: string;
  label: string;
  text: string;
  placeholder: string;
  fileName: string;
  answer: { lines: string[]; notes: string[] };
}

// 도면을 보면서 빈 칸에 G코드를 직접 쓰고 검사한다
export function WritingTab({
  title,
  given,
  drawing,
  drawingNote,
  answerNote,
  parts,
  isToolChange,
  revealed,
  checks,
  stale,
  checking = false,
  onEdit,
  onCheck,
  onReveal,
  next,
}: {
  title: string;
  /** 도면에 없어서 알려 주어야 쓸 수 있는 값 */
  given: ReactNode;
  drawing: ReactNode;
  drawingNote: string;
  answerNote: string;
  parts: WritingPart[];
  isToolChange: RegExp;
  revealed: boolean;
  /** 마지막으로 검사한 결과. 비워 두어 검사하지 않은 프로그램은 skipped에 있다 */
  checks: { list: Check[]; skipped: string[] } | null;
  /** 검사한 뒤에 내용이 바뀌었다 */
  stale: boolean;
  checking?: boolean;
  onEdit: (op: 1 | 2, text: string) => void;
  onCheck: () => void;
  onReveal: (next: boolean) => void;
  next: ReactNode;
}) {
  const [op, setOp] = useState(() => (parts.find((p) => p.text.trim()) ?? parts[0]).op);
  const [side, setSide] = useState<'drawing' | 'answer'>('drawing');
  const [place, setPlace] = useState<CheckPlace | null>(null);
  const part = parts.find((p) => p.op === op) ?? parts[0];
  const showAnswer = revealed && side === 'answer';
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
              {title}
              {!revealed && ' · 좌표가 나온 ② 형상은 정답과 함께 열립니다'}
            </span>
          </h3>
          <span className="row">
            <button
              type="button"
              className="small"
              onClick={() => {
                setSide('answer');
                onReveal(!revealed);
              }}
            >
              {revealed ? '정답 가리기' : '정답 열기'}
            </button>
            <button
              type="button"
              className="small primary"
              disabled={checking || parts.every((p) => !p.text.trim())}
              onClick={() => {
                setPlace(null);
                onCheck();
              }}
            >
              검사
            </button>
            {next}
          </span>
        </div>
        <ul className="given">{given}</ul>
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
                  ['answer', parts.length > 1 ? `${op}차 정답` : '정답'],
                ]}
                onChange={setSide}
              />
            ) : (
              <b>도면</b>
            )}
            <span className="muted">{showAnswer ? answerNote : drawingNote}</span>
          </div>
          {showAnswer ? (
            <NotesTable lines={part.answer.lines} notes={part.answer.notes} isToolChange={isToolChange} />
          ) : (
            drawing
          )}
        </div>
        <div className="writeside">
          {checks && (
            <div className="writeresult">
              {stale && <div className="msg info">검사한 뒤에 내용이 바뀌었습니다. [검사]를 다시 누르세요.</div>}
              {checks.skipped.map((name) => (
                <div key={name} className="muted">
                  {name}는 비어 있어 검사하지 않았습니다.
                </div>
              ))}
              <CheckResult checks={checks.list} onGo={go} />
            </div>
          )}
          <div className="nccol">
            <div className="nchead">
              {parts.length > 1 ? (
                <Choice
                  label="쓸 단계"
                  value={op}
                  options={parts.map((p) => [p.op, p.name] as const)}
                  onChange={setOp}
                />
              ) : (
                <b>{part.name}</b>
              )}
              <span className="row">
                <CopyButton className="small" getText={() => part.text} />
                <button type="button" className="small" onClick={() => downloadNc(part.fileName, part.text + '\n')}>
                  .nc 저장
                </button>
              </span>
            </div>
            {parts.map((p) => (
              <div key={p.op} className="writearea" hidden={p.op !== op}>
                <CodeArea
                  label={p.label}
                  text={p.text}
                  placeholder={p.placeholder}
                  go={place && (place.op ?? 1) === p.op ? place : null}
                  onEdit={(text) => onEdit(p.op, text)}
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
