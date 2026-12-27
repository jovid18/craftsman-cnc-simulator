import { defaultMillingJob, type MillingJob } from './grade';

// 채점 테스트에 쓰는, 손으로 쓴 G코드
export const JOB: MillingJob = { ...defaultMillingJob(), stock: { w: 60, h: 60, t: 20, top: 0 } };
export const HEAD = `%
O0001
G40 G49 G80 G17
T01 M06
G90 G54 G00 X30. Y30. S1000 M03
G43 Z20. H01 M08
G81 G99 Z-3. R3. F100
G80 G00 Z100. M09
T03 M06
G90 G54 G00 X30. Y30. S1000 M03
G43 Z20. H03 M08
G83 G99 Z-25. R3. Q3. F100
G80 G00 Z100. M09
T05 M06
G90 G54 G00 X-10. Y-10. S1000 M03
G43 Z20. H05 M08
G00 Z2.
G01 Z-4. F100
`;
export const TAIL = `G00 Z100. M09
M05
M30
%`;
// 외곽을 시계 방향으로 돈다
export const ANSWER = `${HEAD}G41 X5. D05
Y50.
X10. Y55.
X49.
G02 X55. Y49. R6.
G01 Y5.
X-10.
G40 Y-10.
${TAIL}`;
// 같은 모양을 반시계 방향으로 돈다
export const REVERSED = `${HEAD}G42 Y5. D05
X55.
Y49.
G03 X49. Y55. R6.
G01 X10.
X5. Y50.
Y-10.
G40 X-10.
${TAIL}`;
// 보정 없이 공구 중심의 좌표를 직접 쓴다. 두 번에 나눠 깎는다
export const CENTER = `${HEAD.replace('Z-4. F100', 'Z-2. F100')}${['-2.', '-4.']
  .map(
    (z) => `G01 Z${z}
X0. Y0.
Y52.071
X7.929 Y60.
X49.
G02 X60. Y49. R11.
G01 Y0.
X-10.
Y-10.
`,
  )
  .join('')}${TAIL}`;
