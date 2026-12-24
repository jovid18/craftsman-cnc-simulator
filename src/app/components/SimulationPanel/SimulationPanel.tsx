import { type ReactNode, useEffect, useRef, useState } from 'react';
import { usePlayback } from '@/app/hooks/use-playback';
import type { Simulation } from '@/app/services/simulation';
import { GcodeList } from './GcodeList';
import { PlaybackBar, type SimulationTool } from './PlaybackBar';

// 밀링과 선반이 함께 쓰는 가공 시뮬레이션 화면. 그림과 오른쪽 위 카드만 기계마다 다르다
export function SimulationPanel({
  sim,
  active,
  hint,
  options,
  view,
  status,
  side,
  below,
  lines,
  notes,
  isToolChange,
  tools,
  speeds,
  defaultSpeed,
  autoPlay,
  onFinish,
}: {
  sim: Simulation;
  active: boolean;
  hint: string;
  options: ReactNode;
  /** 재생할 때마다 다시 그리는 그림 */
  view: () => ReactNode;
  status: () => ReactNode;
  side: () => ReactNode;
  below?: ReactNode;
  lines: string[];
  /** 줄마다의 설명. 없으면 보여 주지 않는다 */
  notes: string[] | null;
  isToolChange: RegExp;
  tools: SimulationTool[];
  speeds: readonly (readonly [speed: number, name: string])[];
  defaultSpeed: number;
  autoPlay?: boolean;
  onFinish?: () => void;
}) {
  const [speed, setSpeed] = useState(defaultSpeed);
  const playback = usePlayback(sim, { active, speed, autoPlay, onFinish });
  useSimulationKeys(active, sim, playback);

  return (
    <div className="simgrid">
      <div className="card">
        <div className="row spread simopt">
          <h3>
            가공 시뮬레이션 <span className="muted">{hint}</span>
          </h3>
          <div className="row">{options}</div>
        </div>
        {view()}
        <PlaybackBar
          sim={sim}
          playback={playback}
          speeds={speeds}
          speed={speed}
          onSpeed={setSpeed}
          tools={tools}
          status={status()}
        />
        {below}
      </div>
      <div className="simside">
        {side()}
        <div className="card nccard">
          <h3>
            G코드 <span className="muted">줄을 누르면 그 위치로 갑니다</span>
          </h3>
          <p className="linenote" aria-live="off">
            {(sim.line != null && notes?.[sim.line]) || ' '}
          </p>
          <GcodeList
            lines={lines}
            current={sim.line}
            isToolChange={isToolChange}
            onSelect={(line) => playback.move(() => sim.seekLine(line))}
          />
        </div>
      </div>
    </div>
  );
}

// 스페이스: 재생·정지, ←→: 한 줄, Home·End: 처음·끝. 입력 칸이나 버튼에 있을 때는 그쪽이 먼저다
function useSimulationKeys(
  active: boolean,
  sim: Simulation,
  { toggle, move, stepForward }: ReturnType<typeof usePlayback>,
) {
  const actions = useRef<Record<string, () => void>>({});
  actions.current = {
    ' ': toggle,
    ArrowRight: stepForward,
    ArrowLeft: () => move(() => sim.stepBack()),
    Home: () => move(() => sim.reset()),
    End: () => move(() => sim.end()),
  };

  useEffect(() => {
    if (!active) return;
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement;
      if (e.ctrlKey || e.metaKey || e.altKey || target.closest('input:not([type=checkbox]),select,textarea,dialog'))
        return;
      if (e.key === ' ' && target.closest('button,input,a,label')) return;
      const action = actions.current[e.key];
      if (!action) return;
      e.preventDefault();
      action();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [active]);
}
