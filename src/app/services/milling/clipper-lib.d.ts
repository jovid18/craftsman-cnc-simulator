// clipper-lib에는 타입이 없다. 쓰는 부분만 적는다
declare module 'clipper-lib' {
  interface IntPoint {
    X: number;
    Y: number;
  }
  type Path = IntPoint[];
  class Clipper {
    AddPaths(paths: Path[], type: number, closed: boolean): boolean;
    Execute(type: number, solution: Path[], subject: number, clip: number): boolean;
    static Area(path: Path): number;
    static CleanPolygon(path: Path, distance: number): Path;
  }
  class ClipperOffset {
    constructor(miterLimit: number, arcTolerance: number);
    AddPaths(paths: Path[], join: number, end: number): void;
    Execute(solution: Path[], delta: number): void;
  }
  const ClipperLib: {
    Clipper: typeof Clipper;
    ClipperOffset: typeof ClipperOffset;
    Paths: new () => Path[];
    JoinType: Record<'jtRound', number>;
    EndType: Record<'etClosedPolygon' | 'etClosedLine', number>;
    PolyType: Record<'ptSubject' | 'ptClip', number>;
    ClipType: Record<'ctDifference' | 'ctIntersection' | 'ctUnion', number>;
    PolyFillType: Record<'pftNonZero', number>;
  };
  export default ClipperLib;
}
