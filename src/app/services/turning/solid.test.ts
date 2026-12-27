import { RED } from '../milling/gl-view';
import { revolve } from './solid';
import { makeStock, stockFill } from './stock';

it('반지름대로 돌리고, 정답과 다른 구간만 빨갛게 칠한다', () => {
  const stock = makeStock(-10, 0, 1);
  stockFill(stock, -10, -5, 20);
  stockFill(stock, -4, 0, 8);
  const { NX, pos, nrm, col } = revolve(stock, [{ kind: 'over', from: -2, to: -1, z: -2, actual: 16, wanted: 17 }]),
    // 끝을 막는 줄이 앞에 하나 있다
    at = (z: number) => (z + 10 + 1) * NX * 3,
    red = new Float32Array(RED);
  expect(pos.slice(at(-8), at(-8) + 3)).toEqual(new Float32Array([-8, 20, 0]));
  expect(pos.slice(at(-3), at(-3) + 3)).toEqual(new Float32Array([-3, 8, 0]));
  // 가는 쪽을 보는 단의 벽
  expect(nrm[at(-5)]).toBeGreaterThan(0.9);
  expect(col.slice(at(-2), at(-2) + 3)).toEqual(red);
  expect(col.slice(at(-8), at(-8) + 3)).not.toEqual(red);
});
