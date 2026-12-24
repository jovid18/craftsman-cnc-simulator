import type { MillingProject } from '@/app/models/milling-project';
import presets from '@/app/models/milling-presets.json';
import { buildMilling } from '../milling/build';
import { DEF_SET } from '../milling/settings';
import expected from './milling.json';

// 한 도면에 2초쯤 걸린다. 파일을 나누어 vitest가 동시에 돌리게 한다
export function checkMilling(from: number, to: number) {
  const numbers = Array.from({ length: to - from + 1 }, (_, i) => from + i);
  it.each(numbers)('밀링 공개도면 %i번의 G코드는 기존 HTML과 같고 충돌·과절삭이 없다', (no) => {
    const build = buildMilling((presets as unknown as MillingProject[])[no - 1], structuredClone(DEF_SET));
    if (!build.ok) throw new Error(build.errors.join());
    expect(build.program.text.split('\n')).toEqual(expected[no - 1]);
    expect(build.program.check).toMatchObject({ rapid: 0, over: 0 });
    // 작업자(Worker)에서 화면으로 보낼 수 있어야 한다
    expect(() => structuredClone(build)).not.toThrow();
  });
}
