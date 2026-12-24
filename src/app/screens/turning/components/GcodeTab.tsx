import { useState } from 'react';
import { CopyButton } from '@/app/components/CopyButton';
import { downloadNc } from '@/app/libs/browser';
import type { Operation } from '@/app/models/turning-project';
import { joinPrograms, programNumber } from '@/app/services/turning/project';
import { printPrograms } from '../print-programs';
import type { Turning } from '../use-turning';

export function GcodeTab({ turning }: { turning: Turning }) {
  const { project, texts } = turning;
  const [popupBlocked, setPopupBlocked] = useState(false);
  const number = programNumber(project.s.o3 || '3000');
  const joined = () => joinPrograms(texts[1], texts[2], project.s.o3);
  return (
    <>
      <div className="card joinbar">
        <span className="muted">
          <b>1·2차 연속 프로그램 ({number}.nc)</b> – 1차 가공이 <code>M00</code>에서 멈추면 소재를 돌려 물리고 2차 원점
          설정 후 시작 버튼을 누르면 2차 가공이 이어집니다.
        </span>
        <span className="row">
          <button type="button" className="small" onClick={() => setPopupBlocked(!printPrograms(turning))}>
            인쇄용 보기
          </button>
          <CopyButton className="small" label="연속 프로그램 복사" getText={joined} />
          <button type="button" className="small primary" onClick={() => downloadNc(`${number}.nc`, joined() + '\n')}>
            연속 프로그램 .nc 저장
          </button>
        </span>
      </div>
      {popupBlocked && (
        <div className="msg err" role="alert">
          인쇄 창을 열 수 없습니다. 브라우저의 팝업 차단을 풀거나 복사·저장을 이용하세요.
        </div>
      )}
      <div className="ncwrap">
        <ProgramColumn turning={turning} op={1} name="1차 가공 · 척킹부" />
        <ProgramColumn turning={turning} op={2} name="2차 가공" />
      </div>
    </>
  );
}

function ProgramColumn({ turning, op, name }: { turning: Turning; op: Operation; name: string }) {
  const { project, texts, lines, edits, editProgram } = turning;
  const [showNotes, setShowNotes] = useState(false);
  const number = programNumber(project.s[`o${op}`]),
    edited = edits[op] != null;
  return (
    <div className="nccol">
      <div className="nchead">
        <span>
          <b>
            {name} ({number})
          </b>
          {edited && <span className="badge">직접 수정됨</span>}
        </span>
        <span className="row">
          <button
            type="button"
            className="small"
            disabled={!edited}
            title="직접 고친 내용을 지우고 형상에서 다시 만듭니다"
            onClick={() => editProgram(op, null)}
          >
            다시 생성
          </button>
          <button type="button" className="small" aria-pressed={showNotes} onClick={() => setShowNotes(!showNotes)}>
            {showNotes ? '코드 편집' : '해설'}
          </button>
          <CopyButton className="small" getText={() => texts[op]} />
          <button type="button" className="small" onClick={() => downloadNc(`${number}.nc`, texts[op] + '\n')}>
            .nc 저장
          </button>
        </span>
      </div>
      {showNotes ? (
        <div className="notes">
          {lines[op] ? (
            <table>
              <tbody>
                {lines[op].map(([code, note], i) => (
                  <tr key={i}>
                    <td className="ln">{i + 1}</td>
                    <td className="c">{code}</td>
                    <td className="n">{note}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : (
            <div className="msg warn">
              직접 수정한 프로그램에는 해설이 표시되지 않습니다. ‘다시 생성’을 누르면 자동 생성 프로그램으로 돌아갑니다.
            </div>
          )}
        </div>
      ) : (
        <textarea
          className="nc"
          aria-label={`${op}차 G코드`}
          spellCheck={false}
          value={texts[op]}
          onChange={(e) => editProgram(op, e.target.value)}
        />
      )}
    </div>
  );
}
