import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ReadRequest } from '@/app/models/drawing';
import type { MadeAnswer } from '@/app/services/grading';
import { DrawingToAnswer } from './DrawingToAnswer';

const PAGE = { items: [], fills: [], texts: [], W: 100, H: 100 };
vi.mock('@/app/libs/pdf', () => ({
  openPdf: async () => ({ numPages: 1 }),
  readPage: async () => PAGE,
  renderPage: () => ({ done: Promise.resolve(false), cancel: () => {} }),
}));

const LABEL = { s: '12', x: 1, y: 1, w: 1, h: 1, a: 0, used: true };
const made: MadeAnswer<string> = { texts: { 1: 'G00', 2: '' }, job: '도면의 소재', notes: [['warn', '살펴볼 것']] };

const upload = () =>
  userEvent.upload(screen.getByLabelText('도면 PDF 열기'), new File(['x'], '도면.pdf', { type: 'application/pdf' }));
const pick = async (no: number) => {
  await userEvent.click(screen.getByRole('button', { name: '공개도면 고르기' }));
  await userEvent.click(screen.getByRole('button', { name: `${no}번` }));
};

async function open({
  pdf = true,
  issues = ['치수가 어긋납니다'],
  written = false,
  make = vi.fn(async () => made),
} = {}) {
  const onMade = vi.fn(),
    onStale = vi.fn(),
    onShow = vi.fn();
  render(
    <DrawingToAnswer
      readDrawing={async ({ fixes }: ReadRequest) => ({
        page: PAGE,
        fail: '',
        issues: issues.map((msg) => ({ msg })),
        labels: [LABEL],
        paths: [],
        info: [],
        project: { fixes: fixes.length },
      })}
      wrongDrawing={() => ''}
      make={make}
      presets={[7, 8].map((no) => ({ project: { fixes: no }, thumbnail: null }))}
      job="처음 소재"
      written={written}
      tools="처음 공구"
      untouched
      onMade={onMade}
      onStale={onStale}
      onShow={onShow}
    />,
  );
  if (pdf) await upload();
  return { make, onMade, onStale, onShow };
}
const CONFIRM = '확인했습니다 → G코드 만들기';

it('확인할 곳을 확인하기 전에는 G코드를 만들지 않는다', async () => {
  const { make, onMade } = await open();
  const confirm = await screen.findByRole('button', { name: CONFIRM });
  expect(screen.getByText('치수가 어긋납니다')).toBeInTheDocument();
  expect(make).not.toHaveBeenCalled();
  await userEvent.click(confirm);
  await waitFor(() => expect(onMade).toHaveBeenCalledExactlyOnceWith(made, false));
  expect(make).toHaveBeenCalledWith({ fixes: 0 }, '처음 소재');
  expect(screen.getByText('살펴볼 것')).toBeInTheDocument();
  // ①의 값을 고친 뒤 다시 만들 수 있다
  await userEvent.click(screen.getByRole('button', { name: 'G코드 다시 만들기' }));
  await waitFor(() => expect(onMade).toHaveBeenCalledTimes(2));
});

it('확인할 곳이 없어도 겹치는지 본 뒤에 만든다', async () => {
  const { make } = await open({ issues: [] });
  const confirm = await screen.findByRole('button', { name: /겹칩니다/ });
  expect(make).not.toHaveBeenCalled();
  await userEvent.click(confirm);
  expect(make).toHaveBeenCalledOnce();
});

it('이미 쓴 정답이 있으면 묻고, 취소하면 그대로 둔다', async () => {
  const { make } = await open({ written: true });
  await userEvent.click(await screen.findByRole('button', { name: CONFIRM }));
  await userEvent.click(screen.getByRole('button', { name: '취소' }));
  expect(make).not.toHaveBeenCalled();
  await userEvent.click(screen.getByRole('button', { name: CONFIRM }));
  await userEvent.click(screen.getByRole('button', { name: '바꾸기' }));
  expect(make).toHaveBeenCalledOnce();
});

it('만든 뒤에 숫자를 고치면 앞의 정답을 쓰지 말라고 알린다', async () => {
  const { onMade, onStale } = await open();
  await userEvent.click(await screen.findByRole('button', { name: CONFIRM }));
  await waitFor(() => expect(onMade).toHaveBeenCalled());
  expect(onStale).not.toHaveBeenCalled();
  const label = screen.getByLabelText('읽은 숫자 1');
  await userEvent.clear(label);
  await userEvent.type(label, '15{Enter}');
  expect(await screen.findByRole('alert')).toHaveTextContent('G코드를 다시 만드세요');
  expect(onStale).toHaveBeenCalled();
  expect(screen.getByRole('button', { name: CONFIRM })).toBeInTheDocument();
});

it('만들지 못하면 까닭을 알리고 정답을 건드리지 않는다', async () => {
  const { onMade } = await open({ make: vi.fn(async () => Promise.reject(new Error('엔드밀이 없습니다'))) });
  await userEvent.click(await screen.findByRole('button', { name: CONFIRM }));
  expect(await screen.findByText('G코드를 만들지 못했습니다: 엔드밀이 없습니다')).toBeInTheDocument();
  expect(onMade).not.toHaveBeenCalled();
});

it('공개도면을 고르면 바로 만들고, PDF를 열면 앞의 정답이라고 알린다', async () => {
  const { make, onMade, onStale, onShow } = await open({ pdf: false });
  await pick(2);
  await waitFor(() => expect(onMade).toHaveBeenCalledExactlyOnceWith(made, false));
  expect(make).toHaveBeenCalledWith({ fixes: 8 }, '처음 소재');
  expect(screen.getByText('공개도면 2번')).toBeInTheDocument();
  expect(onShow).toHaveBeenLastCalledWith({ project: { fixes: 8 } });
  expect(screen.queryByRole('button', { name: '1번' })).toBeNull();
  await upload();
  expect(await screen.findByRole('alert')).toHaveTextContent('G코드를 다시 만드세요');
  expect(screen.queryByText('공개도면 2번')).toBeNull();
  expect(onShow).toHaveBeenLastCalledWith({ source: expect.objectContaining({ name: '도면.pdf' }) });
  expect(onStale).toHaveBeenCalled();
});

it('공개도면을 고를 때도 이미 쓴 정답이 있으면 묻는다', async () => {
  const { make } = await open({ pdf: false, written: true });
  await pick(1);
  await userEvent.click(screen.getByRole('button', { name: '취소' }));
  expect(make).not.toHaveBeenCalled();
  expect(screen.queryByText('공개도면 1번')).toBeNull();
});

it('만드는 사이에 다른 도면을 고르면 앞의 결과를 버린다', async () => {
  const finish: ((m: typeof made) => void)[] = [];
  const { onMade } = await open({ pdf: false, make: vi.fn(() => new Promise<typeof made>((r) => finish.push(r))) });
  await pick(1);
  await pick(2);
  const second = { ...made, job: '둘째' };
  finish[1](second);
  await waitFor(() => expect(onMade).toHaveBeenCalledExactlyOnceWith(second, false));
  finish[0](made);
  await new Promise((r) => setTimeout(r));
  expect(onMade).toHaveBeenCalledOnce();
});
