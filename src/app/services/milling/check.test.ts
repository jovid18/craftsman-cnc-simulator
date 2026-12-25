// @vitest-environment node
import presets from '@/app/models/milling-presets.json';
import type { MillingProject, Point, Prim } from '@/app/models/milling-project';
import { openMilling } from '../preset-gcode/saved-milling';
import { checkWritten, type MillingProgram } from './build';
import { checkResults } from './check';
import { outerLoops, pEnd, pointInPoly, polyArea, pStart, samplePrims } from './geometry';
import { mergeSet } from './settings';

const SETTINGS = mergeSet(null);
const open = (project: MillingProject) => {
  const build = openMilling(project, SETTINGS);
  if (!build.ok) throw new Error(build.errors.join());
  return build.program;
};
const bad = (program: MillingProgram) => checkResults(program).filter(([level]) => level !== 'ok');
const messages = (program: MillingProgram, text: string) =>
  bad(checkWritten(program, text))
    .map(([, m]) => m)
    .join('\n');

// 60×60 소재에 40×40 보스(왼쪽 위 모서리 C5, 오른쪽 위 R6)와 R6 포켓, 관통 구멍
const L = (a: Point, b: Point): Prim => ['L', a, b];
const PART: MillingProject = {
  name: '손으로 쓰는 연습',
  prog: '0001',
  stock: { w: 60, h: 60, t: 20 },
  outer: {
    depth: 4,
    entryY: 10,
    prims: [
      L([5, 5], [55, 5]),
      L([55, 5], [55, 49]),
      ['A', [49, 49], [55, 49], [49, 55], 1],
      L([49, 55], [10, 55]),
      L([10, 55], [5, 50]),
      L([5, 50], [5, 5]),
    ],
  },
  pockets: [
    {
      depth: 3,
      prims: [
        L([26, 20], [34, 20]),
        ['A', [34, 26], [34, 20], [40, 26], 1],
        L([40, 26], [40, 34]),
        ['A', [34, 34], [40, 34], [34, 40], 1],
        L([34, 40], [26, 40]),
        ['A', [26, 34], [26, 40], [20, 34], 1],
        L([20, 34], [20, 26]),
        ['A', [26, 26], [20, 26], [26, 20], 1],
      ],
    },
  ],
  holes: [{ x: 30, y: 30, d: 8 }],
};
// 시험장에서 손으로 쓰는 모양. 외곽은 G41로 도면 좌표를 그대로 따라간다
const OWN = `%
O0001
G40 G49 G80 G17
G91 G28 Z0.
T01 M06
G90 G54 G00 X30. Y30. S1000 M03
G43 Z20. H01 M08
G81 G99 Z-3. R3. F100
G80 G00 Z100. M09
G91 G28 Z0. M05
T03 M06
G90 G54 G00 X30. Y30. S1000 M03
G43 Z20. H03 M08
G83 G99 Z-25. R3. Q3. F100
G80 G00 Z100. M09
G91 G28 Z0. M05
T05 M06
G90 G54 G00 X-10. Y-10. S1000 M03
G43 Z20. H05 M08
G01 Z-4. F100
G41 X5. D05
Y50.
X10. Y55.
X49.
G02 X55. Y49. R6.
G01 Y5.
X-10.
G40 Y-10.
G00 Z20.
X30. Y30.
G01 Z-3.
G41 X40. D05
Y34.
G03 X34. Y40. I-6. J0.
G01 X26.
G03 X20. Y34. R6.
G01 Y26.
G03 X26. Y20. R6.
G01 X34.
G03 X40. Y26. R6.
G01 Y30.
G40 X30.
G00 Z100. M09
G91 G28 Z0. M05
M30
%`;

