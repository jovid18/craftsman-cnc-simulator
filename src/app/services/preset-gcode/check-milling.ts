import type { MillingProject } from '@/app/models/milling-project';
import presets from '@/app/models/milling-presets.json';
import { buildMilling } from '../milling/build';
import { DEF_SET, mergeSet } from '../milling/settings';
import expected from './milling.json';
import { openMilling, savedMilling } from './saved-milling';

// 한 도면에 2초쯤 걸린다. 파일을 나누어 vitest가 동시에 돌리게 한다
export function checkMilling(from: number, to: number) {
  const numbers = Array.from({ length: to - from + 1 }, (_, i) => from + i);
  it.each(numbers)('밀링 공개도면 %i번의 G코드는 기존 HTML과 같고 충돌·과절삭이 없다', (no) => {
    const project = (presets as unknown as MillingProject[])[no - 1];
    const build = buildMilling(project, structuredClone(DEF_SET));
    if (!build.ok) throw new Error(build.errors.join());
    expect(build.program.text.split('\n')).toEqual(expected[no - 1]);
    expect(build.program.check).toMatchObject({ rapid: 0, walls: [], floors: [] });
    // 미리 만들어 둔 것으로 열어도 결과가 같다
    expect(savedMilling(project, mergeSet(null))).toBeDefined();
    expect(openMilling(project, mergeSet(null))).toEqual(build);
    // 작업자(Worker)에서 화면으로 보낼 수 있어야 한다
    expect(() => structuredClone(build)).not.toThrow();
  });
}
