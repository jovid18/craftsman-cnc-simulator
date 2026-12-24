import { type FormEvent, useState } from 'react';
import type { ReadLabel } from '@/app/models/drawing';

export interface PopoverPlace {
  /** 도면 좌표 */
  x: number;
  y: number;
  /** 화면 좌표 */
  left: number;
  top: number;
  label: ReadLabel | null;
}

export function ReadPopover({
  place,
  onApply,
  onClose,
}: {
  place: PopoverPlace;
  /** 빈 글자는 숫자가 아니라는 뜻이다 */
  onApply: (text: string, angle?: number) => void;
  onClose: () => void;
}) {
  const { label, left, top } = place;
  const [text, setText] = useState(label?.s ?? '');
  const [vertical, setVertical] = useState(false);

  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (text.trim()) onApply(text, label ? undefined : vertical ? -90 : 0);
    else onClose();
  };
  return (
    <form
      className="readpop"
      style={{ left, top }}
      onSubmit={submit}
      onKeyDown={(e) => {
        if (e.key === 'Escape') onClose();
      }}
    >
      <b>{label ? '읽은 숫자 고치기' : '못 읽은 숫자 넣기'}</b>
      <div className="muted">예: 34.5 · ∅8 · R6 · C5 · 2-R7 · 45°</div>
      <div className="row">
        <input
          type="text"
          aria-label="숫자"
          autoFocus
          onFocus={(e) => e.target.select()}
          value={text}
          onChange={(e) => setText(e.target.value)}
        />
        {!label && (
          <label className="muted">
            <input type="checkbox" checked={vertical} onChange={(e) => setVertical(e.target.checked)} /> 세로 글자
          </label>
        )}
      </div>
      <div className="row">
        <button type="submit" className="small primary">
          적용
        </button>
        {label && (
          <button type="button" className="small" onClick={() => onApply('')}>
            숫자가 아님
          </button>
        )}
        <button type="button" className="small" onClick={onClose}>
          취소
        </button>
      </div>
    </form>
  );
}