describe('손으로 쓴 G코드의 검사', () => {
  const program = open(PART);
  const found = (from: string | RegExp, to: string) => {
    expect(OWN).toMatch(from);
    return messages(program, OWN.replace(from, to));
  };
  const lineOf = (code: string) => OWN.split('\n').indexOf(code) + 1;

  it('G41과 I·J, G91 G28을 쓴 바른 프로그램은 통과한다', () => expect(messages(program, OWN)).toBe(''));
  it('보정 방향이 반대면 과절삭', () => expect(found('G41 X5. D05', 'G42 X5. D05')).toMatch(/과절삭.*외곽/));
  it('보정을 빼면 과절삭', () => expect(found('G41 X5. D05', 'X5.')).toMatch(/과절삭.*외곽/));
  it('옆면을 0.3mm만 더 깎아도 그 줄을 알린다', () =>
    expect(found('G01 Y5.\nX-10.', 'G01 X54.7 Y48.\nY5.\nX-10.')).toMatch(/과절삭 – 2[678]행.*외곽 옆면.*0\.3 mm/));
  it('옆면이 0.3mm 남으면 알린다', () =>
    expect(found('G41 X5. D05', 'G41 X4.7 D05')).toMatch(/미절삭.*외곽 옆면.*0\.3 mm/));
  it('모따기를 빼면 알린다', () => expect(found('Y50.\nX10. Y55.', 'Y55.')).toMatch(/미절삭.*외곽 옆면/));
  it('라운드를 빼면 알린다', () => expect(found('X49.\nG02 X55. Y49. R6.', 'X55.')).toMatch(/미절삭.*외곽 옆면/));
  it('원호 방향이 반대면 알린다', () => expect(found('G02 X55. Y49. R6.', 'G03 X55. Y49. R6.')).toMatch(/과절삭/));
  it('포켓 바닥이 얕으면 알린다', () =>
    expect(found('G01 Z-3.\nG41', 'G01 Z-2.5\nG41')).toMatch(/미절삭.*포켓 바닥.*0\.50? mm/));
  it('외곽을 깊게 깎으면 그 줄을 알린다', () =>
    expect(found('G01 Z-4. F100', 'G01 Z-5. F100')).toMatch(/과절삭 – \d+행.*외곽 바닥/));
  it('구멍 위치가 0.5mm 어긋나면 알린다', () =>
    expect(found(/X30\. Y30\. S1000 M03\nG43 Z20\. H03/, 'X30.5 Y30. S1000 M03\nG43 Z20. H03')).toMatch(/구멍.*위치/));
  it('구멍이 관통하지 않으면 알린다', () => expect(found('Z-25.', 'Z-18.')).toMatch(/관통/));
  it('포켓을 빼먹으면 관계없는 줄 대신 가공하지 않았다고 한 번만 알린다', () => {
    const text = found(/X30\. Y30\.\nG01 Z-3\.[^]*G40 X30\.\n/, '');
    expect(text).toMatch(/^미절삭 – 포켓 X.*가공하지 않았습니다$/);
  });
  it('구멍이 빠지면 알린다', () => expect(found(/G83.*\n/, '')).toMatch(/구멍/));
  it('주축이 멈춘 채 깎으면 알린다', () =>
    expect(found('X-10. Y-10. S1000 M03', 'X-10. Y-10. S1000')).toMatch(/2\d행.*주축/));
  it('공구 길이 보정이 없거나 번호가 다르면 알린다', () => {
    expect(found('G43 Z20. H05', 'Z20.')).toMatch(/G43 H05/);
    expect(found('G43 Z20. H05', 'G43 Z20. H03')).toMatch(/H03.*H05/);
  });
  it('보정 번호가 없으면 알린다', () => expect(found('G41 X5. D05', 'G41 X5.')).toMatch(/D05/));
  it('소수점이 빠지면 묶어서 알리고, 0은 그냥 둔다', () => {
    const text = found('Y50.\nX10. Y55.', 'Y50\nX10 Y55');
    expect(text).toContain(`2개 줄에 소수점이 없습니다 (${lineOf('Y50.')}, ${lineOf('Y50.') + 1}행)`);
    expect(messages(program, OWN.replaceAll('Z0.', 'Z0'))).toBe('');
  });
  it('잘못 쓴 글자를 알린다', () => expect(found('G00 Z20.\nX30.', 'GOO Z20.\nX30.')).toContain('읽을 수 없는 글자'));
  it('급속으로 소재에 들어가면 충돌', () => expect(found('G01 Z-3.\nG41', 'G00 Z-3.\nG41')).toMatch(/충돌/));
  it('T와 M06을 다른 줄에 써도 읽는다', () => expect(messages(program, OWN.replace('T05 M06', 'T05\nM06'))).toBe(''));
});

