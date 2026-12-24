import {
  addShoulder,
  addStep,
  blankProject,
  chuckSegments,
  defaultSettings,
  editSegment,
  joinPrograms,
  lineSegment,
  lockChuckEnd,
  parseProject,
  programNumber,
  restoreProject,
  toCell,
} from './project';

it('쓰는 중인 글자는 그대로 두고 숫자로 끝난 것만 숫자로 바꾼다', () => {
  expect(['-', '3.', '', '-12.5', '7'].map(toCell)).toEqual(['-', '3.', '', -12.5, 7]);
});

describe('editSegment', () => {
  const s = defaultSettings();

  it('원호로 바꾸면 모서리를 비우고 반지름을 채운다', () => {
    expect(editSegment(lineSegment(20, -5, 'C', 1), 't', 'G03', s)).toMatchObject({ ct: '', cv: '', r: s.noteR });
  });

  it('모서리를 고르면 주서 크기를 채우고, 없애면 비운다', () => {
    const chamfer = editSegment(lineSegment(20, -5), 'ct', 'C', { ...s, noteC: 2 });
    expect(chamfer.cv).toBe(2);
    expect(editSegment(chamfer, 'ct', '', s).cv).toBe('');
  });
});

it('1차 바깥지름의 끝은 Z-40으로 고정한다', () => {
  const segs = chuckSegments(49, 'R', 1);
  expect(lockChuckEnd([segs[0], { ...segs[1], z: -10 }])[1].z).toBe(-40);
});

it('단을 붙이면 벽과 바깥지름이 이어진다', () => {
  const once = addStep([], 20, 15, 'C', 1),
    twice = addStep(once, 30, 10, '', 0);
  expect(twice.map((p) => [p.x, p.z])).toEqual([
    [20, 0],
    [20, -15],
    [30, -15],
    [30, -25],
  ]);
  expect(twice[0]).toMatchObject({ ct: 'C', cv: 1 });
});

it('척킹부 어깨는 1차 바깥지름까지 올라간다', () => {
  const prj = blankProject();
  prj.op2.segs = addStep([], 20, 60, '', 0);
  expect(addShoulder(prj).at(-1)).toMatchObject({ x: 49, z: -60, ct: 'C' });
});

it('프로그램 번호는 O와 숫자 4자리다', () => {
  expect([programNumber('O12'), programNumber(''), programNumber(2233)]).toEqual(['O0012', 'O0000', 'O2233']);
});

it('연속 프로그램은 1차 번호를 바꾸고 2차의 머리줄을 뺀다', () => {
  expect(joinPrograms('%\nO2233\nT0100\nM00\n%', '%\nO1234\nT0100\nM30\n%', '3000')).toBe(
    ['%', 'O3000', 'T0100', 'M00', '(2차 가공 - 소재를 돌려 물린 후)', 'T0100', 'M30', '%'].join('\n'),
  );
});

describe('저장한 작업', () => {
  it('옛 단면 시작점 Z5를 Z4로 고쳐 되살린다', () => {
    const saved = blankProject();
    saved.s.faceZ = 5;
    expect(restoreProject(saved)?.s.faceZ).toBe(4);
    expect(restoreProject(null)).toBeNull();
  });

  it('좌표가 없는 파일은 받지 않는다', () => {
    expect(() => parseProject('{"a":1}')).toThrow('좌표 데이터 형식이 아닙니다');
    expect(parseProject('{"op2":{"segs":[{"x":10,"z":0}]}}').op2.segs[0]).toEqual(lineSegment(10, 0));
  });
});
