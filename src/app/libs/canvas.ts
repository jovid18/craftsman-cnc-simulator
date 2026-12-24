// 화면 배율에 맞춰 캔버스 크기를 정한다. 아직 화면에 없으면(크기 0) null
export function fitCanvas(cv: HTMLCanvasElement): { ctx: CanvasRenderingContext2D; w: number; h: number } | null {
  const w = cv.clientWidth,
    h = cv.clientHeight,
    ctx = w && h ? cv.getContext('2d') : null;
  if (!ctx) return null;
  const dpr = window.devicePixelRatio || 1,
    pw = Math.round(w * dpr),
    ph = Math.round(h * dpr);
  if (cv.width !== pw || cv.height !== ph) {
    cv.width = pw;
    cv.height = ph;
  }
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  return { ctx, w, h };
}
