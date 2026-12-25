import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { App } from './App';
import expectedMilling from './services/preset-gcode/milling.json';

beforeEach(() => {
  localStorage.clear();
  history.replaceState(null, '', '#');
});

const machine = (name: string) => screen.getByRole('button', { name, pressed: undefined });
const tab = (name: RegExp) => within(screen.getByRole('navigation')).getByRole('button', { name });

describe('기계 바꾸기', () => {
  it('밀링으로 시작하고, 바꾸면 제목과 주소가 따라온다', async () => {
    render(<App />);
    expect(screen.getByRole('heading', { name: '밀링 시뮬레이터' })).toBeInTheDocument();
    await userEvent.click(machine('선반'));
    expect(screen.getByRole('heading', { name: '선반 시뮬레이터' })).toBeInTheDocument();
    expect(document.title).toBe('선반 시뮬레이터');
    expect(location.hash).toBe('#/lathe');
  });

  it('마지막에 쓰던 기계로 다시 시작하고, 주소가 있으면 주소를 따른다', async () => {
    const first = render(<App />);
    await userEvent.click(machine('선반'));
    first.unmount();
    history.replaceState(null, '', '#');
    const second = render(<App />);
    expect(screen.getByRole('heading', { name: '선반 시뮬레이터' })).toBeInTheDocument();
    second.unmount();
    history.replaceState(null, '', '#/mill');
    render(<App />);
    expect(screen.getByRole('heading', { name: '밀링 시뮬레이터' })).toBeInTheDocument();
  });

  it('뒤로 가기로 주소가 바뀌어도 따라간다', () => {
    render(<App />);
    act(() => {
      history.replaceState(null, '', '#/lathe');
      window.dispatchEvent(new HashChangeEvent('hashchange'));
    });
    expect(screen.getByRole('heading', { name: '선반 시뮬레이터' })).toBeInTheDocument();
  });

  it('바꿨다가 돌아와도 하던 작업이 남아 있다', async () => {
    render(<App />);
    await userEvent.click(machine('선반'));
    await userEvent.click(screen.getByRole('button', { name: '3번' }));
    await userEvent.click(tab(/G코드/));
    const code = screen.getByLabelText('2차 G코드');
    await userEvent.type(code, '(메모)');
    await userEvent.click(machine('밀링'));
    expect(code).not.toBeVisible();
    await userEvent.click(machine('선반'));
    expect(screen.getByLabelText('2차 G코드')).toBeVisible();
    expect(screen.getByLabelText<HTMLTextAreaElement>('2차 G코드').value).toContain('(메모)');
  });
});

describe('밀링 화면', () => {
  it('공개도면을 누르면 G코드가 나오고, 새로 열면 이어서 하기를 권한다', async () => {
    const first = render(<App />);
    await userEvent.click(screen.getByRole('button', { name: '29번' }));
    expect(
      screen.getByText('G코드를 만드는 중입니다…', { selector: '.milling section:nth-of-type(2) *' }),
    ).toBeVisible();
    await userEvent.click(tab(/G코드/));
    const code = await screen.findByLabelText('G코드', {}, { timeout: 30_000 });
    expect(code.querySelectorAll('.ln')).toHaveLength(expectedMilling[28].filter(Boolean).length);
    first.unmount();

    render(<App />);
    expect(screen.queryByLabelText('G코드')).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: '이어서 하기 (공개도면 29번)' }));
    expect(await screen.findByLabelText('G코드', {}, { timeout: 30_000 })).toBeInTheDocument();
  });

  it('틀린 설정은 적용하지 않고 까닭을 보여 준다', async () => {
    render(<App />);
    await userEvent.click(tab(/엣지캠 설정/));
    expect(screen.queryByText(/교재와 다른 값/)).not.toBeInTheDocument();
    const number = screen.getByLabelText('드릴 번호');
    await userEvent.clear(number);
    await userEvent.type(number, '1{Enter}');
    expect(screen.getByRole('alert')).toHaveTextContent('공구 번호가 겹칩니다');
    expect(localStorage.getItem('mctcam.set.v2')).toBeNull();
    await userEvent.clear(number);
    await userEvent.type(number, '4{Enter}');
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expect(JSON.parse(localStorage.getItem('mctcam.set.v2')!).t3.no).toBe(4);
    expect(screen.getByText(/교재와 다른 값이 1개/)).toBeInTheDocument();
  });

  it('SLDPRT 파일은 여는 방법을 알려 준다', async () => {
    render(<App />);
    const input = document.querySelector<HTMLInputElement>('.milling input[type=file]')!;
    await userEvent.upload(input, new File([''], 'a.sldprt'));
    expect(await screen.findAllByText(/STEP\(\*\.step\)/)).not.toHaveLength(0);
  });
});

describe('선반 화면', () => {
  const openPreset = async (no: number) => {
    history.replaceState(null, '', '#/lathe');
    render(<App />);
    await userEvent.click(screen.getByRole('button', { name: `${no}번` }));
  };

  it('직접 고친 내용이 있으면 새 도면을 열기 전에 묻는다', async () => {
    await openPreset(1);
    await userEvent.type(screen.getByLabelText('2차 2번 점 Z'), '5');
    await userEvent.click(tab(/도면 입력/));
    await userEvent.click(screen.getByRole('button', { name: '2번' }));
    await userEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: '취소' }));
    expect(screen.getByRole('button', { name: '1번' })).toHaveAttribute('aria-pressed', 'true');
    await userEvent.click(screen.getByRole('button', { name: '2번' }));
    await userEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: '열기' }));
    await waitFor(() => expect(screen.getByText('공개도면 2번')).toBeVisible());
  });

  it('G코드를 고치면 표시하고, 다시 생성하면 돌아온다', async () => {
    await openPreset(1);
    await userEvent.click(tab(/G코드/));
    const code = screen.getByLabelText<HTMLTextAreaElement>('1차 G코드'),
      before = code.value;
    await userEvent.type(code, 'X');
    expect(screen.getByText('직접 수정됨')).toBeInTheDocument();
    await userEvent.click(screen.getAllByRole('button', { name: '다시 생성' })[0]);
    expect(code).toHaveValue(before);
    expect(screen.queryByText('직접 수정됨')).not.toBeInTheDocument();
  });

  it('시뮬레이션을 키보드로 한 줄씩 넘기고, 그 줄의 설명을 보여 준다', async () => {
    await openPreset(1);
    await userEvent.click(tab(/가공 시뮬레이션/));
    (document.activeElement as HTMLElement).blur();
    const list = screen.getByLabelText('G코드 줄'),
      current = () => list.querySelector('[aria-current]')?.textContent;
    expect(current()).toBeUndefined();
    await userEvent.keyboard('{End}');
    expect(current()).toContain('M00');
    expect(document.querySelector('.turning .linenote')).toHaveTextContent(/정지/);
    await userEvent.keyboard('{ArrowLeft}');
    expect(current()).not.toContain('M00');
    await userEvent.keyboard('{Home}');
    expect(current()).toBeUndefined();
  });
});
