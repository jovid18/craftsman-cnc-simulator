import { type InputHTMLAttributes, useState } from 'react';

// 다 쓴 뒤(다른 곳을 누르거나 Enter) 값을 넘긴다. 쓰는 중에는 G코드를 다시 만들지 않는다.
// 비워 두면 앞의 값으로 돌아간다
export function NumberField({
  value,
  onCommit,
  ...props
}: { value: number | undefined; onCommit: (value: number) => void } & Omit<
  InputHTMLAttributes<HTMLInputElement>,
  'value' | 'onChange' | 'type'
>) {
  const [draft, setDraft] = useState<string | null>(null);

  const commit = () => {
    if (draft == null) return;
    setDraft(null);
    const next = draft.trim() === '' ? NaN : Number(draft);
    if (isFinite(next) && next !== value) onCommit(next);
  };
  return (
    <input
      type="number"
      step="any"
      {...props}
      value={draft ?? value ?? ''}
      onChange={(e) => setDraft(e.target.value)}
      onBlur={commit}
      onKeyDown={(e) => {
        if (e.key === 'Enter') commit();
      }}
    />
  );
}
