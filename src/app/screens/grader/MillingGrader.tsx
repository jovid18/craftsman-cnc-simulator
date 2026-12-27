import { useState } from 'react';
import { NumberField } from '@/app/components/NumberField';
import { useCanvas } from '@/app/hooks/use-canvas';
import { fitCanvas } from '@/app/libs/canvas';
import { runTask } from '@/app/libs/worker';
import type { MillingProject } from '@/app/models/milling-project';
import {
  compareMilling,
  defaultMillingJob,
  GRADE_TOOLS,
  type GradeTool,
  type GradeToolKind,
  type MillingGap,
  type MillingJob,
  type MillingRun,
  runMilling,
} from '@/app/services/milling/grade';
import { type HeightMap, RES_MM } from '@/app/services/milling/stock';
import { wrongMillingDrawing } from '@/app/services/milling/read-drawing';
import { suggestMilling } from '@/app/services/milling/suggest';
import { COLORS, type GLView, RED } from '@/app/services/milling/gl-view';
import { DrawingSheet } from '../milling/components/DrawingSheet';
import { PresetThumbnail } from '../milling/components/PresetThumbnail';
import { MILLING_PRESETS } from '../milling/use-milling';
import { Grader, type Grading } from './Grader';
import { Solid } from './Solid';

const SIZES = [
  ['w', '가로 X'],
  ['h', '세로 Y'],
  ['t', '두께'],
  ['top', 'Z0 위로 남은 높이'],
] as const;

const GRADING: Grading<MillingJob, MillingRun, MillingGap, MillingProject> = {
  ops: [1],
  run: (job, texts) => runMilling(job, texts[1]),
  compare: compareMilling,
  suggest: (job, texts, run, answer) => suggestMilling(job, texts[1], run, answer?.timing),
  views: (run, gaps) => [
    ['3D 모형', <Solid key="3d" of={run.surface} paint={(view) => paintStock(view, run.stock, gaps)} />],
    ['위에서 본 모양', <TopView key="top" stock={run.stock} gaps={gaps} />],
  ],
  drawing: {
    readDrawing: (request) => runTask('readMilling', request),
    wrongDrawing: wrongMillingDrawing,
    make: (project, job) => runTask('makeMillingAnswer', project, job),
    presets: MILLING_PRESETS.map((project) => ({ project, thumbnail: <PresetThumbnail project={project} /> })),
    sheet: (project) => <DrawingSheet project={project} />,
  },
};

export function MillingGrader() {
  const [job, setJob] = useState<MillingJob>(defaultMillingJob);
  const setTool = (i: number, change: Partial<GradeTool>) =>
    setJob({ ...job, tools: job.tools.map((t, k) => (k === i ? { ...t, ...change } : t)) });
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
                <NumberField
                  value={job.stock[key]}
                  min={0}
                  onCommit={(v) =>
                    (key === 'top' ? v >= 0 : v > 0) && setJob({ ...job, stock: { ...job.stock, [key]: v } })
                  }
                />
                mm
              </label>
            ))}
          </div>
          <div className="row">
            {job.tools.map((tool, i) => (
              <span key={i} className="toolcell">
                <label>
                  T
                  <NumberField
                    aria-label={`공구 ${i + 1} 번호`}
                    value={tool.no}
                    onCommit={(no) => Number.isInteger(no) && no > 0 && setTool(i, { no })}
                  />
                </label>
                <select
                  aria-label={`공구 ${i + 1} 종류`}
                  value={tool.kind}
                  onChange={(e) => setTool(i, { kind: e.target.value as GradeToolKind })}
                >
                  {Object.entries(GRADE_TOOLS).map(([kind, name]) => (
                    <option key={kind} value={kind}>
                      {name}
                    </option>
                  ))}
                </select>
                <label>
                  Ø
                  <NumberField
                    aria-label={`공구 ${i + 1} 지름`}
                    value={tool.d}
                    onCommit={(d) => d > 0 && setTool(i, { d })}
                  />
                </label>
                <button
                  type="button"
                  className="small"
                  aria-label={`공구 ${i + 1} 빼기`}
                  onClick={() => setJob({ ...job, tools: job.tools.filter((_, k) => k !== i) })}
                >
                  ✕
                </button>
              </span>
            ))}
            <button
              type="button"
              className="small"
              onClick={() =>
                setJob({
                  ...job,
                  tools: [...job.tools, { no: Math.max(0, ...job.tools.map((t) => t.no)) + 1, kind: 'fin', d: 10 }],
                })
              }
            >
              + 공구
            </button>
          </div>
        </div>
      }
    />
  );
}

// 정답과 다른 곳은 빨갛다. 옆면의 차이도 보이게 둘레 한 칸까지 칠한다
function paintStock(view: GLView, stock: HeightMap, gaps: MillingGap[]) {
  const { nx, ny } = stock,
    wrong = new Uint8Array(nx * ny);
  for (const { x, y } of gaps) {
    const i = Math.floor(x / RES_MM),
      j = Math.floor(y / RES_MM);
    for (let b = Math.max(0, j - 1); b <= Math.min(ny - 1, j + 1); b++)
      for (let a = Math.max(0, i - 1); a <= Math.min(nx - 1, i + 1); a++) wrong[b * nx + a] = 1;
  }
  view.setStock(stock, (k) => (wrong[k] ? RED : stock.tid[k] ? COLORS[5] : COLORS[0]));
}

const PAD = 12;
// 위에서 본 모양. 깊을수록 진하고, 정답과 다른 곳은 빨갛다
function TopView({ stock, gaps }: { stock: HeightMap; gaps: MillingGap[] }) {
  const canvas = useCanvas((cv) => {
    const fit = fitCanvas(cv);
    if (!fit) return;
    const { ctx, w, h } = fit,
      { nx, ny, W, H, T, top } = stock,
      image = new ImageData(nx, ny),
      deepest = stock.h.reduce((m, z) => (z > -T ? Math.min(m, z) : m), -1);
    for (let j = 0; j < ny; j++)
      for (let i = 0; i < nx; i++) {
        const z = stock.h[(ny - 1 - j) * nx + i],
          k = (z - top) / (deepest - top),
          color = z <= -T ? [255, 255, 255] : [214 - 150 * k, 224 - 116 * k, 236 - 66 * k];
        image.data.set([...color, 255], (j * nx + i) * 4);
      }
    const buffer = document.createElement('canvas');
    buffer.width = nx;
    buffer.height = ny;
    buffer.getContext('2d')?.putImageData(image, 0, 0);
    const sc = Math.min((w - 2 * PAD) / W, (h - 2 * PAD) / H),
      ox = (w - W * sc) / 2,
      oy = (h + H * sc) / 2;
    ctx.clearRect(0, 0, w, h);
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(buffer, ox, oy - H * sc, W * sc, H * sc);
    ctx.strokeStyle = '#5f697b';
    ctx.strokeRect(ox, oy - H * sc, W * sc, H * sc);
    ctx.fillStyle = '#e0242b';
    for (const { x, y } of gaps) ctx.fillRect(ox + x * sc - 1.5, oy - y * sc - 1.5, 3, 3);
  });
  return (
    <figure className="result">
      <canvas ref={canvas} role="img" aria-label="다 깎은 모양" />
      <figcaption className="muted">
        위에서 본 모양 · 진할수록 깊고 흰 곳은 뚫린 곳{gaps.length > 0 && ' · 빨간 곳이 정답과 다릅니다'}
      </figcaption>
    </figure>
  );
}
