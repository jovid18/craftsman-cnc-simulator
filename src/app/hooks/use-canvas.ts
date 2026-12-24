import { type RefObject, useEffect, useRef } from 'react';

// 화면이 다시 그려지거나 캔버스 크기가 바뀔 때마다 draw를 부른다. 숨은 캔버스(크기 0)는 그리지 않는다
export function useCanvas(draw: (cv: HTMLCanvasElement) => void): RefObject<HTMLCanvasElement | null> {
  const ref = useRef<HTMLCanvasElement>(null);
  const latest = useRef(draw);

  useEffect(() => {
    latest.current = draw;
    if (ref.current?.clientWidth) draw(ref.current);
  });

  useEffect(() => {
    const cv = ref.current;
    if (!cv) return;
    const observer = new ResizeObserver(() => {
      if (cv.clientWidth) latest.current(cv);
    });
    observer.observe(cv);
    return () => observer.disconnect();
  }, []);

  return ref;
}
