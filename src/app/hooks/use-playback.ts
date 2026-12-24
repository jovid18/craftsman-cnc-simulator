import { useEffect, useReducer, useRef, useState } from 'react';
import type { Simulation } from '@/app/services/simulation';

const MAX_FRAME_SECONDS = 0.1;

export interface Playback {
  playing: boolean;
  toggle: () => void;
  /** 재생을 멈추고 시뮬레이션의 위치를 바꾼다 */
  move: (action: () => void) => void;
  stepForward: () => void;
}

// 시뮬레이션을 화면 주기에 맞춰 재생한다. 시뮬레이션이 바뀌면 autoPlay일 때만 이어서 재생한다
export function usePlayback(
  sim: Simulation | null,
  {
    active,
    speed,
    autoPlay = false,
    onFinish,
  }: { active: boolean; speed: number; autoPlay?: boolean; onFinish?: () => void },
): Playback {
  const [playing, setPlaying] = useState(false);
  const [, redraw] = useReducer((n: number) => n + 1, 0);
  const latest = useRef({ speed, autoPlay, onFinish });
  latest.current = { speed, autoPlay, onFinish };

  useEffect(() => setPlaying(latest.current.autoPlay && sim != null), [sim]);

  useEffect(() => {
    if (!active) setPlaying(false);
  }, [active]);

  useEffect(() => {
    if (!playing || !sim) return;
    let last = performance.now(),
      id = 0;
    const frame = (now: number) => {
      const dt = Math.min(MAX_FRAME_SECONDS, Math.max(0, (now - last) / 1000));
      last = now;
      const more = sim.advance(dt * latest.current.speed);
      redraw();
      if (more) {
        id = requestAnimationFrame(frame);
        return;
      }
      setPlaying(false);
      if (sim.finished) latest.current.onFinish?.();
    };
    id = requestAnimationFrame(frame);
    return () => cancelAnimationFrame(id);
  }, [playing, sim]);

  const move = (action: () => void) => {
    setPlaying(false);
    action();
    redraw();
  };
  const toggle = () => {
    if (!sim) return;
    sim.pause();
    if (!playing && sim.finished) sim.reset();
    setPlaying(!playing);
    redraw();
  };
  const stepForward = () => {
    if (!sim) return;
    const keepPlaying = sim.stepForward();
    setPlaying(keepPlaying);
    redraw();
  };
  return { playing, toggle, move, stepForward };
}
