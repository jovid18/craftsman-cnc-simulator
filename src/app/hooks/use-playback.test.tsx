import { act, renderHook } from '@testing-library/react';
import type { Simulation } from '@/app/services/simulation';
import { usePlayback } from './use-playback';

function fakeSimulation(total = 3) {
  const sim = {
    total,
    progress: 0,
    line: null,
    get finished() {
      return sim.progress >= total;
    },
    advance: vi.fn((amount: number) => {
      sim.progress += amount;
      return !sim.finished;
    }),
    reset: vi.fn(() => {
      sim.progress = 0;
    }),
    seek: vi.fn(),
    seekLine: vi.fn(),
    seekTool: vi.fn(),
    stepBack: vi.fn(),
    stepForward: vi.fn(() => false),
    end: vi.fn(),
    pause: vi.fn(),
  };
  return sim satisfies Simulation;
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['requestAnimationFrame', 'cancelAnimationFrame', 'performance'] });
});
afterEach(() => vi.useRealTimers());

const frames = (ms: number) => act(() => vi.advanceTimersByTime(ms));

it('속도에 맞춰 재생하고 끝나면 알린다', () => {
  const sim = fakeSimulation(),
    onFinish = vi.fn();
  const { result } = renderHook(() => usePlayback(sim, { active: true, speed: 10, onFinish }));
  act(() => result.current.toggle());
  expect(result.current.playing).toBe(true);
  frames(1000);
  expect(sim.finished).toBe(true);
  expect(result.current.playing).toBe(false);
  expect(onFinish).toHaveBeenCalledOnce();
});

it('끝난 뒤 다시 누르면 처음부터 재생한다', () => {
  const sim = fakeSimulation();
  sim.progress = 3;
  const { result } = renderHook(() => usePlayback(sim, { active: true, speed: 1 }));
  act(() => result.current.toggle());
  expect(sim.reset).toHaveBeenCalled();
});

it('다른 화면으로 가면 멈춘다', () => {
  const sim = fakeSimulation(1000);
  const { result, rerender } = renderHook(({ active }) => usePlayback(sim, { active, speed: 1 }), {
    initialProps: { active: true },
  });
  act(() => result.current.toggle());
  rerender({ active: false });
  expect(result.current.playing).toBe(false);
  const calls = sim.advance.mock.calls.length;
  frames(500);
  expect(sim.advance).toHaveBeenCalledTimes(calls);
});

it('위치를 옮기면 재생을 멈춘다', () => {
  const sim = fakeSimulation(1000);
  const { result } = renderHook(() => usePlayback(sim, { active: true, speed: 1 }));
  act(() => result.current.toggle());
  act(() => result.current.move(() => sim.seek(5)));
  expect(result.current.playing).toBe(false);
  expect(sim.seek).toHaveBeenCalledWith(5);
});
