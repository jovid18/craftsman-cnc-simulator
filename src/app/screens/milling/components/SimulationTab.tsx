import { type RefObject, useMemo, useRef, useState } from 'react';
import { type ShowOptions, SimulationPanel, ToolPill } from '@/app/components/SimulationPanel';
import { useCanvas } from '@/app/hooks/use-canvas';
import type { Point } from '@/app/models/milling-project';
import { type MillingProgram, toolOf } from '@/app/services/milling/build';
import { checkResults } from '@/app/services/milling/check';
import { outerLoops, samplePrims } from '@/app/services/milling/geometry';
import { colHex, COLORS, GLView, type Vec3 } from '@/app/services/milling/gl-view';
import { posAt } from '@/app/services/milling/nc-parser';
import { view2d } from '@/app/services/milling/plan-view';
import { MillingSimulation } from '@/app/services/milling/simulation';
import type { MachineStatus } from '@/app/services/simulation';

const TOOL_CHANGE = /M06/;
const ARC_STEP = 0.5;
const RAPID: Vec3 = [0.55, 0.58, 0.63];
const RAPID_COLOR = '#8c94a1';
const DESIGN: Vec3 = [1, 0.42, 0.42];

export function SimulationTab({
  program,
  notes,
  active,
}: {
  program: MillingProgram;
  notes: string[];
  active: boolean;
}) {
  const { settings, blocks, lines } = program;
  const sim = useMemo(() => new MillingSimulation(program), [program]);
  const checks = useMemo(() => checkResults(program), [program]);
  const [flat, setFlat] = useState(false);
  const solid = useRef<GLView | null>(null);
  const tools = blocks
    .filter((b, i) => blocks.findIndex((o) => o.tool === b.tool) === i)
    .map((b) => ({ ...toolOf(settings, b.tool), no: b.tool, name: b.name }));
  return (
    <SimulationPanel
      sim={sim}
      active={active}
      hint={flat ? '' : '(드래그: 회전, 휠: 확대)'}
      picker={
        <select aria-label="보기" value={flat ? '2d' : '3d'} onChange={(e) => setFlat(e.target.value === '2d')}>
          <option value="3d">3D</option>
          <option value="2d">평면 공구경로</option>
        </select>
      }
      onFit={
        flat
          ? undefined
          : () => {
              solid.current?.resetView();
              solid.current?.draw();
            }
      }
      view={(show) => (flat ? <FlatView sim={sim} show={show} /> : <SolidView sim={sim} show={show} gl={solid} />)}
      status={() => <Status sim={sim} />}
      machine={() => machineStatus(sim)}
      checks={checks}
      legend={[
        [RAPID_COLOR, '급속 G00'],
        ...tools.map((t): [string, string] => [colHex(t.col), `T${String(t.no).padStart(2, '0')} 절삭`]),
        ['#ff6b6b', '도면 형상'],
      ]}
      lines={lines}
      notes={notes}
      isToolChange={TOOL_CHANGE}
      tools={tools}
    />
  );
}

function machineStatus({ motion: m, finished }: MillingSimulation): MachineStatus {
  if (!m || finished) return { motion: m ? '가공 완료' : '대기', spindle: '-', coolant: false };
  return {
    motion: m.type === 'rapid' ? '급속 G00' : `${m.type === 'arc' ? '원호 절삭' : '절삭 이송'} F${m.feed}`,
    spindle: m.rpm ? `${m.rpm} rpm` : '정지',
    coolant: m.coolant,
  };
}

function Status({ sim }: { sim: MillingSimulation }) {
  const { tool, pos, finished, program } = sim;
  if (!tool) return <span className="muted">재생을 누르면 가공을 시작합니다.</span>;
  const { name, pill } = toolOf(program.settings, tool.no);
  return (
    <>
      <ToolPill no={tool.no} pill={pill} /> {name} Ø{tool.d}{' '}
      <b>
        X{pos.x.toFixed(3)} Y{pos.y.toFixed(3)} Z{pos.z.toFixed(3)}
      </b>
      {finished && ' 가공 완료'}
    </>
  );
}

function FlatView({ sim, show }: { sim: MillingSimulation; show: ShowOptions }) {
  const { project, settings, parsed } = sim.program;
  const canvas = useCanvas((cv) => {
    view2d(cv, project, {
      ext: [-20, -20, project.stock.w + 20, project.stock.h + 15],
      mot: show.path ? parsed.mot : undefined,
      hideShape: !show.design,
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
    const c = m.type === 'rapid' ? RAPID : (COLORS[toolOf(settings, m.tool).col] ?? COLORS[5]);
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

// 완성 형상의 테두리. 윗면과 바닥에 그린다
function designLines({ project }: MillingProgram): number[] {
  const out: number[] = [];
  const loop = (pts: Point[], z: number) =>
    pts.forEach((a, i) => {
      const b = pts[(i + 1) % pts.length];
      out.push(a[0], a[1], z + 0.05, ...DESIGN, b[0], b[1], z + 0.05, ...DESIGN);
    });
  const { outer, pockets = [] } = project;
  if (outer) for (const prims of outerLoops(outer)) for (const z of [0, -outer.depth]) loop(samplePrims(prims, 1), z);
  for (const p of pockets) for (const z of [0, -p.depth]) loop(samplePrims(p.prims, 1), z);
  return out;
}

function SolidView({ sim, show, gl }: { sim: MillingSimulation; show: ShowOptions; gl: RefObject<GLView | null> }) {
  const shown = useRef<{ program: MillingProgram; show: ShowOptions } | null>(null);
  const [supported, setSupported] = useState(true);
  const canvas = useCanvas((cv) => {
    const { settings } = sim.program;
    if (gl.current?.canvas !== cv) {
      gl.current = new GLView(cv);
      shown.current = null;
    }
    const view = gl.current;
    if (!view.ok) {
      setSupported(false);
      return;
    }
    if (shown.current?.program !== sim.program || shown.current.show !== show) {
      view.setLines([...(show.path ? pathLines(sim.program) : []), ...(show.design ? designLines(sim.program) : [])]);
      shown.current = { program: sim.program, show };
    }
    const { stock, tool } = sim;
    if (view.stock !== stock)
      view.setStock(stock, (k) => (stock.tid[k] ? COLORS[toolOf(settings, stock.tid[k]).col] : COLORS[0]));
    if (view.toolDef !== tool) view.setTool(tool, tool ? toolOf(settings, tool.no).col : undefined);
    view.toolPos = tool && sim.pos;
    view.update();
    view.draw();
  });
  // 3D를 쓸 수 없는 컴퓨터에서는 평면으로 보여 준다
  return supported ? <canvas className="view simcanvas" ref={canvas} /> : <FlatView sim={sim} show={show} />;
}
