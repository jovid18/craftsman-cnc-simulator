import type {
  Cell,
  CornerType,
  Segment,
  TurningProject,
  TurningProjectInput,
  TurningSettings,
} from '@/app/models/turning-project';
import { CHUCK_Z, fmt, nz } from './geometry';

export const defaultSettings = (): TurningSettings => ({
  stockD: 50,
  stockL: 100,
  partL: 95,
  chuckL: 35,
  over1: 5,
  startZ: 5,
  noteR: 1,
  noteC: 1,
  smax: 2000,
  o1: '2233',
  o2: '1234',
  o3: '3000',
  tools: {
    rough: { t: 1, css: true, s: 180, f: 0.2 },
    finish: { t: 3, css: true, s: 200, f: 0.1 },
    groove: { t: 5, css: false, s: 500, f: 0.05 },
    thread: { t: 7, css: false, s: 500, f: 1.5 },
  },
  g71d: 1,
  g71e: 0.5,
  allowU: 0.2,
  allowW: 0.2,
  dwell: 1000,
  pocketStep: 1,
  faceOn: true,
  faceZ: 4,
  faceStep: 1,
  directMax: 1,
  g76p: '011060',
  g76q: 50,
  thrStartOff: 5,
  thrOver: 2,
  end2: 'M02',
});

export const lineSegment = (x: Cell, z: Cell, ct: CornerType = '', cv: Cell = ''): Segment => ({
  t: 'G01',
  x,
  z,
  r: '',
  ct,
  cv,
});

export const chuckSegments = (d: number, ct: CornerType, cv: Cell): Segment[] => [
  lineSegment(d, 0, ct, ct ? cv : ''),
  lineSegment(d, CHUCK_Z),
];

export function blankProject(): TurningProject {
  const s = defaultSettings();
  return {
    s,
    op1: { segs: chuckSegments(49, 'R', s.noteR), grooves: [] },
    op2: { segs: [], grooves: [], threads: [] },
  };
}

const fullSegment = (s: Partial<Segment>): Segment => ({
  t: s.t || 'G01',
  x: s.x ?? '',
  z: s.z ?? '',
  r: s.r ?? '',
  ct: s.ct || '',
  cv: s.cv ?? '',
});

// 빠진 항목을 기본값으로 채운다 (공개도면, 저장 파일, 도면 판독 결과)
export function normalizeProject(p: TurningProjectInput): TurningProject {
  const base = defaultSettings();
  return {
    ...(p.no ? { no: p.no } : {}),
    s: { ...base, ...p.s, tools: { ...base.tools, ...p.s?.tools } },
    op1: { segs: (p.op1?.segs ?? []).map(fullSegment), grooves: p.op1?.grooves ?? [] },
    op2: {
      segs: (p.op2?.segs ?? []).map(fullSegment),
      grooves: p.op2?.grooves ?? [],
      threads: p.op2?.threads ?? [],
    },
  };
}

// 1차 바깥지름의 끝은 Z-40으로 고정한다
export const isChuckEnd = (segs: Segment[], i: number) =>
  i > 0 && i === segs.length - 1 && segs[i].t === 'G01' && Math.abs(nz(segs[i].x, 0) - nz(segs[i - 1].x, 0)) < 1e-9;

export const lockChuckEnd = (segs: Segment[]): Segment[] =>
  segs.map((s, i) => (isChuckEnd(segs, i) ? { ...s, z: CHUCK_Z } : s));

// 표의 한 칸을 고친다. 보간이나 모서리를 바꾸면 딸린 값도 맞춘다
export function editSegment(seg: Segment, key: keyof Segment, value: string, s: TurningSettings): Segment {
  const row = { ...seg, [key]: key === 't' || key === 'ct' ? value : toCell(value) } as Segment;
  if (key === 't') {
    if (row.t === 'G01') row.r = '';
    else {
      row.ct = '';
      row.cv = '';
      if (!(+row.r > 0)) row.r = s.noteR;
    }
  }
  if (key === 'ct') {
    if (row.ct && !(+row.cv > 0)) row.cv = row.ct === 'R' ? s.noteR : s.noteC;
    if (!row.ct) row.cv = '';
  }
  return row;
}

