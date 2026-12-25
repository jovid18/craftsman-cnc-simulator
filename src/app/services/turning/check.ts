import type { Operation, TurningProject } from '@/app/models/turning-project';
import type { Check } from '../simulation';
import type { GeneratedPrograms } from './gcode';
import { nz, type Prim, primPts } from './geometry';
import { type ProgramTexts, TurningSimulation } from './simulation';

// 벽(단)과 공구 끝의 기울기 때문에 생기는 차이는 빼고 본다
const NEAR_MM = 0.4;
const TOLERANCE_MM = 0.08;

export interface ShapeGap {
  /** 남은 살과 더 깎인 살의 가장 큰 두께(반지름, mm) */
  under: number;
  over: number;
}

// 끝까지 깎은 소재의 반지름을 형상과 비교한다
export function compareShape(sim: TurningSimulation, prims: Prim[]): ShapeGap {
  const { project, op, stock } = sim,
    { s } = project,
    length = op === 1 ? s.chuckL : s.partL - s.chuckL,
    { grooves } = project[`op${op}`],
    threads = op === 2 ? project.op2.threads : [];
  const cells = Math.ceil(length / stock.dz),
    low = new Float64Array(cells + 1).fill(Infinity),
    high = new Float64Array(cells + 1).fill(-Infinity),
    near = Math.round(NEAR_MM / stock.dz);
  for (const p of prims)
    for (const q of [p.a, ...primPts(p, stock.dz / 2)]) {
      const at = Math.round(-q.z / stock.dz);
      for (let i = Math.max(0, at - near); i <= Math.min(cells, at + near); i++) {
        low[i] = Math.min(low[i], q.r);
        high[i] = Math.max(high[i], q.r);
      }
    }
  const gap: ShapeGap = { under: 0, over: 0 };
  for (let i = near; i <= cells - near; i++) {
    const z = -i * stock.dz,
      r = stock.r[Math.round((z - stock.zmin) / stock.dz)];
    if (threads.some((t) => z <= nz(t.zs, 0) + NEAR_MM && z >= nz(t.ze, 0) - 3)) continue;
    const groove = grooves.find((g) => z >= nz(g.zl, 0) - NEAR_MM && z <= nz(g.zl, 0) + nz(g.w, 0) + NEAR_MM);
    if (groove && (z < nz(groove.zl, 0) + NEAR_MM || z > nz(groove.zl, 0) + nz(groove.w, 0) - NEAR_MM)) continue;
    const min = groove ? nz(groove.d, 0) / 2 : low[i],
      max = groove ? min : high[i];
    if (!Number.isFinite(min)) continue;
    gap.under = Math.max(gap.under, r - max - TOLERANCE_MM);
    gap.over = Math.max(gap.over, min - r - TOLERANCE_MM);
  }
  return gap;
}

// 1차와 2차를 끝까지 돌려 보고 문제를 모은다
export function checkTurning(
  project: TurningProject,
  texts: ProgramTexts,
  geometry: GeneratedPrograms['geo'],
): Check[] {
  const found: Check[] = [];
  const hits: Check[] = [];
  let under = 0,
    over = 0;
  for (const op of [1, 2] as Operation[]) {
    const sim = new TurningSimulation(project, op, texts);
    sim.end();
    hits.push(...sim.hits.map((h): Check => ['err', `${op}차 ${h.line + 1}행: ${h.msg}`, { op, line: h.line }]));
    found.push(...sim.warnings.map((w): Check => ['warn', `${op}차 ${w.line + 1}행: ${w.msg}`, { op, line: w.line }]));
    const gap = compareShape(sim, geometry[`g${op}`].prims);
    under = Math.max(under, gap.under);
    over = Math.max(over, gap.over);
  }
  return [
    ...(hits.length ? hits : [['ok', '급속이송(G00) 중 충돌 없음'] as Check]),
    under > 0 ? ['warn', `미절삭 (최대 ${under.toFixed(2)} mm 남음)`] : ['ok', '미절삭 없음'],
    over > 0 ? ['err', `과절삭 (최대 ${over.toFixed(2)} mm) — 형상 안쪽을 깎음`] : ['ok', '과절삭 없음'],
    ...found,
  ];
}
