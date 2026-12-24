import type { ReactNode } from 'react';
import type { Playback } from '@/app/hooks/use-playback';
import type { Simulation } from '@/app/services/simulation';

export interface SimulationTool {
  no: number;
  name: string;
  pill: string;
}

export function ToolPill({ no, pill }: { no: number; pill: string }) {
  return <span className={`pill ${pill}`}>T{String(no).padStart(2, '0')}</span>;
}

export function PlaybackBar({
  sim,
  playback,
  speeds,
  speed,
  onSpeed,
  tools,
  status,
}: {
  sim: Simulation;
  playback: Playback;
  speeds: readonly (readonly [speed: number, name: string])[];
  speed: number;
  onSpeed: (speed: number) => void;
  tools: SimulationTool[];
  status: ReactNode;
}) {
  const { playing, toggle, move, stepForward } = playback;
  return (
    <>
      <input
        type="range"
        className="seek"
        min={0}
        max={sim.total || 1}
        step="any"
        value={sim.progress}
        aria-label="가공 위치"
        onChange={(e) => move(() => sim.seek(+e.target.value))}
      />
      <div className="simbar">
        <div className="simstatus">{status}</div>
        <div className="simplay">
          <button type="button" title="처음으로 (Home)" onClick={() => move(() => sim.reset())}>
            ⏮ 처음
          </button>
          <button
            type="button"
            title="G코드 한 줄 뒤로 (←)"
            disabled={sim.line == null}
            onClick={() => move(() => sim.stepBack())}
          >
            ◀ 한 줄
          </button>
          <button type="button" className="primary play" title="재생 · 정지 (스페이스)" onClick={toggle}>
            {playing ? '⏸ 정지' : '▶ 재생'}
          </button>
          <button type="button" title="G코드 한 줄 앞으로 (→)" disabled={sim.finished} onClick={stepForward}>
            한 줄 ▶
          </button>
          <button type="button" title="끝까지 (End)" onClick={() => move(() => sim.end())}>
            끝 ⏭
          </button>
          <label>
            속도{' '}
            <select value={speed} onChange={(e) => onSpeed(+e.target.value)}>
              {speeds.map(([v, name]) => (
                <option key={v} value={v}>
                  {name}
                </option>
              ))}
            </select>
          </label>
        </div>
        <div className="simtools">
          <span className="muted">공구별로 보기</span>
          {tools.map((t) => (
            <button
              key={t.no}
              type="button"
              className="small"
              title={`${t.name} 시작 위치로`}
              onClick={() => move(() => sim.seekTool(t.no))}
            >
              <ToolPill {...t} /> {t.name}
            </button>
          ))}
        </div>
      </div>
    </>
  );
}