// 입력 중인 글자(예: "-", "3.")는 그대로 두고, 숫자로 끝난 것만 숫자로 바꾼다
export const toCell = (text: string): Cell => (/^-?\d+(\.\d+)?$/.test(text.trim()) ? Number(text) : text);

// 지름 D, 길이 L인 단을 왼쪽으로 하나 붙인다
export function addStep(segs: Segment[], d: number, l: number, ct: CornerType, cv: number): Segment[] {
  const last = segs.at(-1),
    z = nz(last?.z ?? 0, 0);
  const wall = !last || Math.abs(nz(last.x, 0) - d) > 1e-9 ? [lineSegment(d, z, ct, ct ? cv : '')] : [];
  return [...segs, ...wall, lineSegment(d, +fmt(z - l))];
}

// 척킹부 지름까지 올라가는 어깨
export function addShoulder(prj: TurningProject): Segment[] {
  const segs = prj.op2.segs;
  const d = prj.op1.segs.reduce((d, s) => (s.t === 'G01' && +s.x > 0 ? +s.x : d), prj.s.stockD - 1);
  return [...segs, lineSegment(d, nz(segs.at(-1)?.z ?? 0, 0), 'C', prj.s.noteC)];
}

// 프로그램 번호: O + 숫자 4자리
export const programNumber = (o: string | number) =>
  'O' +
  String(o ?? '')
    .replace(/\D/g, '')
    .padStart(4, '0')
    .slice(-4);

// 1차(… M05 / M00) + 2차(% · O번호 제외)를 하나의 프로그램으로. 번호는 연속 프로그램의 것을 쓴다
export function joinPrograms(op1: string, op2: string, number: string): string {
  const blank = /^\s*(%\s*)?$/;
  const a = op1.split(/\r?\n/),
    b = op2.split(/\r?\n/);
  while (a.length && blank.test(a[a.length - 1])) a.pop();
  const on = programNumber(number || '3000');
  const oi = a.findIndex((l) => /^\s*O\d+/i.test(l));
  if (oi >= 0) a[oi] = a[oi].replace(/^\s*O\d+/i, on);
  else a.unshift(on);
  if (!/^\s*%/.test(a[0] || '')) a.unshift('%');
  let i = 0;
  while (i < b.length && blank.test(b[i])) i++;
  if (i < b.length && /^\s*O\d+/i.test(b[i])) i++;
  return [...a, '(2차 가공 - 소재를 돌려 물린 후)', ...b.slice(i)].join('\n');
}

// 도면마다 다른 값은 이 넷뿐이다. 나머지는 모든 도면에 함께 쓰는 절삭 조건이다
const DRAWING_KEYS = ['partL', 'chuckL', 'noteR', 'noteC'] as const;

export function withConditions(project: TurningProject, conditions: TurningSettings): TurningProject {
  const { partL, chuckL, noteR, noteC } = project.s;
  return { ...project, s: { ...conditions, partL, chuckL, noteR, noteC } };
}

/** 두 설정의 절삭 조건이 같은가. 도면마다 다른 값은 보지 않는다 */
export const sameConditions = (a: TurningSettings, b: TurningSettings) =>
  (Object.keys(b) as (keyof TurningSettings)[]).every(
    (k) => (DRAWING_KEYS as readonly string[]).includes(k) || JSON.stringify(a[k]) === JSON.stringify(b[k]),
  );

const isProject = (p: TurningProjectInput | null): p is TurningProjectInput => !!(p?.s && p.op1 && p.op2);

// 이 브라우저에 저장해 둔 작업. 옛 단면 시작점 Z5는 지금 값 Z4로 고친다
export function restoreProject(saved: TurningProjectInput | null): TurningProject | null {
  if (!isProject(saved)) return null;
  const prj = normalizeProject(saved);
  return +prj.s.faceZ === 5 ? { ...prj, s: { ...prj.s, faceZ: 4 } } : prj;
}

export function parseProject(text: string): TurningProject {
  const p = JSON.parse(text) as TurningProjectInput | null;
  if (!p?.op1 && !p?.op2) throw new Error('좌표 데이터 형식이 아닙니다');
  return normalizeProject(p);
}
