export type SegmentType = 'G01' | 'G02' | 'G03';
export type CornerType = '' | 'C' | 'R';
export type TurningToolKey = 'rough' | 'finish' | 'groove' | 'thread';
export type Operation = 1 | 2;

// 표의 빈칸은 '' 이고, 입력 중인 값은 글자일 수 있다
export type Cell = number | string;

export interface Segment {
  t: SegmentType;
  x: Cell;
  z: Cell;
  r: Cell;
  ct: CornerType;
  cv: Cell;
}
export interface Groove {
  zl: Cell;
  w: Cell;
  d: Cell;
}
export interface Thread {
  m: Cell;
  p: Cell;
  zs: Cell;
  ze: Cell;
}
export interface TurningTool {
  t: number;
  css: boolean;
  s: number;
  f: number;
}
export interface TurningSettings {
  stockD: number;
  stockL: number;
  partL: number;
  chuckL: number;
  over1: number;
  startZ: number;
  noteR: number;
  noteC: number;
  smax: number;
  o1: string;
  o2: string;
  o3: string;
  tools: Record<TurningToolKey, TurningTool>;
  g71d: number;
  g71e: number;
  allowU: number;
  allowW: number;
  dwell: number;
  pocketStep: number;
  faceOn: boolean;
  faceZ: number;
  faceStep: number;
  directMax: number;
  g76p: string;
  g76q: number;
  thrStartOff: number;
  thrOver: number;
  end2: string;
}
export interface TurningProject {
  /** 채점기에서 같은 종류를 더 쓸 때, 공구 번호마다의 종류 */
  moreTools?: Record<number, TurningToolKey>;
  no?: number;
  s: TurningSettings;
  op1: { segs: Segment[]; grooves: Groove[] };
  op2: { segs: Segment[]; grooves: Groove[]; threads: Thread[] };
}
// 공개도면과 저장 파일은 기본값과 다른 항목만 담는다
export interface TurningProjectInput {
  no?: number;
  s?: Partial<Omit<TurningSettings, 'tools'>> & { tools?: Partial<TurningSettings['tools']> };
  op1?: Partial<TurningProject['op1']>;
  op2?: Partial<TurningProject['op2']>;
}
