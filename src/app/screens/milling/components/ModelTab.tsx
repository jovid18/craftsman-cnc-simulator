import { type ReactNode, useEffect, useRef, useState } from 'react';
import { useCanvas } from '@/app/hooks/use-canvas';
import type { MillingProject } from '@/app/models/milling-project';
import type { MillingProgram } from '@/app/services/milling/build';
import { num } from '@/app/services/milling/gcode';
import { GLView, type Vec3 } from '@/app/services/milling/gl-view';
import { type CanvasToPart, view2d } from '@/app/services/milling/plan-view';
import { makeStock } from '@/app/services/milling/stock';
import type { Milling } from '../use-milling';
import { DrawingForm } from './DrawingForm';

// 바탕 · 보스 · 포켓 · 드릴
const FEATURE_COLORS: Vec3[] = [
  [0.8, 0.82, 0.86],
  [0.62, 0.7, 0.81],
  [0.5, 0.69, 0.96],
  [0.85, 0.27, 0.18],
];

export function ModelTab({
  project,
  program,
  milling,
  next,
}: {
  project: MillingProject;
  program: MillingProgram | null;
  milling: Milling;
  next: ReactNode;
}) {
  const [mouse, setMouse] = useState('');
  const toPart = useRef<CanvasToPart | null>(null);
  const plan = useCanvas((cv) => {
    toPart.current = view2d(cv, project, {});
  });
  return (
    <div className="grid2">
      <div className="card">
        <h3>
          형상 <span className="muted">{mouse || project.name}</span>
        </h3>
        <canvas
          className="v2d"
          ref={plan}
          onMouseMove={(e) => {
            const r = e.currentTarget.getBoundingClientRect(),
              q = toPart.current?.(e.clientX - r.left, e.clientY - r.top);
            if (q) setMouse(`X${q[0].toFixed(2)} Y${q[1].toFixed(2)}`);
          }}
          onMouseLeave={() => setMouse('')}
        />
        <div className="legend">
          <span>
            <i style={{ background: '#9fb3cf' }} />
            외곽 보스(높이 <b>{project.outer?.depth ?? '-'}</b>)
          </span>
          <span>
            <i style={{ background: '#7fb1f5' }} />
            포켓(깊이 <b>{(project.pockets || []).map((p) => p.depth).join(',') || '-'}</b>)
          </span>
          <span>
            <i style={{ background: '#d8452f' }} />
            드릴
          </span>
          <span>＋ 원점(소재 왼쪽 아래, Z0=윗면)</span>
        </div>
        <DrawingForm project={project} milling={milling} />
      </div>
      <div className="card">
        <div className="row spread">
          <h3>
            3D 모델 <span className="muted">(드래그: 회전, 휠: 확대)</span>
          </h3>
          {next}
        </div>
        {program ? <Model3d program={program} /> : <div className="empty" />}
        <FeatureTable project={project} />
      </div>
    </div>
  );
}

function Model3d({ program }: { program: MillingProgram }) {
  const gl = useRef<GLView | null>(null);
  const shown = useRef<MillingProgram | null>(null);
  const [supported, setSupported] = useState(true);
  const canvas = useCanvas((cv) => {
    if (!gl.current) {
      gl.current = new GLView(cv);
      gl.current.cam.dist = 150;
      if (!gl.current.ok) setSupported(false);
    }
    if (shown.current !== program) {
      const S = makeStock(program.project),
        { tg, feat } = program.target;
      S.h.set(tg);
      gl.current.setStock(S, (k) => FEATURE_COLORS[feat[k]] ?? FEATURE_COLORS[2]);
      shown.current = program;
    }
    gl.current.draw();
  });

  useEffect(
    () => () => {
      gl.current = null;
      shown.current = null;
    },
    [],
  );

  return supported ? (
    <canvas className="view model3d" ref={canvas} />
  ) : (
    <div className="msg warn">이 브라우저에서는 3D를 볼 수 없습니다.</div>
  );
}

function FeatureTable({
  project: { notes = [], stock, outer, pockets = [], holes = [] },
}: {
  project: MillingProject;
}) {
  const top = +stock.top! || 0;
  // 판독하며 남긴 메모 가운데 사람이 볼 것만
  const warnings = notes.filter((n) => /^(확인|경고):/.test(n));
  const rows = [
    top
      ? [
          '소재',
          `${stock.w} × ${stock.h} × ${num(stock.t + top)} (완성 두께 ${stock.t}, 소재 윗면 Z${num(top)}은 페이스 밀로 가공)`,
        ]
      : ['소재', `${stock.w} × ${stock.h} × ${stock.t}`],
    ...(outer ? [['외곽 윤곽', `높이 ${outer.depth}`]] : []),
    ...pockets.map((p, i) => [`포켓 ${i + 1}`, `깊이 ${p.depth}`]),
    ...holes.map((h) => [`Ø${h.d} 드릴`, `관통, X${h.x} Y${h.y}`]),
  ];
  return (
    <div className="features">
      <table>
        <thead>
          <tr>
            <th>피처</th>
            <th>치수</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r, i) => (
            <tr key={i}>
              {r.map((cell, k) => (
                <td key={k}>{cell}</td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
      {warnings.map((n) => (
        <div key={n} className="msg warn">
          {n}
        </div>
      ))}
    </div>
  );
}
