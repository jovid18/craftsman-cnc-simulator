import presets from '@/app/models/turning-presets.json';
import type { TurningProjectInput } from '@/app/models/turning-project';
import { generate } from './gcode';
import { normalizeProject } from './project';
import { TurningSimulation } from './simulation';

const project = normalizeProject(presets[0] as unknown as TurningProjectInput);
const { op1, op2 } = generate(project);
const texts = { 1: op1.map(([c]) => c).join('\n'), 2: op2.map(([c]) => c).join('\n') };
const play = (sim: TurningSimulation) => {
  while (sim.advance(5));
};

it('M00에서 멈추고, 끄면 끝까지 간다', () => {
  const sim = new TurningSimulation(project, 1, texts);
  play(sim);
  expect(sim.lines[sim.line!]).toBe('M00');
  expect(sim.finished).toBe(false);
  sim.reset();
  sim.stopAtM00 = false;
  play(sim);
  expect(sim.finished).toBe(true);
});

it('G70이 앞줄을 다시 실행해도 한 줄씩 끝까지 나아간다', () => {
  const sim = new TurningSimulation(project, 2, texts);
  let steps = 0,
    before = -1,
    goesBack = false;
  while (!sim.finished && steps++ < 500) {
    const line = sim.line ?? -1;
    goesBack ||= line < before;
    before = line;
    if (sim.stepForward()) play(sim);
  }
  expect(sim.finished).toBe(true);
  expect(goesBack).toBe(true);
});

it('한 줄 뒤로 가면 앞 동작의 줄이다', () => {
  const sim = new TurningSimulation(project, 1, texts);
  sim.seekLine(10);
  sim.stepBack();
  expect(sim.line).toBeLessThan(10);
});

it('2차는 1차를 깎은 소재에서 시작한다', () => {
  const sim = new TurningSimulation(project, 2, texts);
  const chuckEnd = Math.round((-project.s.partL + 10 - sim.stock.zmin) / sim.stock.dz);
  expect(sim.stock.r[chuckEnd]).toBeCloseTo(24.5, 1);
});

it('급속 이송으로 소재에 부딪히면 알린다', () => {
  const sim = new TurningSimulation(project, 1, { ...texts, 1: 'T0101\nG96 S180 M03\nG00 X20. Z-20.' });
  sim.end();
  expect(sim.hits).not.toHaveLength(0);
});
