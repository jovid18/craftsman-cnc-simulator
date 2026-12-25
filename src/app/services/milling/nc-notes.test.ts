// @vitest-environment node
import type { MillingProject } from '@/app/models/milling-project';
import presets from '@/app/models/milling-presets.json';
import { toolBlocks } from '../simulation';
import { buildMilling, editMilling, type MillingProgram, millingTool } from './build';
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

describe('가공 시간', () => {
  it('절삭은 이송 속도로, 진행 위치는 초로 센다', () => {
    const m = program.parsed.mot.find((q) => q.type === 'feed')!;
    expect(m.dur).toBeCloseTo((m.len / m.feed) * 60, 6);
    const sim = new MillingSimulation(program);
    sim.end();
    expect(sim.progress).toBeCloseTo(sim.total, 6);
    sim.seek(sim.total / 2);
    expect(sim.progress).toBeLessThanOrEqual(sim.total / 2 + 1e-6);
  });

  it('주축과 절삭유는 M코드를 따른다', () => {
    const cut = program.parsed.mot.find((q) => q.type === 'arc')!;
    expect(cut).toMatchObject({ rpm: 1000, feed: 100, coolant: true });
  });
});

describe('직접 고친 G코드', () => {
  it('고치지 않은 글이면 검사 결과가 같다', () => {
    const same = editMilling(program, program.lines.join('\n'));
    expect(same.check).toEqual(program.check);
    expect(same.blocks.map((b) => [b.tool, b.start])).toEqual(program.blocks.map((b) => [b.tool, b.start]));
  });

  it('더 깊이 내려가게 고치면 과절삭을 알린다', () => {
    const line = program.lines.find((l) => l.trim().startsWith('G1 Z-'))!;
    const edited = editMilling(program, program.lines.join('\n').replaceAll(line, 'G1 Z-9.0 F100.0'));
    expect(edited.check.over).toBeGreaterThan(0);
  });

  it('이송 속도를 지우면 알린다', () => {
    const edited = editMilling(program, program.lines.join('\n').replace(/ F[\d.]+/g, ''));
    expect(edited.parsed.warn.join()).toContain('이송 속도(F)가 없습니다');
  });
});

it('공구를 바꾸는 줄로 프로그램을 나눈다', () => {
  expect(toolBlocks(['%', 'T01 M06', 'G1', 'T03 M06', '%'], millingTool)).toEqual([
    { tool: 1, start: 1, end: 2 },
    { tool: 3, start: 3, end: 4 },
  ]);
});
