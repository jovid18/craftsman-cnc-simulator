import { useEffect, useRef, useState } from 'react';
import type { PDFDocumentProxy } from '@/app/libs/pdf';
import type { DrawingPage, ReadFix, ReadRequest, ReadResult } from '@/app/models/drawing';
import { addFix, type FixTarget } from '@/app/services/drawing/read-result';

export type DrawingSource =
  | { kind: 'pdf'; name: string; pdf: PDFDocumentProxy; pageNo: number }
  | { kind: 'image'; name: string; url: string };

interface DrawingState<P> {
  source: DrawingSource | null;
  busy: string;
  error: string;
  read: ReadResult<P> | null;
  fixes: ReadFix[];
  confirmed: boolean;
}
const EMPTY = { source: null, busy: '', error: '', read: null, fixes: [], confirmed: false };

// 도면으로 볼 만한 선의 수. 표지나 설명 쪽은 이보다 적다
const MIN_DRAWING_STROKES = 150;

export type Drawing<P> = ReturnType<typeof useDrawing<P>>;

const messageOf = (e: unknown) => (e instanceof Error ? e.message : String(e));

// 도면을 열고, 읽고, 사람이 고친 숫자로 다시 읽는다. 결과가 바뀔 때마다 onRead를 부른다 (읽지 못했으면 null)
export function useDrawing<P>({
  readDrawing,
  wrongDrawing,
  onRead,
}: {
  readDrawing: (request: ReadRequest) => Promise<ReadResult<P>>;
  wrongDrawing: (page: DrawingPage) => string;
  onRead: (project: P | null) => void;
}) {
  const [state, setState] = useState<DrawingState<P>>(EMPTY);
  // 읽는 사이에 다른 도면이나 쪽을 고르면 앞의 결과는 버린다
  const turn = useRef(0);
  const { source, busy, read, fixes, confirmed } = state;
  const imageUrl = source?.kind === 'image' ? source.url : null;

  useEffect(() => {
    if (imageUrl) return () => URL.revokeObjectURL(imageUrl);
  }, [imageUrl]);

  const patch = (next: Partial<DrawingState<P>>) => setState((s) => ({ ...s, ...next }));

  const interpret = async (mine: number, request: ReadRequest) => {
    patch({ busy: '도면을 읽는 중입니다…', error: '', fixes: request.fixes, confirmed: false });
    try {
      const result = await readDrawing(request);
      if (mine !== turn.current) return;
      patch({ busy: '', read: result });
      onRead(result.project);
    } catch (e) {
      if (mine !== turn.current) return;
      console.error(e);
      patch({ busy: '', read: null, error: `도면을 읽지 못했습니다: ${messageOf(e)}` });
      onRead(null);
    }
  };

  const openPage = async (mine: number, pdf: PDFDocumentProxy, name: string, pageNo: number) => {
    const { readPage } = await import('@/app/libs/pdf');
    const page = await readPage(pdf, pageNo);
    if (mine === turn.current) await interpret(mine, { page, pageNo, fileName: name, fixes: [] });
  };

  const openPdfFile = async (file: File) => {
    const mine = ++turn.current;
    onRead(null);
    setState({ ...EMPTY, busy: 'PDF를 여는 중…' });
    try {
      const { openPdf, readPage } = await import('@/app/libs/pdf');
      const pdf = await openPdf(file);
      let pageNo = 1;
      for (let p = 1; p <= pdf.numPages; p++) {
        const page = await readPage(pdf, p);
        if (page.items.length > MIN_DRAWING_STROKES && !wrongDrawing(page)) {
          pageNo = p;
          break;
        }
      }
      if (mine !== turn.current) return;
      patch({ source: { kind: 'pdf', name: file.name, pdf, pageNo } });
      await openPage(mine, pdf, file.name, pageNo);
    } catch (e) {
      if (mine !== turn.current) return;
      console.error(e);
      patch({ busy: '', error: `PDF를 열 수 없습니다: ${messageOf(e)}` });
    }
  };

  const openImage = (file: File) => {
    turn.current++;
    onRead(null);
    setState({ ...EMPTY, source: { kind: 'image', name: file.name, url: URL.createObjectURL(file) } });
  };

  const selectPage = async (pageNo: number) => {
    if (source?.kind !== 'pdf') return;
    const mine = ++turn.current;
    onRead(null);
    setState({ ...EMPTY, source: { ...source, pageNo }, busy: '도면을 읽는 중입니다…' });
    try {
      await openPage(mine, source.pdf, source.name, pageNo);
    } catch (e) {
      if (mine !== turn.current) return;
      console.error(e);
      patch({ busy: '', error: `도면을 읽지 못했습니다: ${messageOf(e)}` });
    }
  };

  const readAgain = (next: ReadFix[]) => {
    if (source?.kind !== 'pdf' || !read) return;
    void interpret(++turn.current, { page: read.page, pageNo: source.pageNo, fileName: source.name, fixes: next });
  };

  return {
    ...state,
    // 읽는 중이거나 확인할 곳이 남아 있으면 G코드를 내보내지 않는다
    hold: busy !== '' || (!!read?.issues.length && !confirmed),
    openPdfFile,
    openImage,
    selectPage,
    fix: (target: FixTarget, text: string, angle?: number) => readAgain(addFix(fixes, target, text, angle)),
    undoFixes: () => readAgain([]),
    confirm: () => patch({ confirmed: true }),
    close: () => {
      turn.current++;
      setState(EMPTY);
    },
  };
}
