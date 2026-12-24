import { useEffect, useMemo, useState } from 'react';
import { SimulationPanel, ToolPill } from '@/app/components/SimulationPanel';
import type { Operation, TurningProject } from '@/app/models/turning-project';
import type { GeneratedPrograms, NcLine } from '@/app/services/turning/gcode';
import { type ProgramTexts, TurningSimulation } from '@/app/services/turning/simulation';
import type { SimulationView as View } from '@/app/services/turning/simulation-view';
import { TOOL_NAMES } from '@/app/services/turning/tool-names';
import { MachineState } from './MachineState';
import { SimulationView } from './SimulationView';

const SPEEDS = [1, 5, 10, 20, 50, 100, 300].map((v) => [v, `${v}배`] as const);
const TOOL_CHANGE = /T\d{4}/;
const FLIP_MS = 1500;

export interface SimulationInput {
  project: TurningProject;
  texts: ProgramTexts;
  lines: Record<Operation, NcLine[] | null>;
  geometry: GeneratedPrograms['geo'];
}

export function SimulationTab({ input, active }: { input: SimulationInput; active: boolean }) {
  const { project, texts, lines, geometry } = input;
  // playFor: 1차에서 이어질 때만 2차를 바로 재생한다. 프로그램이 바뀌면 다시 누를 때까지 기다린다
  const [stage, setStage] = useState<{ op: Operation; playFor: ProgramTexts | null }>({ op: 1, playFor: null });
  const [options, setOptions] = useState({ path: true, design: true, stopAtM00: true, chain: true });
  const [view, setView] = useState<View | null>(null);
  const [flipping, setFlipping] = useState(false);
  const { op } = stage;
  const sim = useMemo(() => new TurningSimulation(project, op, texts), [project, op, texts]);
  const tools = useMemo(
    () =>
      [...new Set(sim.motions.map((m) => m.tool))].flatMap((no) => {
        const type = sim.env.tools[no];
        return type ? [{ no, name: TOOL_NAMES[type], pill: `k-${type}` }] : [];
      }),
    [sim],
  );
  const notes = useMemo(() => lines[op]?.map(([, note]) => note) ?? null, [lines, op]);

  useEffect(() => {
    sim.stopAtM00 = options.stopAtM00;
  }, [sim, options.stopAtM00]);

  // 1차 가공 끝(M00) → 소재를 돌려 물리고 2차로 이어 간다. 그 사이에 되돌리면 그만둔다
  useEffect(() => {
    if (!flipping) return;
    const id = setTimeout(() => {
      setFlipping(false);
      if (active && sim.finished) changeStage(2, texts);
    }, FLIP_MS);
    return () => clearTimeout(id);
  }, [flipping, active, sim, texts]);

  const changeStage = (next: Operation, playFor: ProgramTexts | null = null) => {
    setView(null);
    setFlipping(false);
    setStage({ op: next, playFor });
  };
  const option = (key: keyof typeof options, name: string, tip?: string) => (
    <label className="muted" title={tip}>
      <input
        type="checkbox"
        checked={options[key]}
        onChange={(e) => setOptions({ ...options, [key]: e.target.checked })}
      />{' '}
      {name}
    </label>
  );
  return (
    <SimulationPanel
      sim={sim}
      active={active}
      hint="(드래그: 이동, 휠: 확대)"
      options={
        <>
          {option('path', '공구경로')}
          {option('design', '도면 형상')}
          {option('stopAtM00', 'M00에서 멈춤', 'G코드의 M00(프로그램 정지)에서 재생을 멈춥니다')}
          {option('chain', '2차까지 이어서', '1차 가공이 끝나면 소재를 돌려 물려 2차 가공을 이어서 재생합니다')}
          <button type="button" className="small" title="확대·이동을 처음 상태로" onClick={() => setView(null)}>
            화면 맞춤
          </button>
          <select aria-label="가공 단계" value={op} onChange={(e) => changeStage(e.target.value === '1' ? 1 : 2)}>
            <option value={1}>1차 가공 (척킹부)</option>
            <option value={2}>2차 가공</option>
          </select>
        </>
      }
      view={() => (
        <div className="simview">
          <SimulationView
            sim={sim}
            view={view}
            onView={setView}
            path={options.path}
            design={options.design ? geometry[`g${op}`].prims : null}
          />
          {flipping && sim.finished && (
            <div className="simbanner" role="status">
              <b>M00 – 1차 가공 끝</b>
              소재를 돌려 물리고 2차 가공을 이어서 시작합니다…
            </div>
          )}
        </div>
      )}
      status={() => <Status sim={sim} />}
      side={() => <MachineState sim={sim} />}
      below={
        <div className="legend">
          {[
            ['#f59f00', '급속 G00'],
            ['#4dabf7', '절삭 이송'],
            ['#da77f2', '나사 절삭'],
            ['#ff6b6b', '도면 형상'],
          ].map(([background, name]) => (
            <span key={name}>
              <i className="stroke" style={{ background }} />
              {name}
            </span>
          ))}
        </div>
      }
      lines={sim.lines}
      notes={notes}
      isToolChange={TOOL_CHANGE}
      tools={tools}
      speeds={SPEEDS}
      defaultSpeed={20}
      autoPlay={stage.playFor === texts}
      onFinish={() => setFlipping(op === 1 && options.chain)}
    />
  );
}

function Status({ sim: { current, finished, pos, env } }: { sim: TurningSimulation }) {
  if (!current) return <span className="muted">재생을 누르면 가공을 시작합니다.</span>;
  const type = env.tools[current.tool];
  return (
    <>
      {type && !finished && (
        <>
          <ToolPill no={current.tool} pill={`k-${type}`} /> {TOOL_NAMES[type]}{' '}
        </>
      )}
      <b>
        X{(pos.r * 2).toFixed(3)} Z{pos.z.toFixed(3)}
      </b>
      {finished && ' 가공 완료'}
    </>
  );
}
