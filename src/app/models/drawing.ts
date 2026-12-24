export interface DrawingText {
  s: string;
  x: number;
  y: number;
  a: number;
  h: number;
  w: number;
  vert: boolean;
}
interface Stroke {
  w: number;
  p: number[][];
}
// PDF 한 쪽에서 꺼낸 선과 글자
export interface DrawingPage {
  items: Stroke[];
  fills: Stroke[];
  texts: DrawingText[];
  W: number;
  H: number;
}
// 사람이 고친 숫자
export interface ReadFix {
  x: number;
  y: number;
  s: string;
  a: number;
  add: boolean;
}
export interface ReadIssue {
  msg: string;
  x?: number;
  y?: number;
}
export interface ReadLabel {
  s: string;
  x: number;
  y: number;
  w: number;
  h: number;
  a: number;
  used?: boolean;
  man?: boolean | number;
  add?: boolean | number;
  key?: { x: number; y: number; add?: boolean | number };
}
export interface ReadPath {
  kind: 'boss' | 'pocket' | 'hole' | 'chuck' | 'body' | 'thread';
  pts: [number, number][];
}
export interface ReadResult<P> {
  page: DrawingPage;
  /** 읽지 못한 까닭. 읽었으면 빈 글자 */
  fail: string;
  issues: ReadIssue[];
  labels: ReadLabel[];
  paths: ReadPath[];
  info: string[];
  project: P | null;
}
export interface ReadRequest {
  page: DrawingPage;
  pageNo: number;
  fileName: string;
  fixes: ReadFix[];
}
