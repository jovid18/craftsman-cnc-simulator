export type Point = [number, number];

// 형상 기본요소. 방향 +1 = 반시계(CCW), -1 = 시계(CW). 좌표 원점 = 소재 왼쪽 아래, Z0 = 윗면
export type LinePrim = ['L', Point, Point];
export type ArcPrim = ['A', center: Point, start: Point, end: Point, dir: number];
export type EllipsePrim = ['E', center: Point, major: Point, minor: Point, start: Point, end: Point, dir: number];
export type Prim = LinePrim | ArcPrim | EllipsePrim;

export interface MillingStock {
  w: number;
  h: number;
  t: number;
  top?: number;
}
export interface MillingOuter {
  depth: number;
  entryY: number;
  prims: Prim[];
  extra?: Prim[][];
}
export interface MillingPocket {
  depth: number;
  prims: Prim[];
}
export interface MillingHole {
  x: number;
  y: number;
  d: number;
}
export interface MillingProject {
  name: string;
  prog: string;
  source?: string;
  stock: MillingStock;
  stockOrig?: MillingStock;
  outer?: MillingOuter | null;
  pockets?: MillingPocket[];
  holes?: MillingHole[];
  notes?: string[];
  importWarn?: string[];
}

export type ExtraToolType = 'spot' | 'drill' | 'tap' | 'ream' | 'cbore' | 'fin' | 'face' | 'pk';
export type MillingToolKind = 'cd' | 'dr' | 'fl' | 'em';

export interface ToolValues {
  no: number;
  d: number;
  S: number;
  F: number;
  use?: boolean;
  depth?: number;
  ang?: number;
  q?: number;
  pitch?: number;
  dwell?: number;
  z?: number;
  ov?: number;
}
export interface ExtraTool extends ToolValues {
  type: ExtraToolType;
}
export interface MillingSettings {
  safe: number;
  appr: number;
  pitch: number;
  finPitch: number;
  stepDown: number;
  lead: number;
  entryY: number;
  prog: string;
  face: string;
  rot: number;
  t1: ToolValues & { depth: number; ang: number };
  t3: ToolValues & { depth: number; ang: number; q: number };
  t5: ToolValues;
  extra: ExtraTool[];
  finAllow: number;
  order: string;
}