const NUMBERS = presets.map((_, i) => i + 1);
const n4 = (v: number) => {
  const s = String(Math.round(v * 1e4) / 1e4);
  return s.includes('.') ? s : `${s}.`;
};
const signedArea = (prims: Prim[]) => polyArea(samplePrims(prims, 2));
const gapTo = (q: Point, a: Point, b: Point) => {
  const d = [b[0] - a[0], b[1] - a[1]],
    l2 = d[0] ** 2 + d[1] ** 2 || 1,
    u = Math.max(0, Math.min(1, ((q[0] - a[0]) * d[0] + (q[1] - a[1]) * d[1]) / l2));
  return Math.hypot(q[0] - a[0] - d[0] * u, q[1] - a[1] - d[1] * u);
};
// 도면 좌표를 그대로 따라가는 보정 프로그램
function contour(prims: Prim[], depth: number, inside: boolean, from: Point): string[] {
  const at = ([x, y]: Point) => `X${n4(x)} Y${n4(y)}`;
  const side = signedArea(prims) > 0 === inside ? 'G41' : 'G42';
  const moves = prims.flatMap((p) => {
    if (p[0] === 'L') return [`G01 ${at(p[2])}`];
    if (p[0] === 'A') return [`G0${p[4] > 0 ? 3 : 2} ${at(p[3])} I${n4(p[1][0] - p[2][0])} J${n4(p[1][1] - p[2][1])}`];
    return [...samplePrims([p], 1).slice(1), pEnd(p)].map((q) => `G01 ${at(q)}`);
  });
  return [
    'G00 Z20.',
    at(from),
    `G01 Z-${n4(depth)} F100`,
    `${side} G01 ${at(pStart(prims[0]))} D05`,
    ...moves,
    'G00 Z20.',
    'G40 G00 X-20. Y-20.',
  ];
}

describe('공개도면', () => {
  it.each(NUMBERS)('%i번의 정답은 검사에 걸리는 것이 없다', (no) => {
    const project = (presets as unknown as MillingProject[])[no - 1];
    const program = open(project);
    expect(messages(program, program.text)).toBe('');
  });

  // 형상마다 보정 경로를 만들어, 바른 코드를 틀렸다고 하지 않는지 본다
  it.each(NUMBERS)('%i번의 외곽을 G41·G42로 따라가도 과절삭이 없다', (no) => {
    const project = (presets as unknown as MillingProject[])[no - 1],
      program = open(project),
      tool = ['T05 M06', 'G90 G54 G00 X-20. Y-20. S1000 M03', 'G43 Z20. H05'];
    const polys = outerLoops(project.outer).map((prims) => samplePrims(prims, 2)),
      free = (q: Point) =>
        polys.every(
          (poly) => !pointInPoly(...q, poly) && poly.every((v, k) => gapTo(q, v, poly[(k + 1) % poly.length]) > 5.2),
        );
    const own = outerLoops(project.outer).flatMap((prims) => {
      // 직선의 가운데로 들어가기 시작한다. 옆에서 똑바로 다가갈 자리가 있어야 한다
      const turn = signedArea(prims) > 0 ? 1 : -1;
      for (const [k, p] of prims.entries()) {
        if (p[0] !== 'L') continue;
        const [, a, b] = p,
          len = Math.hypot(b[0] - a[0], b[1] - a[1]),
          mid: Point = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2],
          at = (d: number): Point => [
            mid[0] + ((b[1] - a[1]) / len) * d * turn,
            mid[1] - ((b[0] - a[0]) / len) * d * turn,
          ];
        if (len > 1 && [5.3, 7, 9, 11].every((d) => free(at(d))))
          return contour(
            [L(mid, b), ...prims.slice(k + 1), ...prims.slice(0, k), L(a, mid)],
            project.outer!.depth,
            false,
            at(11),
          );
      }
      return [];
    });
    expect(own.length).toBeGreaterThan(0);
    const text = [...program.lines.filter((l) => !/^(%|M30)/.test(l.trim())), ...tool, ...own].join('\n');
    const { check, parsed } = checkWritten(program, text);
    expect(parsed.warn).toEqual([]);
    expect(check.walls.filter((w) => w.kind === 'over')).toEqual([]);
  });
});
