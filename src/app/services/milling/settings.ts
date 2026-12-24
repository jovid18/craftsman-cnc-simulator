import type {
  ExtraTool,
  ExtraToolType,
  MillingSettings,
  MillingToolKind,
  ToolValues,
} from '@/app/models/milling-project';

export type ToolColorKey = number | string;
export interface ToolEntry {
  key: string;
  kind: MillingToolKind;
  name: string;
  type?: ExtraToolType;
  t: ToolValues;
  col: ToolColorKey;
  pill: string;
}
type LegacySettings = Partial<MillingSettings> & { S?: number; F?: number };

export const DEF_SET: MillingSettings = {
  safe: 20,
  appr: 10,
  pitch: 50,
  finPitch: 1,
  stepDown: 4,
  lead: 10,
  entryY: 15,
  prog: '',
  face: 'auto',
  rot: 0,
  t1: { use: true, no: 1, d: 3, depth: 3, ang: 90, S: 1000, F: 100 },
  t3: { use: true, no: 3, d: 8, depth: 30, q: 3, ang: 118, S: 1000, F: 100 },
  t5: { no: 5, d: 10, S: 1000, F: 100 },
  extra: [],
  finAllow: 0.2,
  order: '',
}; // order: 가공 순서(공구 번호 목록, 비우면 번호 순)   // extra: 추가 공구(산업기사 수기 프로그램용), finAllow: 정삭 엔드밀이 있을 때 황삭이 남기는 옆면 여유
// 추가 공구 종류: kind = 시뮬레이션 모양(cd 센터·dr 드릴 끝각·fl 평바닥·em 엔드밀), opt = 종류별 추가 값
export const XTYPES: Record<
  ExtraToolType,
  { name: string; cyc: string; kind: MillingToolKind; def: Omit<ToolValues, 'no'> }
> = {
  spot: { name: '센터드릴', cyc: 'G81', kind: 'cd', def: { d: 3, S: 1000, F: 100, depth: 3, ang: 90 } },
  drill: { name: '드릴', cyc: 'G83 펙', kind: 'dr', def: { d: 6.8, S: 800, F: 80, depth: 25, q: 3, ang: 118 } },
  tap: { name: '탭', cyc: 'G84', kind: 'fl', def: { d: 8, S: 200, F: 250, depth: 20, pitch: 1.25 } },
  ream: { name: '리머', cyc: 'G85', kind: 'fl', def: { d: 8, S: 300, F: 60, depth: 20 } },
  cbore: { name: '카운터보어', cyc: 'G82 드웰', kind: 'fl', def: { d: 14, S: 600, F: 60, depth: 8, dwell: 500 } },
  fin: { name: '정삭 엔드밀', cyc: '외곽·포켓 정삭', kind: 'em', def: { d: 10, S: 1200, F: 80 } },
  face: { name: '페이스 밀', cyc: '윗면 평면 가공', kind: 'em', def: { d: 80, S: 800, F: 200, z: 0, ov: 70 } }, // z: 가공 높이, ov: 피치(직경 %) — 산업기사 페이스밀 Ø80
  pk: { name: '포켓 엔드밀', cyc: '포켓 황삭(동심원)', kind: 'em', def: { d: 8, S: 1000, F: 100 } },
}; // 있으면 포켓은 이 공구, 기본 엔드밀(T05)은 외곽만
// 저장된 설정(옛 형식 S·F 공통값 포함)을 교재값 위에 덮어씀
export function mergeSet(s?: LegacySettings | null): MillingSettings {
  const o = structuredClone(DEF_SET);
  if (!s) return o;
  const target = o as unknown as Record<string, unknown>;
  const source = s as Record<string, unknown>;
  for (const k in target) {
    if (source[k] == null) continue;
    if (Array.isArray(target[k])) target[k] = structuredClone(source[k]);
    else if (typeof target[k] === 'object') Object.assign(target[k] as object, source[k]);
    else target[k] = source[k];
  }
  o.extra = (o.extra || [])
    .filter((e) => e && XTYPES[e.type])
    .map((e) => {
      const x: ExtraTool = Object.assign({ use: true }, XTYPES[e.type].def, e);
      if (x.type === 'tap') x.F = Math.round(x.S * x.pitch! * 1000) / 1000;
      return x;
    });
  if (s.S != null)
    for (const t of ['t1', 't3', 't5'] as const)
      if (s[t]?.S == null) {
        o[t].S = s.S;
        o[t].F = s.F!;
      }
  return o;
}
// 모든 공구 목록 (기본 T01·T03·T05 + 추가 공구): key, kind, name, t(설정), col(색 키), pill(CSS)
export const XCOL = ['x0', 'x1', 'x2', 'x3', 'x4', 'x5'];
export function toolList(set: MillingSettings): ToolEntry[] {
  const a: ToolEntry[] = [
    { key: 't1', kind: 'cd', name: '센터드릴', t: Object.assign({}, set.t1), col: 1, pill: 'p1' },
    { key: 't3', kind: 'dr', name: '드릴', t: Object.assign({}, set.t3), col: 3, pill: 'p3' },
    { key: 't5', kind: 'em', name: '엔드밀', t: Object.assign({ use: true, ang: 0 }, set.t5), col: 5, pill: 'p5' },
  ];
  (set.extra || []).forEach((e, i) => {
    const X = XTYPES[e.type];
    if (!X) return;
    a.push({
      key: 'x' + i,
      kind: X.kind,
      name: X.name,
      type: e.type,
      t: Object.assign({ ang: X.kind === 'fl' ? 180 : X.kind === 'em' ? 0 : e.ang }, e),
      col: XCOL[i % 6],
      pill: 'p' + XCOL[i % 6],
    });
  });
  return a;
}
export const finTool = (set: MillingSettings) => (set.extra || []).find((e) => e.type === 'fin' && e.use !== false);
export const pkTool = (set: MillingSettings) => (set.extra || []).find((e) => e.type === 'pk' && e.use !== false);
// 가공 순서 (공구 번호 목록, 예 "1,2,3,5,6,4") → 배열. 비어 있으면 공구 번호 순서(페이스 밀은 맨 먼저)
export const orderList = (set: MillingSettings) =>
  String(set.order == null ? '' : set.order)
    .split(/[^0-9]+/)
    .filter(Boolean)
    .map(Number);
