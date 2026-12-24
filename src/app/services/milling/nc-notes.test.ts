// @vitest-environment node
import type { MillingProject } from '@/app/models/milling-project';
import presets from '@/app/models/milling-presets.json';
import { buildMilling, type MillingProgram } from './build';
import { describeProgram, explainLines } from './nc-notes';
import { DEF_SET } from './settings';
import { MillingSimulation } from './simulation';

let program: MillingProgram;
beforeAll(() => {
  const build = buildMilling(presets[28] as unknown as MillingProject, DEF_SET);
  if (!build.ok) throw new Error(build.errors.join());
  program = build.program;
});

const explain = (...lines: string[]) => explainLines({ lines, settings: DEF_SET });

describe('줄 설명', () => {
  it('모든 줄에 빈 값 없는 설명이 붙는다', () => {
    const notes = explainLines(program);
    expect(notes).toHaveLength(program.lines.length);
    for (const note of notes) expect(note).not.toMatch(/undefined|NaN|^$/);
  });

  it('이어지는 줄은 앞줄의 G코드를 따른다', () => {
    expect(explain('G1 X10.0', 'Y5.0', 'G3 X1.0 Y2.0 R3.0')).toEqual([
      '직선 절삭 → X10.0',
      '직선 절삭 → Y5.0',
      '원호 절삭 (반시계 방향) → X1.0 Y2.0, 반지름 3.0',
    ]);
  });

  it('고정 사이클 뒤의 좌표는 같은 구멍 가공의 반복이다', () => {
    const notes = explain('G98 G81 Z-3.0 R10.0 F100.0', 'X20.0 Y20.0', 'G80', 'X5.0');
    expect(notes[1]).toBe('X20.0 Y20.0(으)로 옮겨 같은 사이클 반복');
    expect(notes[3]).toBe('급속 이동 → X5.0');
  });

  it('공구 교환은 공구 이름을 알려 준다', () => {
    expect(explain('T03 M06')).toEqual(['T03 드릴 Ø8(으)로 공구 교환']);
  });
});

it('프로그램 구성에 드릴 깊이의 끝각 보정이 나온다', () => {
  expect(describeProgram(program).join('\n')).toContain('Z-32.403');
});

describe('밀링 시뮬레이션', () => {
  it('한 줄 앞으로 갔다가 뒤로 오면 같은 줄이다', () => {
    const sim = new MillingSimulation(program);
    expect(sim.line).toBeNull();
    sim.seekLine(program.blocks[1].end);
    const line = sim.line!;
    sim.stepForward();
    expect(sim.line).toBeGreaterThan(line);
    sim.stepBack();
    expect(sim.line).toBe(line);
  });

  it('조금씩 재생한 소재와 끝으로 바로 간 소재가 같다', () => {
    const played = new MillingSimulation(program),
      jumped = new MillingSimulation(program);
    while (played.advance(500));
    jumped.end();
    expect(played.finished && jumped.finished).toBe(true);
    const gap = played.stock.h.reduce((m, v, i) => Math.max(m, Math.abs(v - jumped.stock.h[i])), 0);
    expect(gap).toBeLessThan(0.01);
  });

  it('공구별로 보기는 그 공구를 끼운 위치로 간다', () => {
    const sim = new MillingSimulation(program);
    sim.seekTool(5);
    expect(sim.tool?.no).toBe(5);
  });
});
