import type { MillingProject, MillingSettings } from '@/app/models/milling-project';
import presets from '@/app/models/milling-presets.json';
import { buildMilling, type MadeNc, type MillingBuild } from '../milling/build';
import { DEF_SET } from '../milling/settings';
import programs from './milling.json';
import summaries from './milling-summary.json';

const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

// 공개도면을 교재값 그대로 열었을 때의 G코드. 교재 방식에서 헛도는 시간을 줄여 두었다. 형상이나 설정이 하나라도 다르면 없다
export function savedMilling(project: MillingProject, settings: MillingSettings): MadeNc | undefined {
  if (!same(settings, DEF_SET)) return;
  const i = presets.findIndex((p) => same(p, project));
  if (i < 0) return;
  return {
    text: programs[i].join('\n'),
    lines: programs[i].slice(0, -1),
    ...(summaries as unknown as Pick<MadeNc, 'blocks' | 'warn' | 'paths'>[])[i],
  };
}

// 공개도면은 미리 만들어 둔 G코드로 바로 연다
export const openMilling = (project: MillingProject, settings: MillingSettings): MillingBuild =>
  buildMilling(project, settings, savedMilling(project, settings));
