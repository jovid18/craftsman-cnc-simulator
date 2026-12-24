// @vitest-environment node
import presets from '@/app/models/turning-presets.json';
import type { TurningProjectInput } from '@/app/models/turning-project';
import { generate } from '../turning/gcode';
import { normalizeProject } from '../turning/project';
import { TurningSimulation } from '../turning/simulation';
import expected from './turning.json';

it.each(expected.map((e, i) => [i + 1, e] as const))(
  '선반 공개도면 %i번의 G코드·안내·가공 시간은 기존 HTML과 같다',
  (no, { op1, op2, msgs, sims }) => {
    const prj = normalizeProject((presets as unknown as TurningProjectInput[])[no - 1]);
    const r = generate(prj);
    const code = { 1: r.op1.map(([c]) => c), 2: r.op2.map(([c]) => c) };
    expect(code[1]).toEqual(op1);
    expect(code[2]).toEqual(op2);
    expect(r.msgs).toEqual(msgs);
    for (const op of [1, 2] as const) {
      const sim = new TurningSimulation(prj, op, { 1: code[1].join('\n'), 2: code[2].join('\n') });
      sim.end();
      expect(sim.motions).toHaveLength(sims[op - 1].n);
      expect(sim.total).toBeCloseTo(sims[op - 1].total, 3);
      expect(sim.hits).toEqual([]);
    }
  },
);
