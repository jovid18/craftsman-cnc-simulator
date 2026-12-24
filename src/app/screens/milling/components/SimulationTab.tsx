import { useMemo, useRef, useState } from 'react';
import { SimulationPanel, ToolPill } from '@/app/components/SimulationPanel';
import { useCanvas } from '@/app/hooks/use-canvas';
import { type MillingProgram, toolOf } from '@/app/services/milling/build';
import { num } from '@/app/services/milling/gcode';
import { COLORS, GLView } from '@/app/services/milling/gl-view';
import { explainLines } from '@/app/services/milling/nc-notes';
import { posAt } from '@/app/services/milling/nc-parser';
import { view2d } from '@/app/services/milling/plan-view';
import { MillingSimulation } from '@/app/services/milling/simulation';
import { CheckResult } from './CheckResult';

const SPEEDS = [
  [10, '느리게'],
  [40, '보통'],
  [150, '빠르게'],
  [600, '매우 빠르게'],
] as const;
const TOOL_CHANGE = /M06/;
const ARC_STEP = 0.5;

export function SimulationTab({ program, active }: { program: MillingProgram; active: boolean }) {
  const { settings, blocks, lines } = program;
  const sim = useMemo(() => new MillingSimulation(program), [program]);
  const notes = useMemo(() => explainLines(program), [program]);
  const [showPath, setShowPath] = useState(true);
  const [flat, setFlat] = useState(false);
  return (
    <SimulationPanel
      sim={sim}
      active={active}
      hint="(드래그: 회전, 휠: 확대)"
      options={
        <>
          <label className="muted">
            <input type="checkbox" checked={showPath} onChange={(e) => setShowPath(e.target.checked)} /> 공구경로
          </label>
          <select aria-label="보기" value={flat ? '2d' : '3d'} onChange={(e) => setFlat(e.target.value === '2d')}>
            <option value="3d">3D</option>
            <option value="2d">평면 공구경로</option>
          </select>
        </>
      }
      view={() => (flat ? <FlatView sim={sim} showPath={showPath} /> : <SolidView sim={sim} showPath={showPath} />)}
      status={() => <Status sim={sim} />}
      side={() => <CheckResult program={program} />}
      lines={lines}
      notes={notes}
      isToolChange={TOOL_CHANGE}
      tools={blocks.map((b) => ({ no: b.tool, name: b.name, pill: toolOf(settings, b.tool).pill }))}
      speeds={SPEEDS}
      defaultSpeed={40}
    />
  );
}

function Status({ sim }: { sim: MillingSimulation }) {
  const { tool, pos, finished, program } = sim;
  if (!tool) return <span className="muted">재생을 누르면 가공을 시작합니다.</span>;
  const { name, pill } = toolOf(program.settings, tool.no);
  return (
    <>
      <ToolPill no={tool.no} pill={pill} /> {name} Ø{tool.d}{' '}
      <b>
        X{num(pos.x)} Y{num(pos.y)} Z{num(pos.z)}
      </b>
      {finished && ' 가공 완료'}
    </>
  );
}

function FlatView({ sim, showPath }: { sim: MillingSimulation; showPath: boolean }) {
  const { project, settings, parsed } = sim.program;
  const canvas = useCanvas((cv) => {
    view2d(cv, project, {
      ext: [-20, -20, project.stock.w + 20, project.stock.h + 15],
      mot: showPath ? parsed.mot : undefined,
      pos: sim.tool && sim.pos,
      posD: sim.tool?.d,
      colKey: (no) => toolOf(settings, no).col,
    });
  });
  return <canvas className="v2d simcanvas" ref={canvas} />;
}

// 공구경로를 3D 선으로 바꾼다 (점마다 위치 3개 + 색 3개)
function pathLines({ parsed, settings }: MillingProgram): number[] {
  const out: number[] = [];
  for (const m of parsed.mot) {
    const c = m.type === 'rapid' ? [0.55, 0.58, 0.63] : (COLORS[toolOf(settings, m.tool).col] ?? COLORS[5]);
    const n = m.type === 'arc' ? Math.max(2, Math.ceil(m.len / ARC_STEP)) : 1;
    let a = posAt(m, 0);
    for (let i = 1; i <= n; i++) {
      const b = posAt(m, i / n);
      out.push(a.x, a.y, a.z + 0.02, ...c, b.x, b.y, b.z + 0.02, ...c);
      a = b;
    }
  }
  return out;
}

function SolidView({ sim, showPath }: { sim: MillingSimulation; showPath: boolean }) {
  const gl = useRef<GLView | null>(null);
  const shown = useRef<MillingProgram | null>(null);
  const [supported, setSupported] = useState(true);
  const canvas = useCanvas((cv) => {
    const { settings } = sim.program;
    gl.current ??= new GLView(cv);
    const view = gl.current;
    if (!view.ok) {
      setSupported(false);
      return;
    }
    if (shown.current !== sim.program) {
      view.setLines(pathLines(sim.program));
      shown.current = sim.program;
    }
    const { stock, tool } = sim;
    if (view.stock !== stock)
      view.setStock(stock, (k) => (stock.tid[k] ? COLORS[toolOf(settings, stock.tid[k]).col] : COLORS[0]));
    if (view.toolDef !== tool) view.setTool(tool, tool ? toolOf(settings, tool.no).col : undefined);
    view.showLines = showPath;
    view.toolPos = tool && sim.pos;
    view.update();
    view.draw();
  });
  // 3D를 쓸 수 없는 컴퓨터에서는 평면으로 보여 준다
  return supported ? <canvas className="view simcanvas" ref={canvas} /> : <FlatView sim={sim} showPath={showPath} />;
}
