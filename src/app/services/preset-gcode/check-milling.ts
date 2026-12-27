import type { MillingProject } from '@/app/models/milling-project';
import presets from '@/app/models/milling-presets.json';
import { buildMilling, millingTool } from '../milling/build';
import { DEF_SET, mergeSet } from '../milling/settings';
import saved from './milling.json';
import { openMilling } from './saved-milling';
import textbook from './textbook-milling.json';

// 한 도면에 2초쯤 걸린다. 파일을 나누어 vitest가 동시에 돌리게 한다
export function checkMilling(from: number, to: number) {
  const numbers = Array.from({ length: to - from + 1 }, (_, i) => from + i);
  it.each(numbers)('밀링 공개도면 %i번의 G코드는 기존 HTML과 같고 충돌·과절삭이 없다', (no) => {
    const project = (presets as unknown as MillingProject[])[no - 1];
    const build = buildMilling(project, structuredClone(DEF_SET));
    if (!build.ok) throw new Error(build.errors.join());
    expect(build.program.text.split('\n')).toEqual(textbook[no - 1]);
    expect(build.program.check).toMatchObject({ rapid: 0, walls: [], floors: [] });
    // 미리 만들어 둔 정답으로 연다. 줄은 다르지만 깎은 결과와 공구 순서는 같다
    const opened = openMilling(project, mergeSet(null));
    if (!opened.ok) throw new Error(opened.errors.join());
    const { program } = opened,
      { blocks, paths, warn } = build.program;
    expect(program.text.split('\n')).toEqual(saved[no - 1]);
    expect(program.check).toMatchObject({ rapid: 0, walls: [], floors: [] });
    expect({ paths: program.paths, warn: program.warn }).toEqual({ paths, warn });
    expect(program.blocks.map(({ tool, name, desc }) => [tool, name, desc])).toEqual(
      blocks.map(({ tool, name, desc }) => [tool, name, desc]),
    );
    for (const { tool, start } of program.blocks) expect(millingTool(program.lines[start])).toBe(tool);
    // 작업자(Worker)에서 화면으로 보낼 수 있어야 한다
    expect(() => structuredClone(opened)).not.toThrow();
  });
}
