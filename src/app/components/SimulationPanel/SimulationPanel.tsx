import { type ReactNode, useEffect, useRef, useState } from 'react';
import { usePlayback } from '@/app/hooks/use-playback';
import type { Check, CheckPlace, MachineStatus, Simulation } from '@/app/services/simulation';
import { CheckResult } from './CheckResult';
import { GcodeList } from './GcodeList';
import { MachineState } from './MachineState';
import { PlaybackBar, type SimulationTool } from './PlaybackBar';

export interface ShowOptions {
  path: boolean;
  design: boolean;
}
const DEFAULT_SPEED = 20;

// 밀링과 선반이 함께 쓰는 가공 시뮬레이션 화면. 그림과 기계에만 있는 선택만 다르다
export function SimulationPanel({
  sim,
  active,
  hint,
  options,
  picker,
  onFit,
  view,
  status,
  machine,
  checks,
  onStage,
  legend,
  lines,
  notes,
  isToolChange,
  tools,
  autoPlay,
  onFinish,
}: {
  sim: Simulation;
  active: boolean;
  hint: string;
  /** 그 기계에만 있는 선택 */
  options?: ReactNode;
  picker: ReactNode;
  /** 확대·이동을 처음 상태로. 움직일 수 없는 그림이면 없다 */
  onFit?: () => void;
  /** 재생할 때마다 다시 그리는 그림 */
  view: (show: ShowOptions) => ReactNode;
  status: () => ReactNode;
  machine: () => MachineStatus;
  checks: Check[];
  /** 다른 단계의 줄이면 그 단계로 바꾸고 true를 돌려준다 */
  onStage?: (at: CheckPlace) => boolean;
  legend: (readonly [color: string, name: string])[];
  lines: string[];
  /** 줄마다의 설명 */
  notes: string[];
  isToolChange: RegExp;
  tools: SimulationTool[];
  autoPlay?: boolean;
  onFinish?: () => void;
}) {
  const [speed, setSpeed] = useState(DEFAULT_SPEED);
  const [show, setShow] = useState<ShowOptions>({ path: true, design: true });
  const playback = usePlayback(sim, { active, speed, autoPlay, onFinish });
  useSimulationKeys(active, sim, playback);

  const toggle = (key: keyof ShowOptions, name: string) => (
    <label className="muted">
      <input type="checkbox" checked={show[key]} onChange={(e) => setShow({ ...show, [key]: e.target.checked })} />{' '}
      {name}
    </label>
  );
  return (
    <div className="simgrid">
      <div className="card">
        <div className="row spread simopt">
          <h3>
            가공 시뮬레이션 <span className="muted">{hint}</span>
          </h3>
          <div className="row">
            {toggle('path', '공구경로')}
            {toggle('design', '도면 형상')}
            {options}
            <button
              type="button"
              className="small"
              title="확대·이동을 처음 상태로"
              disabled={!onFit}
              onClick={() => onFit?.()}
            >
              화면 맞춤
            </button>
            {picker}
          </div>
        </div>
        {view(show)}
        <PlaybackBar sim={sim} playback={playback} speed={speed} onSpeed={setSpeed} tools={tools} status={status()} />
        <div className="legend">
          {legend.map(([background, name]) => (
            <span key={name}>
              <i className="stroke" style={{ background }} />
              {name}
            </span>
          ))}
        </div>
      </div>
      <div className="simside">
        <MachineState sim={sim} status={machine()} />
        <CheckResult
          checks={checks}
          onGo={(at) => {
            if (!onStage?.(at)) playback.move(() => sim.seekLine(at.line));
          }}
        />
        <div className="card nccard">
          <h3>
            G코드 <span className="muted">줄을 누르면 그 위치로 갑니다</span>
          </h3>
          <p className="linenote" aria-live="off">
            {(sim.line != null && notes[sim.line]) || ' '}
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
