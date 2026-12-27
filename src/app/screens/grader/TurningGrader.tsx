import { useMemo, useState } from 'react';
import { NumberField } from '@/app/components/NumberField';
import { useCanvas } from '@/app/hooks/use-canvas';
import { fitCanvas } from '@/app/libs/canvas';
import { runTask } from '@/app/libs/worker';
import type { TurningProject, TurningToolKey } from '@/app/models/turning-project';
import {
  compareTurning,
  defaultTurningJob,
  lastOp,
  runTurning,
  type TurningGap,
  type TurningJob,
  type TurningRun,
} from '@/app/services/turning/grade';
import { drawSimulation, fitView } from '@/app/services/turning/simulation-view';
import { TOOL_NAMES } from '@/app/services/turning/tool-names';
import { makeTurningAnswer } from '@/app/services/turning/make-answer';
import { wrongTurningDrawing } from '@/app/services/turning/read-drawing';
import { suggestTurning } from '@/app/services/turning/suggest';
import { generate } from '@/app/services/turning/gcode';
import { revolve } from '@/app/services/turning/solid';
import { DrawingSheet } from '../turning/components/DrawingSheet';
import { PresetThumbnail } from '../turning/components/PresetThumbnail';
import { TURNING_PRESETS } from '../turning/use-turning';
import { Grader, type Grading } from './Grader';
import { Solid } from './Solid';

const SIZES = [
  ['stockD', '소재 지름 ∅'],
  ['stockL', '소재 길이'],
  ['partL', '완성 길이'],
  ['chuckL', '1차에서 깎는 길이'],
] as const;

const GRADING: Grading<TurningJob, TurningRun, TurningGap, TurningProject> = {
  ops: [1, 2],
  run: (job, texts) => runTurning(job, texts),
  compare: compareTurning,
  suggest: (job, texts, run, answer) => suggestTurning(job, texts, run, answer?.timing),
  views: (run, gaps) => [
    [
      '3D 모형',
      <Solid
        key="3d"
        of={run.shape}
        paint={(view) => {
          const stock = run.sims[lastOp(run)]?.stock;
          if (stock) view.setMesh(revolve(stock, gaps));
        }}
      />,
    ],
    ['옆에서 본 모양', <SideView key="side" run={run} gaps={gaps} />],
  ],
  drawing: {
    readDrawing: (request) => runTask('readTurning', request),
    wrongDrawing: wrongTurningDrawing,
    make: async (project, job) => makeTurningAnswer(project, job),
    presets: TURNING_PRESETS.map((project) => ({ project, thumbnail: <PresetThumbnail project={project} /> })),
    sheet: (project) => <Sheet project={project} />,
  },
};

export function TurningGrader() {
  const [job, setJob] = useState<TurningJob>(defaultTurningJob);
  return (
    <Grader
      job={job}
      onJob={setJob}
      grading={GRADING}
      conditions={
        <div className="conditions">
          <div className="row">
            {SIZES.map(([key, name]) => (
              <label key={key}>
                {name}
                <NumberField value={job[key]} min={0} onCommit={(v) => v > 0 && setJob({ ...job, [key]: v })} />
                mm
              </label>
            ))}
          </div>
          <div className="row">
            {(Object.keys(job.tools) as TurningToolKey[]).map((key) => (
              <label key={key}>
                {TOOL_NAMES[key]} T
                <NumberField
                  value={job.tools[key]}
                  onCommit={(no) =>
                    Number.isInteger(no) && no > 0 && setJob({ ...job, tools: { ...job.tools, [key]: no } })
                  }
                />
              </label>
            ))}
          </div>
        </div>
      }
    />
  );
}

function Sheet({ project }: { project: TurningProject }) {
  const geometry = useMemo(() => generate(project).geo, [project]);
  return <DrawingSheet project={project} geometry={geometry} />;
}

// 옆에서 본 모양. 정답과 다른 곳은 빨갛다
function SideView({ run, gaps }: { run: TurningRun; gaps: TurningGap[] }) {
  const sim = run.sims[lastOp(run)];
  const canvas = useCanvas((cv) => {
    const fit = fitCanvas(cv);
    if (!fit || !sim) return;
    const { ctx, w, h } = fit,
      view = fitView(w, h, sim.project),
      { sc, ox, oy } = view,
      { shape } = run;
    drawSimulation(fit, sim, view, { path: false, design: null });
    ctx.strokeStyle = '#ff3b3b';
    ctx.lineWidth = 4;
    ctx.lineCap = 'round';
    for (const { from, to } of gaps)
      for (const side of [1, -1]) {
        ctx.beginPath();
        for (let z = from; z <= to + shape.dz / 2; z += shape.dz)
          ctx.lineTo(ox + z * sc, oy - side * shape.r[Math.round((z - shape.zmin) / shape.dz)] * sc);
        ctx.lineTo(ox + to * sc + 0.1, oy - side * shape.r[Math.round((to - shape.zmin) / shape.dz)] * sc);
        ctx.stroke();
      }
  });
  return (
    <figure className="result">
      <canvas ref={canvas} role="img" aria-label="다 깎은 모양" />
      <figcaption className="muted">옆에서 본 모양{gaps.length > 0 && ' · 빨간 곳이 정답과 다릅니다'}</figcaption>
    </figure>
  );
}
