import type { MillingProject } from '@/app/models/milling-project';
import presets from '@/app/models/milling-presets.json';
import {
  addTool,
  canAddTool,
  checkSettings,
  checkStock,
  countChanged,
  isChanged,
  withSetting,
  withStock,
} from './setting-rules';
import { DEF_SET } from './settings';

const project = presets[0] as unknown as MillingProject;

it('교재값은 바뀐 칸이 없고 오류도 없다', () => {
  expect(countChanged(DEF_SET)).toBe(0);
  expect(checkSettings(DEF_SET)).toEqual([]);
});

it('한 칸을 고치면 그 칸만 바뀌고 원래 설정은 그대로다', () => {
  const next = withSetting(DEF_SET, 't3.depth', 25);
  expect(next.t3.depth).toBe(25);
  expect(DEF_SET.t3.depth).toBe(30);
  expect(isChanged(next, 't3.depth')).toBe(true);
  expect(countChanged(next)).toBe(1);
});

describe('checkSettings', () => {
  it.each([
    ['t3.no', 1, '공구 번호가 겹칩니다'],
    ['t5.d', 0, '엔드밀 직경: 0보다 커야'],
    ['pitch', 120, '피치(%)는 100 이하'],
    ['order', '1,9', '가공 순서에 없는 공구 번호: 9'],
    ['stepDown', 0, 'Z 절입량 값 확인'],
  ])('%s = %s 이면 알린다', (path, value, message) => {
    expect(checkSettings(withSetting(DEF_SET, path, value)).join()).toContain(message);
  });

  it('쓰지 않는 공구의 번호는 겹쳐도 된다', () => {
    const next = withSetting(withSetting(DEF_SET, 't1.use', false), 't3.no', 1);
    expect(checkSettings(next)).toEqual([]);
  });
});

it('추가 공구는 빈 번호를 받고, 정삭 엔드밀은 하나만 넣을 수 있다', () => {
  const next = addTool(DEF_SET, 'fin');
  expect(next.extra[0]).toMatchObject({ type: 'fin', no: 6, use: true });
  expect(canAddTool(next, 'fin')).toBe(false);
  expect(canAddTool(next, 'tap')).toBe(true);
});

describe('공작물 크기', () => {
  it('형상보다 작거나 가공 깊이보다 얇으면 알린다', () => {
    expect(checkStock(project, project.stock)).toEqual([]);
    expect(checkStock(project, { w: 40, h: 69, t: 21 }).join()).toContain('밖으로 나갑니다');
    expect(checkStock(project, { w: 70, h: 69, t: 3 }).join()).toContain('가공 깊이');
    expect(checkStock(project, { w: 0, h: 69, t: 21 }).join()).toContain('0보다 커야');
  });

  it('여러 번 바꿔도 처음 크기를 기억한다', () => {
    const twice = withStock(withStock(project, { w: 80, h: 80, t: 25 }), { w: 90, h: 90, t: 30 });
    expect(twice.stock).toMatchObject({ w: 90, h: 90, t: 30 });
    expect(twice.stockOrig).toMatchObject({ w: 70, h: 69, t: 21 });
  });
});
