import type { MillingProject, MillingSettings, Point } from '@/app/models/milling-project';
import { generate, type GeneratedNc } from './gcode';
import { checkChain, outerLoops } from './geometry';
import { toolBlocks } from '../simulation';
import { type Motion, type ParsedNc, parseNC } from './nc-parser';
import { type ToolEntry, toolList } from './settings';
import { cutMotion, type CutTools, type HeightMap, makeStock, RES_MM, type TargetMap, targetMap } from './stock';
import { checkWalls, type WallGap } from './walls';

/** 바닥 높이가 도면과 다른 곳. size는 어긋난 높이(mm) */
export interface FloorGap extends WallGap {
  area: number;
}
export interface HoleCheck {
  x: number;
  y: number;
  d: number;
  /** 구멍 중심에서 벗어난 거리. 뚫지 않았으면 null */
  off: number | null;
  through: boolean;
  /** 센터드릴을 먼저 찍었다 */
  centered: boolean;
  line: number | null;
}
export interface MachiningCheck {
  walls: WallGap[];
  floors: FloorGap[];
  holes: HoleCheck[];
  rapid: number;
  rapidLines: number[];
}
export interface PathSummary {
  outer: { offs: number[]; startX: number } | null;
  pockets: { offs: number[]; loops: number; entry: Point; open: boolean }[];
}
// 작업자(Worker)에서 만들어 화면으로 보내므로 함수를 담지 않는다
export interface MillingProgram extends Omit<GeneratedNc, 'tp'> {
  paths: PathSummary;
  project: MillingProject;
  settings: MillingSettings;
  parsed: ParsedNc;
  tools: CutTools;
  target: TargetMap;
  check: MachiningCheck;
}
export type MillingBuild = { ok: true; program: MillingProgram } | { ok: false; errors: string[] };

// 공구 번호 → 설정과 색 (공구 번호를 바꿔도 역할로 찾음, 사용하는 공구 우선)
export function toolOf(set: MillingSettings, no: number): ToolEntry {
  const a = toolList(set);
  return a.find((x) => x.t.no === no && x.t.use !== false) || a.find((x) => x.t.no === no) || a[2];
}

export function cutTools(set: MillingSettings): CutTools {
  const o: CutTools = {};
  for (const x of toolList(set)) {
    if (o[x.t.no] && x.t.use === false) continue;
    o[x.t.no] = { no: x.t.no, kind: x.kind, d: x.t.d, ang: x.t.ang || 0 };
  }
  return o;
}

export function checkShape(prj: MillingProject): string[] {
  return [
    ...outerLoops(prj.outer).flatMap((pr, i) => checkChain(pr, i ? '섬' + i : '외곽')),
    ...(prj.pockets || []).flatMap((p, i) => checkChain(p.prims, '포켓' + (i + 1))),
  ];
}

// 칸의 크기 때문에 생기는 얼룩은 이보다 작다
const SPOT_CELLS = 12;

// 끝까지 가공한 결과를 형상과 비교한다. 옆면은 checkWalls가 정확히 재므로 바닥은 경계 0.5mm를 빼고 본다
function checkMachining(
  prj: MillingProject,
  S: HeightMap,
  T: TargetMap,
  motions: Motion[],
  tools: CutTools,
): MachiningCheck {
  const { nx, ny } = S;
  const wrong = new Int8Array(nx * ny);
  for (let j = 2; j < ny - 2; j++)
    for (let i = 2; i < nx - 2; i++) {
      const k = j * nx + i;
      let same = true;
      for (let dj = -2; dj <= 2 && same; dj++)
        for (let di = -2; di <= 2; di++)
          if (T.feat[k + dj * nx + di] !== T.feat[k]) {
            same = false;
            break;
          }
      if (!same || T.feat[k] === 3) continue;
      const d = S.h[k] - T.tg[k];
      wrong[k] = d > 0.01 ? 1 : d < -0.01 ? -1 : 0;
    }
  const cell = (x: number, y: number) => Math.floor(y / RES_MM) * nx + Math.floor(x / RES_MM);
  return {
    walls: checkWalls(prj, motions, tools, (x, y, z) => Math.abs(S.h[cell(x, y)] - z) < 0.02),
    floors: spots(prj, S, T, wrong),
    holes: checkHoles(prj, motions, tools),
    rapid: S.rapidHits,
    rapidLines: [...S.rapidLines],
  };
}

// 붙어 있는 칸을 한 곳으로 묶는다
function spots(prj: MillingProject, S: HeightMap, T: TargetMap, wrong: Int8Array): FloorGap[] {
  const { nx } = S,
    found: FloorGap[] = [],
    pockets = prj.pockets?.length ?? 0,
    gap = (k: number) => Math.abs(S.h[k] - T.tg[k]);
  for (let start = 0; start < wrong.length; start++) {
    const kind = wrong[start],
      feat = T.feat[start];
    if (!kind) continue;
    wrong[start] = 0;
    const cells = [start];
    for (let n = 0; n < cells.length; n++)
      for (const q of [cells[n] - 1, cells[n] + 1, cells[n] - nx, cells[n] + nx])
        if (wrong[q] === kind && T.feat[q] === feat) {
          wrong[q] = 0;
          cells.push(q);
        }
    if (cells.length < SPOT_CELLS) continue;
    const worst = cells.reduce((a, b) => (gap(b) > gap(a) + 1e-3 ? b : a)),
      line = S.line[worst];
    found.push({
      kind: kind > 0 ? 'under' : 'over',
      name: feat === 0 ? '윗면' : feat === 1 ? '외곽 바닥' : pockets > 1 ? `포켓 ${feat - 3} 바닥` : '포켓 바닥',
      x: ((worst % nx) + 0.5) * RES_MM,
      y: (Math.floor(worst / nx) + 0.5) * RES_MM,
      size: gap(worst),
      area: cells.length * RES_MM * RES_MM,
      line: line < 0 ? null : line,
    });
  }
  return found.sort((a, b) => b.area - a.area);
}

