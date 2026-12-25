import { useEffect, useMemo, useState } from 'react';
import { useDrawing } from '@/app/hooks/use-drawing';
import { loadJson, saveJson } from '@/app/libs/browser';
import { runTask } from '@/app/libs/worker';
import presets from '@/app/models/turning-presets.json';
import type { Operation, TurningProject, TurningProjectInput } from '@/app/models/turning-project';
import { generate, type GeneratedPrograms, type NcLine } from '@/app/services/turning/gcode';
import { blankProject, normalizeProject, parseProject, restoreProject } from '@/app/services/turning/project';
import { wrongTurningDrawing } from '@/app/services/turning/read-drawing';
import type { ProgramTexts } from '@/app/services/turning/simulation';

export const TURNING_PRESETS = (presets as unknown as TurningProjectInput[]).map((p, i) =>
  normalizeProject({ ...p, no: i + 1 }),
);

const WORK_KEY = 'cncLathePrj';

interface Work {
  project: TurningProject;
  title: string;
  /** 형상 표나 조건을 직접 고쳤다 */
  touched: boolean;
  /** 직접 고친 G코드. null이면 형상에서 만든 것을 쓴다 */
  edits: Record<Operation, string | null>;
  notice: { level: 'ok' | 'err'; text: string } | null;
}
const newWork = (project: TurningProject, next: Partial<Work> = {}): Work => ({
  project,
  title: '',
  touched: false,
  edits: { 1: null, 2: null },
  notice: null,
  ...next,
});

const notesOf = ({ op1, op2 }: GeneratedPrograms, edits: Work['edits']): Record<Operation, string[] | null> => ({
  1: edits[1] == null ? op1.map(([, note]) => note) : null,
  2: edits[2] == null ? op2.map(([, note]) => note) : null,
});

export function useTurning() {
  const [work, setWork] = useState(() => newWork(restoreProject(loadJson(WORK_KEY)) ?? blankProject()));
  const { project, edits } = work;

  const drawing = useDrawing<TurningProject>({
    readDrawing: (request) => runTask('readTurning', request),
    wrongDrawing: wrongTurningDrawing,
    onRead: (next) => setWork((w) => newWork(next ?? blankProject(), { title: w.title })),
  });

  useEffect(() => saveJson(WORK_KEY, drawing.hold ? null : project), [project, drawing.hold]);

  const generated = useMemo(() => generate(project), [project]);
  const texts = useMemo<ProgramTexts>(() => {
    const code = (lines: NcLine[]) => lines.map(([line]) => line).join('\n');
    return { 1: edits[1] ?? code(generated.op1), 2: edits[2] ?? code(generated.op2) };
  }, [generated, edits]);

  const openPreset = (no: number) => {
    drawing.close();
    setWork(newWork(TURNING_PRESETS[no - 1]));
  };

  const openFile = async (file: File): Promise<'drawing' | 'shape'> => {
    const title = file.name;
    setWork(newWork(blankProject(), { title }));
    if (/\.pdf$/i.test(title) || file.type === 'application/pdf') {
      void drawing.openPdfFile(file);
      return 'drawing';
    }
    if (file.type.startsWith('image/')) {
      drawing.openImage(file);
      return 'drawing';
    }
    drawing.close();
    try {
      setWork(newWork(parseProject(await file.text()), { title }));
      return 'shape';
    } catch (e) {
      const text = `파일을 읽지 못했습니다: ${e instanceof Error ? e.message : e}`;
      setWork(newWork(blankProject(), { title, notice: { level: 'err', text } }));
      return 'drawing';
    }
  };

  return {
    ...work,
    drawing,
    texts,
    /** 줄마다의 설명. 직접 고친 프로그램에는 없다 */
    notes: notesOf(generated, edits),
    messages: generated.msgs,
    geometry: generated.geo,
    /** 새로 열면 사라지는, 사람이 직접 고친 내용이 있다 */
    dirty: work.touched || edits[1] != null || edits[2] != null,
    openPreset,
    openFile,
    changeProject: (next: TurningProject) => setWork((w) => ({ ...w, project: next, touched: true })),
    editProgram: (op: Operation, text: string | null) => setWork((w) => ({ ...w, edits: { ...w.edits, [op]: text } })),
    // 확인하지 않은 도면을 닫으면 그 형상도 버린다
    close: () => {
      if (drawing.hold) setWork(newWork(blankProject()));
      else setWork((w) => ({ ...w, title: '', notice: null }));
      drawing.close();
    },
  };
}
export type Turning = ReturnType<typeof useTurning>;
