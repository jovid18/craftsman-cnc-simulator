import { useEffect, useMemo, useState } from 'react';
import { useDrawing } from '@/app/hooks/use-drawing';
import { loadJson, saveJson } from '@/app/libs/browser';
import { runTask } from '@/app/libs/worker';
import presets from '@/app/models/turning-presets.json';
import type { Operation, TurningProject, TurningProjectInput, TurningSettings } from '@/app/models/turning-project';
import { notesAfterEdit } from '@/app/services/edited-notes';
import { generate, type GeneratedPrograms, type NcLine } from '@/app/services/turning/gcode';
import {
  blankProject,
  normalizeProject,
  parseProject,
  restoreProject,
  sameConditions,
  withConditions,
} from '@/app/services/turning/project';
import { wrongTurningDrawing } from '@/app/services/turning/read-drawing';
import type { ProgramTexts } from '@/app/services/turning/simulation';
import type { SimulationInput } from './components/SimulationTab';

export const TURNING_PRESETS = (presets as unknown as TurningProjectInput[]).map((p, i) =>
  normalizeProject({ ...p, no: i + 1 }),
);

const WORK_KEY = 'cncLathePrj';
const EDITS_KEY = 'cncLatheEdits';
const CONDITIONS_KEY = 'cncLatheSet';
const WRITING_KEY = 'cncLatheWriting';
const OWN_KEY = 'cncLatheOwn';

type Saved = Pick<Practice, 'own' | 'revealed'>;
// 직접 쓴 내용은 공개도면마다 따로 남긴다. 번호가 없는 도면은 마지막 하나만 남긴다
const ownKey = ({ no }: TurningProject) => String(no ?? 'file');
const loadOwn = (project: TurningProject): Partial<Saved> =>
  loadJson<Record<string, Saved>>(OWN_KEY)?.[ownKey(project)] ?? {};

/** 직접 쓴 G코드와, [검사]를 눌렀을 때의 내용 */
interface Practice {
  own: ProgramTexts;
  /** 정답을 열어 보았다 */
  revealed: boolean;
  checked: SimulationInput | null;
}

interface Work extends Practice {
  project: TurningProject;
  title: string;
  /** 형상 표나 조건을 직접 고쳤다 */
  touched: boolean;
  /** 직접 고친 G코드. null이면 형상에서 만든 것을 쓴다 */
  edits: Record<Operation, string | null>;
  notice: { level: 'warn' | 'err'; text: string } | null;
}
const NO_EDITS: Work['edits'] = { 1: null, 2: null };
const NOTHING: Practice = { own: { 1: '', 2: '' }, revealed: false, checked: null };
const newWork = (project: TurningProject, next: Partial<Work> = {}): Work => ({
  project,
  title: '',
  touched: false,
  edits: NO_EDITS,
  notice: null,
  ...NOTHING,
  ...next,
});

function notesOf({ op1, op2 }: GeneratedPrograms, edits: Work['edits']): Record<Operation, string[]> {
  const notes = (made: NcLine[], edit: string | null) => {
    const own = made.map(([, note]) => note);
    if (edit == null) return own;
    return notesAfterEdit(
      made.map(([line]) => line),
      own,
      edit.split(/\r?\n/),
    );
  };
  return { 1: notes(op1, edits[1]), 2: notes(op2, edits[2]) };
}

