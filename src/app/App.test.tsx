import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { App } from './App';
import { normalizeProject } from './services/turning/project';
import expectedMilling from './services/preset-gcode/milling.json';

const BASE = import.meta.env.BASE_URL;

beforeEach(() => {
  localStorage.clear();
  history.replaceState(null, '', BASE);
});

const machine = (name: string) => screen.getByRole('button', { name, pressed: undefined });
const tab = (name: RegExp) => within(screen.getByRole('navigation')).getByRole('button', { name });

describe('기계 바꾸기', () => {
  it('밀링으로 시작하고, 바꾸면 제목과 주소가 따라온다', async () => {
    render(<App />);
    expect(screen.getByRole('heading', { name: '밀링 시뮬레이터' })).toBeInTheDocument();
    await userEvent.click(machine('선반'));
    expect(screen.getByRole('heading', { name: '선반 시뮬레이터' })).toBeInTheDocument();
    expect(document.title).toBe('도면 입력 · 선반 시뮬레이터');
    expect(location.pathname).toBe(`${BASE}lathe/drawing`);
  });

  it('마지막에 쓰던 기계로 다시 시작하고, 주소가 있으면 주소를 따른다', async () => {
    const first = render(<App />);
    await userEvent.click(machine('선반'));
    first.unmount();
    history.replaceState(null, '', BASE);
    const second = render(<App />);
    expect(screen.getByRole('heading', { name: '선반 시뮬레이터' })).toBeInTheDocument();
    second.unmount();
    history.replaceState(null, '', `${BASE}mill/drawing`);
    render(<App />);
    expect(screen.getByRole('heading', { name: '밀링 시뮬레이터' })).toBeInTheDocument();
  });

  it('탭마다 주소가 있고, 뒤로 가기로 앞 화면에 돌아온다', async () => {
    render(<App />);
    await userEvent.click(machine('선반'));
    await userEvent.click(tab(/형상/));
    expect(location.pathname).toBe(`${BASE}lathe/shape`);
    expect(document.title).toBe('형상 · 선반 시뮬레이터');
    act(() => history.back());
    await waitFor(() => expect(tab(/도면 입력/)).toHaveAttribute('aria-current', 'page'));
    act(() => history.back());
    expect(await screen.findByRole('heading', { name: '밀링 시뮬레이터' })).toBeInTheDocument();
  });

  it('주소로 열면 그 화면이 바로 나오고, 없는 주소는 도면 입력으로 간다', () => {
    history.replaceState(null, '', `${BASE}mill/edgecam`);
    const first = render(<App />);
    expect(tab(/엣지캠 설정/)).toHaveAttribute('aria-current', 'page');
    first.unmount();
    history.replaceState(null, '', `${BASE}mill/none`);
    render(<App />);
    expect(location.pathname).toBe(`${BASE}mill/drawing`);
  });

  it('보여 줄 것이 없는 탭은 잠그고, 주소로 들어와도 도면 입력으로 보낸다', async () => {
    history.replaceState(null, '', `${BASE}mill/gcode`);
    render(<App />);
    expect(location.pathname).toBe(`${BASE}mill/drawing`);
    for (const name of [/형상/, /G코드/, /가공 시뮬레이션/]) expect(tab(name)).toBeDisabled();
    expect(tab(/엣지캠 설정/)).toBeEnabled();
    await userEvent.click(screen.getByRole('button', { name: '1번' }));
    for (const name of [/형상/, /G코드/, /가공 시뮬레이션/]) expect(tab(name)).toBeEnabled();

    await userEvent.click(machine('선반'));
    expect(tab(/형상/)).toBeEnabled();
    for (const name of [/G코드/, /가공 시뮬레이션/]) expect(tab(name)).toBeDisabled();
    await userEvent.click(screen.getByRole('button', { name: '1번' }));
    for (const name of [/G코드/, /가공 시뮬레이션/]) expect(tab(name)).toBeEnabled();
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
    // 계산이 빨리 끝나면 금방 사라지므로 누르기 전부터 지켜본다
    const building = screen.findByText('G코드를 만드는 중입니다…', { selector: '.milling section:nth-of-type(2) *' });
    await userEvent.click(screen.getByRole('button', { name: '29번' }));
    await building;
    await userEvent.click(tab(/G코드/));
    const code = await screen.findByLabelText('G코드', {}, { timeout: 30_000 });
    expect(code).toHaveValue(expectedMilling[28].filter(Boolean).join('\n'));
    first.unmount();

    render(<App />);
    expect(screen.queryByLabelText('G코드')).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: '이어서 하기 (공개도면 29번)' }));
    expect(await screen.findByLabelText('G코드', {}, { timeout: 30_000 })).toBeInTheDocument();
  });

  it('도면마다 다른 값은 형상에, 모든 도면에 쓰는 값은 엣지캠 설정에 있다', async () => {
    render(<App />);
    await userEvent.click(screen.getByRole('button', { name: '1번' }));
    expect(screen.getByLabelText(/프로그램 번호 O/)).toBeVisible();
    const drill = screen.getByLabelText('드릴 번호');
    expect(drill).not.toBeVisible();
    await userEvent.click(tab(/엣지캠 설정/));
    expect(drill).toBeVisible();
    expect(screen.getByLabelText(/프로그램 번호 O/)).not.toBeVisible();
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
    history.replaceState(null, '', `${BASE}lathe/drawing`);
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

  it('절삭 조건은 다른 도면을 열거나 다시 들어와도 남는다', async () => {
    await openPreset(1);
    await userEvent.click(tab(/절삭 조건/));
    const speed = screen.getByLabelText('황삭 S');
    await userEvent.clear(speed);
    await userEvent.type(speed, '150{Enter}');
    await userEvent.click(tab(/도면 입력/));
    await userEvent.click(screen.getByRole('button', { name: '2번' }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(screen.getByLabelText<HTMLTextAreaElement>('2차 G코드').value).toContain('S150');
    cleanup();
    render(<App />);
    expect(screen.getByLabelText('황삭 S')).toHaveValue(150);
    await userEvent.click(tab(/절삭 조건/));
    await userEvent.click(screen.getByRole('button', { name: '기본값으로' }));
    expect(screen.getByLabelText('황삭 S')).toHaveValue(180);
  });

  it('조건이 형상과 함께 저장된 예전 작업에서 조건을 이어받는다', async () => {
    const old = normalizeProject({ s: { smax: 1500, partL: 97 }, op1: {}, op2: {} });
    localStorage.setItem('cncLathePrj', JSON.stringify(old));
    history.replaceState(null, '', `${BASE}lathe/conditions`);
    render(<App />);
    expect(screen.getByLabelText('G50 최고 회전수')).toHaveValue(1500);
    expect(screen.getByLabelText('제품 전체 길이')).toHaveValue(97);
  });

  it('조건이 다른 좌표 파일을 열면 지금 조건을 쓴다고 알린다', async () => {
    history.replaceState(null, '', `${BASE}lathe/drawing`);
    render(<App />);
    const input = document.querySelector<HTMLInputElement>('.turning input[type=file]')!;
    await userEvent.upload(input, new File([JSON.stringify({ s: { smax: 1500 }, op2: {} })], 'a.json'));
    await waitFor(() => expect(tab(/형상/)).toHaveAttribute('aria-current', 'page'));
    expect(screen.getAllByText(/지금의 ⚙ 절삭 조건으로/).some((e) => !e.closest('[hidden]'))).toBe(true);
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

  it('위험하게 고친 G코드는 G코드 화면에서 바로 알리고, 누르면 그 줄로 간다', async () => {
    await openPreset(1);
    await userEvent.click(tab(/G코드/));
    expect(screen.queryByText(/그대로 쓰면 안 됩니다/)).not.toBeInTheDocument();
    const code = screen.getByLabelText<HTMLTextAreaElement>('2차 G코드');
    fireEvent.change(code, { target: { value: code.value.replace('G00 X55. Z5. T0101', 'G00 X20. Z-30. T0101') } });
    expect(await screen.findByText(/그대로 쓰면 안 됩니다/)).toBeVisible();
    await userEvent.click(tab(/가공 시뮬레이션/));
    await userEvent.click(screen.getAllByRole('button', { name: /2차 7행: .*충돌/ })[0]);
    expect(screen.getByLabelText('가공 단계')).toHaveValue('2');
    expect(screen.getByLabelText('G코드 줄').querySelector('[aria-current] i')).toHaveTextContent('7');
  });

  it('직접 고친 G코드는 다시 들어와도 남는다', async () => {
    await openPreset(1);
    await userEvent.click(tab(/G코드/));
    await userEvent.type(screen.getByLabelText('1차 G코드'), '(메모)');
    cleanup();
    render(<App />);
    expect(screen.getByLabelText<HTMLTextAreaElement>('1차 G코드').value).toContain('(메모)');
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

// 밀링과 선반은 화면 구성이 같아야 한다. 한쪽에만 있는 것은 여기에 까닭과 함께 적는다
describe('밀링과 선반의 화면 구성', () => {
  const visible = (selector: string) =>
    [...document.querySelectorAll<HTMLElement>(selector)]
      .filter((e) => !e.closest('[hidden]'))
      .map((e) => e.textContent!.trim());
  const open = async (url: string, preset: string, tabName: RegExp) => {
    history.replaceState(null, '', url);
    const view = render(<App />);
    await userEvent.click(screen.getByRole('button', { name: preset }));
    await userEvent.click(tab(tabName));
    await waitFor(() => expect(visible('main h3, main .nchead').length).toBeGreaterThan(0), { timeout: 30_000 });
    return view;
  };
  const both = async <T,>(tabName: RegExp, look: () => T) => {
    const milling = await open(`${BASE}mill/drawing`, '29번', tabName),
      a = look();
    milling.unmount();
    localStorage.clear();
    await open(`${BASE}lathe/drawing`, '1번', tabName);
    return [a, look()] as const;
  };

  it('탭 이름과 순서가 같다. 함께 쓰는 설정만 이름이 다르다', async () => {
    const names = () => visible('nav.tabs button').map((t) => t.replace(/^\S+ /, ''));
    const [milling, turning] = await both(/G코드/, names);
    expect(milling.map((t) => (t === '엣지캠 설정' ? '절삭 조건' : t))).toEqual(turning);
  });

  it('형상과 G코드에서 다음 단계로 가는 단추가 같다', async () => {
    const next = () => visible('main button').filter((t) => t.startsWith('다음:'));
    for (const [name, expected] of [
      [/형상/, '다음: ③ G코드 →'],
      [/G코드/, '다음: ④ 가공 시뮬레이션 →'],
    ] as const) {
      expect(await both(name, next)).toEqual([[expected], [expected]]);
      cleanup();
    }
  });

  it('시뮬레이션의 카드·선택·단추·속도가 같다', async () => {
    const [milling, turning] = await both(/가공 시뮬레이션/, () => ({
      cards: visible('.simgrid h3').map((t) => t.replace(/\s*\(.*\)$/, '')),
      options: visible('.simopt label, .simopt button'),
      play: visible('.simplay button, .simplay option'),
      state: visible('.stat dt'),
      rapid: visible('.legend span').filter((t) => /급속|도면/.test(t)),
    }));
    // 소재를 돌려 물리는 것과 M00은 선반에만 있다
    const latheOnly = ['M00에서 멈춤', '2차까지 이어서'];
    expect(milling).toEqual({ ...turning, options: turning.options.filter((t) => !latheOnly.includes(t)) });
  });

  it('G코드 화면의 단추와 요약표가 같다', async () => {
    const [milling, turning] = await both(/G코드/, () => ({
      buttons: [...document.querySelector('main section:not([hidden]) .nchead')!.querySelectorAll('button')].map(
        (b) => b.textContent,
      ),
      print: visible('main button').includes('인쇄용 보기'),
      columns: visible('.toolsummary')[0] && visible('.toolsummary th').slice(0, 8),
    }));
    expect(milling).toEqual(turning);
  });
});

it('밀링 G코드를 고치면 표시하고, 다른 도면을 열기 전에 묻는다', async () => {
  history.replaceState(null, '', `${BASE}mill/drawing`);
  render(<App />);
  await userEvent.click(screen.getByRole('button', { name: '29번' }));
  await userEvent.click(tab(/G코드/));
  const code = await screen.findByLabelText<HTMLTextAreaElement>('G코드', {}, { timeout: 30_000 }),
    before = code.value;
  await userEvent.type(code, 'X');
  expect(screen.getByText('직접 수정됨')).toBeInTheDocument();
  expect(JSON.parse(localStorage.getItem('mctcam.last.v1')!).edit).toBe(code.value);
  await userEvent.click(tab(/도면 입력/));
  await userEvent.click(screen.getByRole('button', { name: '28번' }));
  await userEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: '취소' }));
  await userEvent.click(tab(/G코드/));
  expect(screen.getByText(/따라 바뀌지 않습니다/)).toBeInTheDocument();
  await userEvent.click(screen.getByRole('button', { name: '다시 생성' }));
  expect(screen.getByLabelText('G코드')).toHaveValue(before);
});
