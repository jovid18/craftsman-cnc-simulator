import { useEffect, useMemo, useState } from 'react';
import { useDrawing } from '@/app/hooks/use-drawing';
import { loadJson, saveJson } from '@/app/libs/browser';
import { cancelTask, runTask } from '@/app/libs/worker';
import type { MillingProject, MillingSettings } from '@/app/models/milling-project';
import presets from '@/app/models/milling-presets.json';
import type { MillingBuild, MillingProgram } from '@/app/services/milling/build';
import { notesAfterEdit } from '@/app/services/edited-notes';
import { explainLines } from '@/app/services/milling/nc-notes';
import { wrongMillingDrawing } from '@/app/services/milling/read-drawing';
import { checkStock, type StockSize, withStock } from '@/app/services/milling/setting-rules';
import { mergeSet } from '@/app/services/milling/settings';
import { parseSTEP, stepToProject, stepTopo } from '@/app/services/milling/step-import';

export const MILLING_PRESETS = presets as unknown as MillingProject[];

const SETTINGS_KEY = 'mctcam.set.v2';
const LAST_WORK_KEY = 'mctcam.last.v1';

const messageOf = (e: unknown) => (e instanceof Error ? e.message : String(e));

interface LastWork {
  title: string;
  preset: number;
  project: MillingProject;
  edit?: string | null;
}
interface Work {
  project: MillingProject | null;
  title: string;
  /** 공개도면 번호. 다른 도면이면 0 */
  preset: number;
  /** STEP 모델의 면. 가공면이나 회전을 바꾸면 여기서 형상을 다시 만든다 */
  model: { faces: unknown; name: string } | null;
  error: string;
  /** 형상이나 공작물 크기를 직접 고쳤다 */
  touched: boolean;
  /** 직접 고친 G코드. null이면 형상에서 만든 것을 쓴다 */
  edit: string | null;
}
const NO_WORK: Work = { project: null, title: '', preset: 0, model: null, error: '', touched: false, edit: null };
// 입력이 잠깐 멈추면 고친 G코드를 다시 검사한다
const EDIT_DELAY_MS = 300;

function projectFromModel(model: NonNullable<Work['model']>, settings: MillingSettings, stock?: StockSize) {
  const { prj, warn } = stepToProject(model.faces, model.name, settings);
  const project: MillingProject = { ...prj, importWarn: warn };
  return stock ? withStock(project, stock) : project;
}

function parseShape(text: string): MillingProject {
  const p = JSON.parse(text) as MillingProject;
  if (!p.stock || !(p.outer || p.pockets)) throw new Error('형상 데이터 형식이 아닙니다');
  return { ...p, prog: p.prog || '0001' };
}

