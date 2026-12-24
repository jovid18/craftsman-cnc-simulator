import type { MillingProject, MillingSettings } from '@/app/models/milling-project';
import { buildMilling, type MillingBuild } from './milling/build';
import { readMillingDrawing } from './milling/read-drawing';
import { readTurningDrawing } from './turning/read-drawing';

let last: { key: string; build: MillingBuild } | null = null;

// 밀링은 도면을 읽을 때도 G코드까지 만들어 본다. 같은 형상을 두 번 계산하지 않는다
function buildOnce(project: MillingProject, settings: MillingSettings): MillingBuild {
  const key = JSON.stringify([project, settings]);
  if (last?.key !== key) last = { key, build: buildMilling(project, settings) };
  return last.build;
}

// 오래 걸리는 계산. 화면이 멈추지 않게 작업자(Worker)에서 돌린다
export const tasks = {
  buildMilling: buildOnce,
  readMilling: (request: Parameters<typeof readMillingDrawing>[0], settings: MillingSettings) =>
    readMillingDrawing(request, settings, buildOnce),
  readTurning: readTurningDrawing,
};
export type Tasks = typeof tasks;
