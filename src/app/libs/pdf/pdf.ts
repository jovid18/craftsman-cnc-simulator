import * as pdfjs from 'pdfjs-dist';
import type { PDFDocumentProxy, RenderTask } from 'pdfjs-dist';
import workerUrl from 'pdfjs-dist/build/pdf.worker.min.js?url';
import type { DrawingPage } from '@/app/models/drawing';
import { pdfItems } from './pdf-items';

pdfjs.GlobalWorkerOptions.workerSrc = workerUrl;

export type { PDFDocumentProxy };

// isEvalSupported: false — 도면 파일 안의 글꼴 정보가 코드로 실행되지 않게 한다 (CVE-2024-4367)
export const openPdf = async (file: File): Promise<PDFDocumentProxy> =>
  pdfjs.getDocument({ data: new Uint8Array(await file.arrayBuffer()), isEvalSupported: false }).promise;

export const readPage = async (pdf: PDFDocumentProxy, pageNo: number): Promise<DrawingPage> =>
  pdfItems(await pdf.getPage(pageNo));

export function renderPage(pdf: PDFDocumentProxy, pageNo: number, cv: HTMLCanvasElement, width: number) {
  let task: RenderTask | null = null,
    cancelled = false;
  const done = (async () => {
    const page = await pdf.getPage(pageNo);
    const ctx = cv.getContext('2d');
    if (cancelled || !ctx) return false;
    const viewport = page.getViewport({ scale: width / page.getViewport({ scale: 1 }).width });
    cv.width = Math.round(viewport.width);
    cv.height = Math.round(viewport.height);
    task = page.render({ canvasContext: ctx, viewport, background: '#fff' });
    try {
      await task.promise;
    } catch (e) {
      if (cancelled) return false;
      throw e;
    }
    return !cancelled;
  })();
  // 쪽을 빨리 넘기면 앞의 그리기를 멈춘다
  const cancel = () => {
    cancelled = true;
    task?.cancel();
  };
  return { done, cancel };
}
