import { useEffect, useRef } from 'react';

// 줄 번호가 붙은 G코드 입력 칸
export function CodeArea({
  label,
  text,
  placeholder,
  go,
  onEdit,
}: {
  label: string;
  text: string;
  placeholder?: string;
  /** 이 줄을 골라서 보여 준다. 같은 줄로 다시 가려면 새 객체를 준다 */
  go?: { line: number } | null;
  onEdit: (text: string) => void;
}) {
  const numbers = useRef<HTMLPreElement>(null);
  const area = useRef<HTMLTextAreaElement>(null);
  const lines = text.split(/\r?\n/);

  useEffect(() => {
    const el = area.current;
    if (!go || !el) return;
    const rows = el.value.split('\n'),
      start = rows.slice(0, go.line).reduce((n, row) => n + row.length + 1, 0);
    el.focus();
    el.setSelectionRange(start, start + (rows[go.line]?.length ?? 0));
    void el.scrollIntoView?.({ block: 'nearest' });
    el.scrollTop = (el.scrollHeight * go.line) / rows.length - el.clientHeight / 2;
  }, [go]);

  return (
    <div className="nceditor">
      <pre ref={numbers} aria-hidden="true">
        {lines.map((_, i) => i + 1).join('\n')}
      </pre>
      <textarea
        ref={area}
        className="nc"
        aria-label={label}
        placeholder={placeholder}
        spellCheck={false}
        value={text}
        onChange={(e) => onEdit(e.target.value)}
        onScroll={(e) => {
          if (numbers.current) numbers.current.scrollTop = e.currentTarget.scrollTop;
        }}
      />
    </div>
  );
}
