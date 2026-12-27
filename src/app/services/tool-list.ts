import type { ProgramTexts } from './turning/simulation';

// 채점기의 공구 목록. G코드에는 T 번호만 있으므로 그 번호가 어떤 공구인지 정해 준다

export interface Tool<Kind extends string = string> {
  no: number;
  kind: Kind;
  /** 지름 (mm). 선반 공구에는 없다 */
  d?: number;
}
export interface ToolKind<Kind extends string = string> {
  kind: Kind;
  name: string;
  /** 처음에 넣어 줄 지름 */
  d?: number;
  /** 도면에서 정답을 만들 때 쓰는 종류 */
  makes?: boolean;
}

/** G코드가 부르는 공구 번호. 선반의 T0101은 1번이다 */
export function calledTools(texts: ProgramTexts): number[] {
  const text = `${texts[1]}\n${texts[2]}`.replace(/\([^)]*\)|;.*/g, '').toUpperCase(),
    numbers = [...text.matchAll(/T\s*(\d+)/g)].map(([, n]) => (+n >= 100 ? Math.floor(+n / 100) : +n));
  return [...new Set(numbers)].filter(Boolean).sort((a, b) => a - b);
}

export const clashes = (tools: Tool[]): number[] => [
  ...new Set(tools.map((t) => t.no).filter((no, i, all) => all.indexOf(no) !== i)),
];

/** 도면에서 만드는 정답이 쓰는 공구. 같은 종류가 여럿이면 처음 것이다 */
export const makingTools = (tools: Tool[], kinds: ToolKind[]) =>
  kinds.filter((k) => k.makes).map(({ kind }) => tools.find((t) => t.kind === kind) ?? null);
