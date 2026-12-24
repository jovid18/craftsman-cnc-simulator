import type { ExtraToolType, MillingProject, MillingSettings, MillingStock, Point } from '@/app/models/milling-project';
import { num } from './gcode';
import { outerLoops, samplePrims } from './geometry';
import { DEF_SET, orderList, toolList, XTYPES } from './settings';

export type ToolKey = 't1' | 't3' | 't5';
export const TOOL_ROWS: [key: ToolKey, name: string, cycle: string][] = [
  ['t1', '센터드릴', 'G81'],
  ['t3', '드릴', 'G83 펙'],
  ['t5', '엔드밀', '외곽·포켓 황삭'],
];

export interface Param {
  path: string;
  name: string;
  unit: string;
  tip?: string;
}
export const PARAM_GROUPS: { name: string; params: Param[] }[] = [
  {
    name: '높이',
    params: [
      { path: 'safe', name: '안전높이', unit: 'mm' },
      { path: 'appr', name: '접근높이 (R점)', unit: 'mm' },
    ],
  },
  {
    name: '구멍 가공',
    params: [
      { path: 't1.depth', name: '센터드릴 깊이', unit: 'mm' },
      { path: 't3.depth', name: '드릴 깊이', unit: 'mm', tip: '끝각을 보정하기 전 깊이' },
      { path: 't3.q', name: '펙 절입량 Q', unit: 'mm', tip: '드릴이 한 번에 파는 깊이' },
      { path: 't3.ang', name: '드릴 끝각', unit: '°' },
    ],
  },
  {
    name: '외곽·포켓',
    params: [
      { path: 'stepDown', name: 'Z 절입량', unit: 'mm', tip: '한 번에 깎는 깊이' },
      { path: 'pitch', name: '피치', unit: '%', tip: '옆으로 옮기는 폭 (엔드밀 지름의 %)' },
      { path: 'finPitch', name: '황정삭피치', unit: 'mm', tip: '마지막 바퀴에서 깎는 폭' },
      { path: 'lead', name: 'XY회피거리', unit: 'mm', tip: '외곽으로 들어가기 전에 떨어져 있는 거리' },
    ],
  },
];
export const FACE_OPTIONS: [value: string, name: string][] = [
  ['auto', '자동 (R·원호 형상이 있는 면)'],
  ['+Z', '+Z 면'],
  ['-Z', '−Z 면'],
  ['+Y', '+Y 면'],
  ['-Y', '−Y 면'],
  ['+X', '+X 면'],
  ['-X', '−X 면'],
];

export type SettingValue = string | number | boolean;

// 'safe', 't1.depth', 'extra.0.d' 같은 이름으로 설정 한 칸을 읽고 고친다
export const getSetting = (set: MillingSettings, path: string): SettingValue | undefined =>
  path.split('.').reduce((o: any, k) => o?.[k], set);

export function withSetting(set: MillingSettings, path: string, value: SettingValue): MillingSettings {
  const next = structuredClone(set);
  const keys = path.split('.'),
    key = keys.pop()!;
  keys.reduce((o: any, k) => o[k], next)[key] = value;
  return next;
}

// 교재값과 다른지. use는 적혀 있지 않으면 쓰는 것이다
export function isChanged(set: MillingSettings, path: string): boolean {
  const def = getSetting(DEF_SET, path),
    now = getSetting(set, path);
  if (path.endsWith('.use')) return (now !== false) !== (def !== false);
  return typeof def === 'number' ? Number(now) !== def : String(now) !== String(def);
}

export const COMPARED_SETTINGS = [
  ...TOOL_ROWS.flatMap(([k]) => ['no', 'd', 'S', 'F'].map((f) => `${k}.${f}`)),
  't1.use',
  't3.use',
  ...PARAM_GROUPS.flatMap((g) => g.params.map((p) => p.path)),
  'finAllow',
  'face',
  'rot',
  'entryY',
];
export const countChanged = (set: MillingSettings) => COMPARED_SETTINGS.filter((p) => isChanged(set, p)).length;

const SINGLE_TOOLS: ExtraToolType[] = ['fin', 'pk'];
export const canAddTool = (set: MillingSettings, type: ExtraToolType) =>
  !(SINGLE_TOOLS.includes(type) && set.extra.some((x) => x.type === type));

export function addTool(set: MillingSettings, type: ExtraToolType): MillingSettings {
  const no = Math.max(...toolList(set).map((x) => +x.t.no || 0)) + 1;
  return { ...set, extra: [...set.extra, { type, use: true, no, ...structuredClone(XTYPES[type].def) }] };
}

