import type { ReactNode } from 'react';

export function PresetGrid({
  thumbnails,
  selected,
  onSelect,
}: {
  thumbnails: ReactNode[];
  /** 지금 열린 공개도면 번호. 다른 도면이면 0 */
  selected: number;
  onSelect: (no: number) => void;
}) {
  return (
    <div className="presetgrid">
      {thumbnails.map((thumbnail, i) => (
        <button
          key={i}
          type="button"
          className={i + 1 === selected ? 'on' : ''}
          aria-pressed={i + 1 === selected}
          onClick={() => onSelect(i + 1)}
        >
          {thumbnail}
          {i + 1}번
        </button>
      ))}
    </div>
  );
}
