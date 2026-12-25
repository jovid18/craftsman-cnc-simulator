import { useRef, useState } from 'react';
import { CopyButton } from '@/app/components/CopyButton';
import { downloadNc } from '@/app/libs/browser';

// 밀링과 선반이 함께 쓰는 G코드 편집 칸
export function ProgramEditor({
  title,
  label,
  fileName,
  text,
  notes,
  edited,
  isToolChange,
  onEdit,
}: {
  title: string;
  label: string;
  fileName: string;
  text: string;
  /** 줄마다의 설명. 직접 고친 프로그램에는 없다 */
  notes: string[] | null;
  edited: boolean;
  isToolChange: RegExp;
  /** null이면 고친 내용을 버리고 형상에서 만든 것으로 돌아간다 */
  onEdit: (text: string | null) => void;
}) {
  const [showNotes, setShowNotes] = useState(false);
  const numbers = useRef<HTMLPreElement>(null);
  const lines = text.split(/\r?\n/);
  return (
    <div className="nccol">
      <div className="nchead">
        <span>
          <b>{title}</b>
          {edited && <span className="badge">직접 수정됨</span>}
        </span>
        <span className="row">
          <button
            type="button"
            className="small"
            disabled={!edited}
            title="직접 고친 내용을 지우고 형상에서 다시 만듭니다"
            onClick={() => onEdit(null)}
          >
            다시 생성
          </button>
          <button type="button" className="small" aria-pressed={showNotes} onClick={() => setShowNotes(!showNotes)}>
            {showNotes ? '코드 편집' : '해설'}
          </button>
          <CopyButton className="small" getText={() => text} />
          <button type="button" className="small" onClick={() => downloadNc(fileName, text + '\n')}>
            .nc 저장
          </button>
        </span>
      </div>
      {edited && (
        <div className="msg info">
          직접 고친 G코드는 형상이나 절삭 조건을 바꿔도 따라 바뀌지 않습니다. 바꾼 값을 넣으려면 ‘다시 생성’을 누르세요.
        </div>
      )}
      {showNotes ? (
        <div className="notes">
          {notes ? (
            <table>
              <tbody>
                {lines.map((line, i) => (
                  <tr key={i} className={isToolChange.test(line) ? 'tc' : undefined}>
                    <td className="ln">{i + 1}</td>
                    <td className="c">{line}</td>
                    <td className="n">{notes[i]}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : (
            <div className="msg warn">직접 수정한 프로그램에는 해설이 표시되지 않습니다.</div>
          )}
        </div>
      ) : (
        <div className="nceditor">
          <pre ref={numbers} aria-hidden="true">
            {lines.map((_, i) => i + 1).join('\n')}
          </pre>
          <textarea
            className="nc"
            aria-label={label}
            spellCheck={false}
            value={text}
            onChange={(e) => onEdit(e.target.value)}
            onScroll={(e) => {
              if (numbers.current) numbers.current.scrollTop = e.currentTarget.scrollTop;
            }}
          />
        </div>
      )}
    </div>
  );
}
