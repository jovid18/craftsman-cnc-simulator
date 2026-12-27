import { checkWritten, editMilling } from './milling/build';
import { makeMillingAnswer } from './milling/make-answer';
import { readMillingDrawing } from './milling/read-drawing';
import { openMilling } from './preset-gcode/saved-milling';
import { readTurningDrawing } from './turning/read-drawing';

// 오래 걸리는 계산. 화면이 멈추지 않게 작업자(Worker)에서 돌린다
export const tasks = {
  buildMilling: openMilling,
  editMilling,
  checkMilling: checkWritten,
  makeMillingAnswer,
  readMilling: readMillingDrawing,
  readTurning: readTurningDrawing,
};
export type Tasks = typeof tasks;
