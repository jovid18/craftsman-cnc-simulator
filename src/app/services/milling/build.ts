import type { MillingProject, MillingSettings, Point } from '@/app/models/milling-project';
import { generate, type GeneratedNc } from './gcode';
import { checkChain, outerLoops } from './geometry';
import { toolBlocks } from '../simulation';
import { type ParsedNc, parseNC } from './nc-parser';
import { type ToolEntry, toolList } from './settings';
import { cutMotion, type CutTools, type HeightMap, makeStock, RES_MM, type TargetMap, targetMap } from './stock';

export interface MachiningCheck {
  over: number;
  under: number;
  maxU: number;
  rapid: number;
  rapidLines: number[];
  holeOk: boolean;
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

// 끝까지 가공한 결과를 형상과 비교한다. 형상의 경계 0.5mm는 뺀다
function checkMachining(prj: MillingProject, S: HeightMap, T: TargetMap): MachiningCheck {
  let over = 0,
    under = 0,
    maxU = 0;
  const { nx, ny } = S;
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
      if (d > 0.01) {
        under++;
        maxU = Math.max(maxU, d);
      }
      if (d < -0.01) over++;
    }
  const holeOk = (prj.holes || []).every((h) => {
    const i = Math.floor(h.x / RES_MM),
      j = Math.floor(h.y / RES_MM);
    return S.h[j * nx + i] <= -S.T + 1e-6;
  });
  return { over, under, maxU, rapid: S.rapidHits, rapidLines: [...S.rapidLines], holeOk };
}

// G코드를 끝까지 돌려 보고 형상과 비교한다
function runProgram(project: MillingProject, settings: MillingSettings, text: string) {
  const parsed = parseNC(text, settings);
  const tools = cutTools(settings);
  const stock = makeStock(project),
    target = targetMap(project, stock);
  for (const m of parsed.mot) cutMotion(stock, m, 0, 1, tools);
  return { parsed, tools, target, check: checkMachining(project, stock, target) };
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
