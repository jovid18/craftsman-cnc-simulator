import { useState } from 'react';
import { CopyButton } from '@/app/components/CopyButton';
import { downloadNc } from '@/app/libs/browser';
import { CodeArea } from './CodeArea';
import { NotesTable } from './NotesTable';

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
  /** 줄마다의 설명 */
  notes: string[];
  edited: boolean;
  isToolChange: RegExp;
  /** null이면 고친 내용을 버리고 형상에서 만든 것으로 돌아간다 */
  onEdit: (text: string | null) => void;
}) {
  const [showNotes, setShowNotes] = useState(false);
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
          직접 고친 G코드는 형상이나 설정을 바꿔도 따라 바뀌지 않습니다. 바꾼 값을 넣으려면 ‘다시 생성’을 누르세요.
        </div>
      )}
      {showNotes ? (
        <NotesTable lines={text.split(/\r?\n/)} notes={notes} isToolChange={isToolChange} />
      ) : (
        <CodeArea label={label} text={text} onEdit={onEdit} />
      )}
    </div>
  );
}
