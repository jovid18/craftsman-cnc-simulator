import type { ReadLabel } from '@/app/models/drawing';
import { addFix, describeReadError, findLabel, normalizeReading } from './read-result';

const label = (next: Partial<ReadLabel> = {}): ReadLabel => ({ s: '35', x: 100, y: 50, w: 20, h: 8, a: 0, ...next });

describe('normalizeReading', () => {
  it.each([
    ['ø8', '∅8'],
    [' r 6 ', 'R6'],
    ['2-r7', '2-R7'],
    ['m28x1,5', 'M28X1.5'],
    ['45도', '45°'],
  ])('%s → %s', (input, output) => expect(normalizeReading(input)).toBe(output));
});

describe('addFix', () => {
  it('같은 자리를 다시 고치면 앞의 것을 바꾼다', () => {
    const once = addFix([], label(), '36');
    expect(addFix(once, label(), '37')).toEqual([{ x: 100, y: 50, s: '37', a: 0, add: false }]);
  });

  it('못 읽은 자리에는 새 숫자를 각도와 함께 넣는다', () => {
    expect(addFix([], { x: 1, y: 2, add: true }, 'r5', -90)).toEqual([{ x: 1, y: 2, s: 'R5', a: -90, add: true }]);
  });

  it('원래 자리가 따로 있는 글자는 그 자리로 고친다', () => {
    expect(addFix([], label({ key: { x: 7, y: 8 } }), '1')[0]).toMatchObject({ x: 7, y: 8 });
  });
});

describe('findLabel', () => {
  it('겹치면 가장 가까운 글자, 없으면 null', () => {
    const near = label({ x: 104 });
    expect(findLabel([label({ x: 95 }), near], 103, 50)).toBe(near);
    expect(findLabel([near], 300, 50)).toBeNull();
  });

  it('세로 글자는 돌려서 찾는다', () => {
    const vertical = label({ a: -90 });
    expect(findLabel([vertical], 100, 59)).toBe(vertical);
    expect(findLabel([vertical], 109, 50)).toBeNull();
  });
});

it('엔진 오류는 쉬운 말로 바꾸고, 안내 문장은 그대로 둔다', () => {
  expect(describeReadError(new TypeError('x is undefined'))).toContain('구조를 알아보지 못했습니다');
  expect(describeReadError(new Error('외형선이 없습니다'))).toBe('외형선이 없습니다');
});
