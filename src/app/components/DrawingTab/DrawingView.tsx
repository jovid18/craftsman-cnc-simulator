import { type MouseEvent, useEffect, useRef, useState } from 'react';
import type { DrawingSource } from '@/app/hooks/use-drawing';
import type { ReadLabel, ReadResult } from '@/app/models/drawing';
import { drawOverlay, findLabel, type FixTarget } from '@/app/services/drawing/read-result';
import { type PopoverPlace, ReadPopover } from './ReadPopover';

const MAX_PAGE_PIXELS = 1600;
const POPOVER_WIDTH = 250;

export function DrawingView({
  source,
  read,
  selected,
  onFix,
}: {
  source: DrawingSource & { kind: 'pdf' };
  read: ReadResult<unknown> | null;
  selected: ReadLabel | null;
  onFix: (target: FixTarget, text: string, angle?: number) => void;
}) {
  const { pdf, pageNo } = source;
  const wrap = useRef<HTMLDivElement>(null);
  const page = useRef<HTMLCanvasElement>(null);
  const overlay = useRef<HTMLCanvasElement>(null);
  const [size, setSize] = useState<{ w: number; h: number } | null>(null);
  const [place, setPlace] = useState<PopoverPlace | null>(null);

  useEffect(() => {
    setSize(null);
    setPlace(null);
    let cancel = () => {};
    let gone = false;
    void (async () => {
      const { renderPage } = await import('@/app/libs/pdf');
      const cv = page.current;
      if (gone || !cv) return;
      const width = Math.min(MAX_PAGE_PIXELS, (wrap.current?.clientWidth || 900) * (window.devicePixelRatio || 1));
      const job = renderPage(pdf, pageNo, cv, width);
      cancel = job.cancel;
      if (await job.done) setSize({ w: cv.width, h: cv.height });
    })().catch(console.error);
    return () => {
      gone = true;
      cancel();
    };
  }, [pdf, pageNo]);

  useEffect(() => {
    if (overlay.current && read && size) drawOverlay(overlay.current, read, selected);
  }, [read, selected, size]);

  const openPopover = (e: MouseEvent<HTMLCanvasElement>) => {
    if (!read) return;
    const r = e.currentTarget.getBoundingClientRect(),
      k = read.page.W / r.width,
      left = e.clientX - r.left,
      top = e.clientY - r.top,
      x = left * k,
      y = top * k;
    setPlace({
      x,
      y,
      left: Math.max(4, Math.min(r.width - POPOVER_WIDTH, left)),
      top: top + 12,
      label: findLabel(read.labels, x, y),
    });
  };
  return (
    <div className="dwgwrap" ref={wrap}>
      <div className="readbase">
        <canvas ref={page} style={{ visibility: size ? 'visible' : 'hidden' }} />
        {read && size && (
          <canvas
            ref={overlay}
            className="readov"
            width={size.w}
            height={size.h}
            onClick={openPopover}
            aria-label="도면"
          />
        )}
        {place && (
          <ReadPopover
            key={`${place.x},${place.y}`}
            place={place}
            onClose={() => setPlace(null)}
            onApply={(text, angle) => {
              setPlace(null);
              onFix(place.label ?? { x: place.x, y: place.y, add: true }, text, angle);
            }}
          />
        )}
      </div>
    </div>
  );
}