const FIELD_NAME: Record<string, string> = {
  no: '번호',
  d: '직경',
  S: '회전수',
  F: '이송',
  depth: '깊이',
  pitch: '피치',
};
const extraFields = (type: ExtraToolType) => {
  if (type === 'tap') return ['pitch', 'depth'];
  return type === 'fin' || type === 'face' || type === 'pk' ? ['F'] : ['F', 'depth'];
};

export function checkSettings(set: MillingSettings): string[] {
  const er: string[] = [];
  const used = toolList(set)
    .filter((x) => x.t.use !== false)
    .map((x) => +x.t.no);
  if (new Set(used).size < used.length) er.push('공구 번호가 겹칩니다 (사용하는 공구끼리는 번호가 달라야 함)');
  const positive = (owner: string, prefix: string, fields: string[]) => {
    for (const f of fields)
      if (!(Number(getSetting(set, `${prefix}.${f}`)) > 0)) er.push(`${owner} ${FIELD_NAME[f]}: 0보다 커야 합니다`);
  };
  for (const [k, name] of TOOL_ROWS) positive(name, k, ['no', 'd', 'S', 'F']);
  set.extra.forEach((x, i) => {
    const name = '추가 ' + XTYPES[x.type].name;
    positive(name, `extra.${i}`, ['no', 'd', 'S', ...extraFields(x.type)]);
    if (x.type === 'face') {
      if (!(x.ov! > 0 && x.ov! <= 100)) er.push(`${name} 피치(%)는 0보다 크고 100 이하`);
      if (!isFinite(+x.z!)) er.push(`${name} 가공 높이 Z 값 확인`);
    }
    if (x.type === 'drill' && !(x.q! >= 0)) er.push(`${name} Q는 0 이상`);
  });
  const unknown = orderList(set).filter((n) => !used.includes(n));
  if (unknown.length) er.push(`가공 순서에 없는 공구 번호: ${unknown.join(', ')}`);
  if (!(set.finAllow >= 0)) er.push('정삭 여유는 0 이상');
  const params = PARAM_GROUPS.flatMap((g) => g.params);
  for (const p of params)
    if (p.path !== 't1.depth' && p.path !== 't3.ang' && !(Number(getSetting(set, p.path)) > 0))
      er.push(`${p.name} 값 확인`);
  if (set.pitch > 100) er.push('피치(%)는 100 이하');
  return er;
}

export type StockSize = Pick<MillingStock, 'w' | 'h' | 't'>;

export function checkStock(prj: MillingProject, s: StockSize): string[] {
  if (!(s.w > 0 && s.h > 0 && s.t > 0)) return ['공작물 크기(가로·세로·두께)는 0보다 커야 합니다'];
  const er: string[] = [];
  const pts: Point[] = [
    ...outerLoops(prj.outer).flatMap((pr) => samplePrims(pr)),
    ...(prj.pockets || []).flatMap((pk) => samplePrims(pk.prims)),
    ...(prj.holes || []).flatMap((h): Point[] => [
      [h.x - h.d / 2, h.y - h.d / 2],
      [h.x + h.d / 2, h.y + h.d / 2],
    ]),
  ];
  const xs = pts.map((p) => p[0]),
    ys = pts.map((p) => p[1]);
  const x0 = Math.min(...xs),
    x1 = Math.max(...xs),
    y0 = Math.min(...ys),
    y1 = Math.max(...ys);
  if (pts.length && (x0 < -0.1 || y0 < -0.1 || x1 > s.w + 0.1 || y1 > s.h + 0.1))
    er.push(`형상(X${num(x0)}~${num(x1)}, Y${num(y0)}~${num(y1)})이 공작물 ${s.w}×${s.h} 밖으로 나갑니다`);
  const depth = Math.max(0, prj.outer?.depth ?? 0, ...(prj.pockets || []).map((p) => p.depth));
  if (depth >= s.t) er.push(`두께 ${s.t}는 가공 깊이 ${depth}보다 커야 합니다`);
  return er;
}

// 공작물 크기를 바꾼다. 처음 크기는 되돌릴 수 있게 남긴다
export function withStock(prj: MillingProject, s: StockSize): MillingProject {
  const c = prj.stock;
  if (c.w === s.w && c.h === s.h && c.t === s.t) return prj;
  return { ...prj, stockOrig: prj.stockOrig ?? c, stock: { ...c, w: s.w, h: s.h, t: s.t } };
}
