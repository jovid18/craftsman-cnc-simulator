import { memo, useEffect, useMemo, useRef } from 'react';

// 줄이 천 개 가까이 되므로 재생 중에는 지금 줄의 표시만 옮긴다
export const GcodeList = memo(function GcodeList({
  lines,
  current,
  isToolChange,
  onSelect,
}: {
  lines: string[];
  current: number | null;
  isToolChange: RegExp;
  onSelect: (line: number) => void;
}) {
  const box = useRef<HTMLPreElement>(null);
  const select = useRef(onSelect);
  select.current = onSelect;

  const rows = useMemo(
    () =>
      lines.map((line, i) => (
        <span key={i} className={`ln${isToolChange.test(line) ? ' tc' : ''}`} onClick={() => select.current(i)}>
          <i>{i + 1}</i>
          {line || ' '}
        </span>
      )),
    [lines, isToolChange],
  );

  useEffect(() => {
    const pre = box.current;
    if (!pre) return;
    const row = current == null ? null : (pre.children[current] as HTMLElement | undefined);
    row?.classList.add('cur');
    row?.setAttribute('aria-current', 'true');
    pre.scrollTop = row ? row.offsetTop - pre.clientHeight / 2 : 0;
    return () => {
      row?.classList.remove('cur');
      row?.removeAttribute('aria-current');
    };
  }, [current, rows]);

  return (
    <pre className="nc ncside" ref={box} aria-label="G코드 줄">
      {rows}
    </pre>
  );
});