export function useTurning() {
  const [work, setWork] = useState(() => {
    const project = restoreProject(loadJson(WORK_KEY));
    return project
      ? newWork(project, { edits: loadJson(EDITS_KEY) ?? NO_EDITS, ...loadOwn(project) })
      : newWork(blankProject());
  });
  // 조건을 따로 저장하기 전의 작업에는 조건이 형상과 함께 들어 있다
  const [conditions, setConditions] = useState(
    () => normalizeProject({ s: loadJson<TurningSettings>(CONDITIONS_KEY) ?? work.project.s }).s,
  );
  const [writing, setWriting] = useState(() => loadJson<boolean>(WRITING_KEY) ?? false);
  const { edits, own, revealed } = work;
  const written = own[1].trim() !== '' || own[2].trim() !== '';
  const project = useMemo(() => withConditions(work.project, conditions), [work.project, conditions]);

  const drawing = useDrawing<TurningProject>({
    readDrawing: (request) => runTask('readTurning', request),
    wrongDrawing: wrongTurningDrawing,
    onRead: (next) => setWork((w) => newWork(next ?? blankProject(), { title: w.title })),
  });

  useEffect(() => saveJson(WORK_KEY, drawing.hold ? null : project), [project, drawing.hold]);
  useEffect(() => saveJson(EDITS_KEY, edits[1] == null && edits[2] == null ? null : edits), [edits]);

  const key = ownKey(project);
  useEffect(() => {
    const { [key]: _, ...others } = loadJson<Record<string, Saved>>(OWN_KEY) ?? {};
    saveJson(OWN_KEY, written || revealed ? { ...others, [key]: { own, revealed } } : others);
  }, [key, own, written, revealed]);

  const generated = useMemo(() => generate(project), [project]);
  const texts = useMemo<ProgramTexts>(() => {
    const code = (lines: NcLine[]) => lines.map(([line]) => line).join('\n');
    return { 1: edits[1] ?? code(generated.op1), 2: edits[2] ?? code(generated.op2) };
  }, [generated, edits]);

  const notes = useMemo(() => notesOf(generated, edits), [generated, edits]);

  // 1차를 쓰지 않았으면 2차는 정답대로 깎은 소재로 본다
  const check = () => {
    const before = own[1].trim() ? own[1] : generated.op1.map(([line]) => line).join('\n'),
      ops = ([1, 2] as const).filter((op) => own[op].trim());
    const checked = { project, texts: own, notes: { 1: [], 2: [] }, geometry: generated.geo, before, ops };
    setWork((w) => ({ ...w, checked }));
  };

  const openPreset = (no: number) => {
    drawing.close();
    const preset = TURNING_PRESETS[no - 1];
    setWork(newWork(preset, loadOwn(preset)));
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
      const next = parseProject(await file.text());
      const text = '이 파일에 저장된 절삭 조건은 지금 설정과 다릅니다. G코드는 지금의 ⚙ 절삭 조건으로 만듭니다.';
      setWork(newWork(next, { title, notice: sameConditions(next.s, conditions) ? null : { level: 'warn', text } }));
      return 'shape';
    } catch (e) {
      const text = `파일을 읽지 못했습니다: ${e instanceof Error ? e.message : e}`;
      setWork(newWork(blankProject(), { title, notice: { level: 'err', text } }));
      return 'drawing';
    }
  };

  return {
    ...work,
    project,
    conditions,
    drawing,
    texts,
    /** 줄마다의 설명 */
    notes,
    /** G코드를 직접 쓰는 연습을 한다 */
    writing,
    changeWriting: (next: boolean) => {
      setWriting(next);
      saveJson(WRITING_KEY, next);
    },
    write: (op: Operation, text: string) => setWork((w) => ({ ...w, own: { ...w.own, [op]: text } })),
    check,
    reveal: (next: boolean) => setWork((w) => ({ ...w, revealed: next })),
    answers: { 1: generated.op1, 2: generated.op2 },
    messages: generated.msgs,
    geometry: generated.geo,
    /** 새로 열면 사라지는, 사람이 직접 고친 내용이 있다 */
    dirty:
      (written && project.no == null) ||
      work.touched ||
      edits[1] != null ||
      edits[2] != null ||
      drawing.fixes.length > 0,
    /** 도면을 다시 읽으면 사라지는 내용이 있다. 고친 숫자는 다시 읽어도 남는다 */
    edited: written || work.touched || edits[1] != null || edits[2] != null,
    openPreset,
    openFile,
    changeProject: (next: TurningProject) => setWork((w) => ({ ...w, project: next, touched: true })),
    changeConditions: (next: TurningSettings) => {
      setConditions(next);
      saveJson(CONDITIONS_KEY, next);
    },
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
