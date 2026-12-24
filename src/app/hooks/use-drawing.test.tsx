import { act, renderHook, waitFor } from '@testing-library/react';
import type { DrawingPage, ReadRequest, ReadResult } from '@/app/models/drawing';
import { useDrawing } from './use-drawing';

const page = (no: number, strokes = 200): DrawingPage => ({
  items: Array.from({ length: strokes }, () => ({ w: 1, p: [] })),
  fills: [],
  texts: [],
  W: no,
  H: 1,
});
// 1쪽은 표지, 2·3쪽이 도면이다
const PAGES = [page(1, 10), page(2), page(3)];

vi.mock('@/app/libs/pdf', () => ({
  openPdf: async (file: File) => {
    if (file.name === 'broken.pdf') throw new Error('손상된 파일');
    return { numPages: PAGES.length };
  },
  readPage: async (_pdf: unknown, no: number) => PAGES[no - 1],
}));

type Shape = { page: number; fixes: number };
const result = ({ page, pageNo, fixes }: ReadRequest, issues: string[]): ReadResult<Shape> => ({
  page,
  fail: '',
  issues: issues.map((msg) => ({ msg })),
  labels: [],
  paths: [],
  info: [],
  project: { page: pageNo, fixes: fixes.length },
});

function setup(readDrawing: (request: ReadRequest) => Promise<ReadResult<Shape>>) {
  const onRead = vi.fn();
  const hook = renderHook(() => useDrawing<Shape>({ readDrawing, wrongDrawing: () => '', onRead }));
  const open = (name = 'a.pdf') => act(() => hook.result.current.openPdfFile(new File([], name)));
  return { ...hook, onRead, open };
}

beforeEach(() => void vi.spyOn(console, 'error').mockImplementation(() => {}));

it('표지를 건너뛰고 첫 도면을 읽는다', async () => {
  const { onRead, open, result: r } = setup(async (q) => result(q, []));
  await open();
  expect(r.current.source).toMatchObject({ pageNo: 2 });
  expect(onRead).toHaveBeenLastCalledWith({ page: 2, fixes: 0 });
  expect(r.current.hold).toBe(false);
});

it('확인할 곳이 있으면 확인하기 전까지 막고, 숫자를 고치면 다시 막는다', async () => {
  const { open, result: r } = setup(async (q) => result(q, ['치수 2']));
  await open();
  expect(r.current.hold).toBe(true);
  act(() => r.current.confirm());
  expect(r.current.hold).toBe(false);
  act(() => r.current.fix({ x: 1, y: 1, add: true }, '35'));
  await waitFor(() => expect(r.current.busy).toBe(''));
  expect(r.current.fixes).toHaveLength(1);
  expect(r.current.hold).toBe(true);
  act(() => r.current.undoFixes());
  await waitFor(() => expect(r.current.fixes).toHaveLength(0));
});

it('읽는 사이에 다른 쪽을 고르면 앞의 결과를 버린다', async () => {
  const waiting: (() => void)[] = [];
  const { onRead, result: r } = setup((q) => new Promise((done) => waiting.push(() => done(result(q, [])))));
  act(() => void r.current.openPdfFile(new File([], 'a.pdf')));
  await waitFor(() => expect(waiting).toHaveLength(1));
  expect(r.current.hold).toBe(true);
  act(() => void r.current.selectPage(3));
  await waitFor(() => expect(waiting).toHaveLength(2));
  await act(async () => waiting[1]());
  await act(async () => waiting[0]());
  expect(onRead).toHaveBeenLastCalledWith({ page: 3, fixes: 0 });
});

it('열 수 없는 PDF는 까닭을 알린다', async () => {
  const { open, result: r } = setup(async (q) => result(q, []));
  await open('broken.pdf');
  expect(r.current.error).toBe('PDF를 열 수 없습니다: 손상된 파일');
  expect(r.current.busy).toBe('');
});

it('계산이 실패하면 앞의 형상을 지운다', async () => {
  const {
    onRead,
    open,
    result: r,
  } = setup(async () => {
    throw new Error('멈춤');
  });
  await open();
  expect(r.current.error).toContain('멈춤');
  expect(onRead).toHaveBeenLastCalledWith(null);
});