// 구멍마다 드릴이 어디로 얼마나 들어갔는지 본다
function checkHoles(prj: MillingProject, motions: Motion[], tools: CutTools): HoleCheck[] {
  const kindOf = (m: Motion) => tools[m.tool]?.kind,
    plunges = motions.filter((m) => m.type === 'feed' && m.to.z < 0 && m.to.z < m.from.z);
  return (prj.holes ?? []).map(({ x, y, d }) => {
    const away = (m: Motion) => Math.hypot(m.to.x - x, m.to.y - y),
      near = plunges.filter((m) => ['dr', 'fl'].includes(kindOf(m)) && away(m) < d / 2);
    if (!near.length) return { x, y, d, off: null, through: false, centered: false, line: null };
    const deepest = near.reduce((a, b) => (b.to.z < a.to.z ? b : a)),
      { d: size, ang = 0 } = tools[deepest.tool],
      tip = ang > 0 && ang < 180 ? size / 2 / Math.tan((ang * Math.PI) / 360) : 0,
      before = plunges.slice(0, plunges.indexOf(near[0]));
    return {
      x,
      y,
      d,
      off: away(deepest),
      through: deepest.to.z + tip <= -prj.stock.t + 0.01,
      centered: before.some((m) => kindOf(m) === 'cd' && away(m) < 0.05),
      line: deepest.line,
    };
  });
}

// G코드를 끝까지 돌려 보고 형상과 비교한다
function runProgram(project: MillingProject, settings: MillingSettings, text: string) {
  const parsed = parseNC(text, settings);
  const tools = cutTools(settings);
  const stock = makeStock(project),
    target = targetMap(project, stock);
  for (const m of parsed.mot) cutMotion(stock, m, 0, 1, tools);
  return { parsed, tools, target, check: checkMachining(project, stock, target, parsed.mot, tools) };
}

/** 형상과 설정에서 만든 G코드. 만드는 시간의 대부분이 여기에 든다 */
export type MadeNc = Omit<GeneratedNc, 'tp'> & { paths: PathSummary };

function makeNc(project: MillingProject, settings: MillingSettings): MadeNc {
  const { tp, ...nc } = generate(project, settings);
  return {
    ...nc,
    paths: {
      outer: tp.outer && { offs: tp.outer.offs, startX: tp.outer.loops[0].pts[0][0] },
      pockets: tp.pockets.map((p) => ({ offs: p.offs, loops: p.loops.length, entry: p.entry, open: !!p.open })),
    },
  };
}

function machine(project: MillingProject, settings: MillingSettings, nc: MadeNc): MillingProgram {
  return {
    ...nc,
    warn: nc.warn.concat(project.importWarn || []),
    project,
    settings,
    ...runProgram(project, settings, nc.text),
  };
}

export const millingTool = (line: string): number | null => {
  const m = /M0?6/.test(line) && line.match(/T(\d+)/);
  return m ? Number(m[1]) : null;
};

// 사람이 고친 G코드로 프로그램을 바꾼다
export function editMilling(program: MillingProgram, text: string): MillingProgram {
  const { project, settings, blocks } = program,
    lines = text.split(/\r?\n/);
  return {
    ...program,
    text,
    lines,
    blocks: toolBlocks(lines, millingTool).map((b) => {
      const same = blocks.find((o) => o.tool === b.tool);
      return { ...b, name: same?.name ?? toolOf(settings, b.tool).name, desc: same?.desc ?? '' };
    }),
    ...runProgram(project, settings, text),
  };
}

// 빈 칸에 직접 쓴 G코드. 정답을 만들 때의 안내는 빼고 형상의 안내만 남긴다
export const checkWritten = (program: MillingProgram, text: string): MillingProgram => ({
  ...editMilling(program, text),
  warn: program.project.importWarn ?? [],
});

// 형상 + 설정 → G코드와 검사 결과. 만들지 못하면 까닭을 돌려준다.
// 미리 만들어 둔 G코드(saved)가 있으면 그것을 쓰되, 검사는 언제나 새로 한다
export function buildMilling(project: MillingProject, settings: MillingSettings, saved?: MadeNc): MillingBuild {
  const errors = checkShape(project);
  if (errors.length) return { ok: false, errors };
  try {
    return { ok: true, program: machine(project, settings, saved ?? makeNc(project, settings)) };
  } catch (e) {
    const known = e instanceof Error && e.name === 'Error';
    return {
      ok: false,
      errors: [known ? e.message : '엔드밀이 들어가지 않는 좁은 곳이 있거나 형상을 잘못 읽었습니다.'],
    };
  }
}
