import { useRef, useState } from 'react';
import { useCanvas } from '@/app/hooks/use-canvas';
import { GLView } from '@/app/services/milling/gl-view';

// 다 깎은 모양을 돌려 보는 3D. of가 바뀔 때만 모양을 다시 만든다
export function Solid({ of, paint }: { of: object; paint: (view: GLView) => void }) {
  const view = useRef<GLView | null>(null);
  const shown = useRef<object | null>(null);
  const [supported, setSupported] = useState(true);
  const canvas = useCanvas((cv) => {
    view.current ??= new GLView(cv);
    if (!view.current.ok) {
      setSupported(false);
      return;
    }
    if (shown.current !== of) {
      paint(view.current);
      shown.current = of;
    }
    view.current.draw();
  });
  if (!supported) return <p className="muted">이 컴퓨터에서는 3D를 볼 수 없습니다. 옆의 다른 보기를 누르세요.</p>;
  return (
    <figure className="result">
      <canvas ref={canvas} className="solid" role="img" aria-label="다 깎은 모양 3D" />
      <figcaption className="muted">
        끌면 돌아가고 휠로 확대합니다{' '}
        <button
          type="button"
          className="small"
          onClick={() => {
            view.current?.resetView();
            view.current?.draw();
          }}
        >
          처음 위치로
        </button>
      </figcaption>
    </figure>
  );
}