export function useMilling() {
  const [settings, setSettings] = useState(() => mergeSet(loadJson(SETTINGS_KEY)));
  const [work, setWork] = useState<Work>(NO_WORK);
  const [lastWork] = useState(() => loadJson<LastWork>(LAST_WORK_KEY));
  const [built, setBuilt] = useState<{ project: MillingProject; settings: MillingSettings; build: MillingBuild }>();
  const [checked, setChecked] = useState<{
    of: MillingProgram;
    edit: string;
    program?: MillingProgram;
    error?: string;
  }>();
  const { project, model, edit } = work;

  const drawing = useDrawing<MillingProject>({
    readDrawing: (request) => runTask('readMilling', request),
    wrongDrawing: wrongMillingDrawing,
    onRead: (next) => setWork((w) => ({ ...w, project: next, touched: false, edit: null })),
  });

  useEffect(() => {
    if (!project) return;
    let stale = false;
    runTask('buildMilling', project, settings)
      .catch((e): MillingBuild => ({ ok: false, errors: [messageOf(e)] }))
      .then((build) => {
        if (!stale) setBuilt({ project, settings, build });
      });
    return () => {
      stale = true;
      cancelTask('buildMilling');
    };
  }, [project, settings]);

  // 항상 빈 화면에서 시작하고, 지난 작업은 [이어서 하기]로만 연다
  useEffect(() => {
    if (project)
      saveJson(LAST_WORK_KEY, drawing.hold ? null : { title: work.title, preset: work.preset, project, edit });
  }, [project, work.title, work.preset, edit, drawing.hold]);

  // 형상이나 설정이 바뀐 뒤 새 G코드가 나올 때까지는 앞의 결과를 보여 주지 않는다
  const current = built && built.project === project && built.settings === settings ? built.build : null;
  const generated = current?.ok && !drawing.hold ? current.program : null;

  useEffect(() => {
    if (!generated || edit == null) return;
    let stale = false;
    const id = setTimeout(() => {
      runTask('editMilling', generated, edit)
        .then((program) => ({ program }))
        .catch((e) => ({ error: messageOf(e) }))
        .then((result) => {
          if (!stale) setChecked({ of: generated, edit, ...result });
        });
    }, EDIT_DELAY_MS);
    return () => {
      stale = true;
      clearTimeout(id);
      cancelTask('editMilling');
    };
  }, [generated, edit]);

  const edited = checked && checked.of === generated && checked.edit === edit ? checked : null;
  const program = edit == null ? generated : (edited?.program ?? null);
  const notes = useMemo(() => {
    if (!generated) return [];
    const made = explainLines(generated);
    return edit == null ? made : notesAfterEdit(generated.lines, made, edit.split(/\r?\n/));
  }, [generated, edit]);

  const replace = (next: Partial<Work>) => {
    drawing.close();
    setWork({ ...NO_WORK, ...next });
  };

  // 설정을 바꾼다. 가공면·회전이 바뀌면 모델에서 형상을 다시 만든다
  const changeSettings = (next: MillingSettings, remember = true) => {
    const merged = mergeSet(next);
    setSettings(merged);
    if (remember) saveJson(SETTINGS_KEY, merged);
    if (model && project && (merged.face !== settings.face || +merged.rot !== +settings.rot)) importModel(merged);
  };

  const importModel = (nextSettings: MillingSettings) => {
    if (!model) return false;
    try {
      const next = projectFromModel(model, nextSettings, project?.stockOrig && project.stock);
      setWork((w) => ({ ...w, project: next, error: '' }));
      return true;
    } catch (e) {
      setWork((w) => ({ ...w, project: null, error: '모델을 읽지 못했습니다: ' + messageOf(e) }));
      return false;
    }
  };

  const openPreset = (no: number) =>
    replace({ project: MILLING_PRESETS[no - 1], title: `공개도면 ${no}번`, preset: no });

  // 연 파일에 따라 다음에 할 일을 돌려준다. shape: 형상이 준비됨, model: 가공 설정을 먼저 고른다
  const openFile = async (file: File): Promise<'drawing' | 'shape' | 'model' | 'error'> => {
    const title = file.name;
    if (/\.(step|stp)$/i.test(title)) {
      try {
        replace({ title, model: { faces: stepTopo(parseSTEP(await file.text())), name: title } });
        return 'model';
      } catch (e) {
        replace({ title, error: 'STEP 파일을 읽지 못했습니다: ' + messageOf(e) });
        return 'error';
      }
    }
    if (/\.sldprt$/i.test(title)) {
      replace({
        title,
        error:
          'SLDPRT는 브라우저에서 직접 열 수 없습니다. SolidWorks에서 [다른 이름으로 저장 → STEP(*.step)]으로 저장해서 여세요.',
      });
      return 'error';
    }
    if (/\.json$/i.test(title)) {
      try {
        replace({ title, project: parseShape(await file.text()) });
        return 'shape';
      } catch (e) {
        replace({ title, error: '형상 데이터를 읽지 못했습니다: ' + messageOf(e) });
        return 'error';
      }
    }
    setWork({ ...NO_WORK, title });
    if (/\.pdf$/i.test(title) || file.type === 'application/pdf') void drawing.openPdfFile(file);
    else drawing.openImage(file);
    return 'drawing';
  };

  return {
    ...work,
    settings,
    drawing,
    /** 형상에서 만든 프로그램 */
    generated,
    /** 지금 쓰는 프로그램. 직접 고쳤으면 고친 것이고, 다시 검사하는 동안은 null */
    program,
    notes,
    text: edit ?? generated?.lines.join('\n') ?? '',
    /** G코드를 만들지 못한 까닭 */
    buildErrors: current && !current.ok ? current.errors : edited?.error ? [edited.error] : [],
    building: project != null && current == null,
    checking: generated != null && edit != null && !edited,
    /** 새로 열면 사라지는, 사람이 직접 고친 내용이 있다 */
    dirty: work.touched || edit != null || drawing.fixes.length > 0,
    /** 도면을 다시 읽으면 사라지는 내용이 있다. 고친 숫자는 다시 읽어도 남는다 */
    edited: work.touched || edit != null,
    lastWork: lastWork?.project ? lastWork : null,
    openPreset,
    openFile,
    changeSettings,
    importModel,
    resume: () => lastWork && replace(lastWork),
    close: () => replace({}),
    changeStock: (size: StockSize): string[] => {
      const errors = project ? checkStock(project, size) : [];
      if (project && !errors.length) setWork((w) => ({ ...w, project: withStock(project, size), touched: true }));
      return errors;
    },
    changeProject: (next: MillingProject) => setWork((w) => ({ ...w, project: next, touched: true })),
    editProgram: (text: string | null) => setWork((w) => ({ ...w, edit: text })),
  };
}
export type Milling = ReturnType<typeof useMilling>;
