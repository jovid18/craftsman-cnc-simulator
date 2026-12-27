import { calledTools, clashes, makingTools } from './tool-list';

it('G코드가 부르는 공구를 번호로 모은다', () => {
  expect(calledTools({ 1: 'T05 M06\nG43 H05\nT5M06\n(T09 예비)\nT1 M06 ; T08', 2: '' })).toEqual([1, 5]);
  expect(calledTools({ 1: 'G28 U0. W0. T0100\nT0101', 2: 'T0303\nT1200' })).toEqual([1, 3, 12]);
});
it('겹친 번호를 찾는다', () => expect(clashes([1, 5, 3, 5, 5].map((no) => ({ no, kind: 'fin' })))).toEqual([5]));
it('정답을 만들 때 쓰지 않는 공구를 더해도 만드는 공구는 그대로다', () => {
  const kinds = [
      { kind: 'fin', name: '엔드밀', makes: true },
      { kind: 'tap', name: '탭' },
    ],
    end = { no: 5, kind: 'fin', d: 10 };
  expect(makingTools([end, { no: 7, kind: 'fin', d: 6 }, { no: 8, kind: 'tap', d: 8 }], kinds)).toEqual([end]);
});
