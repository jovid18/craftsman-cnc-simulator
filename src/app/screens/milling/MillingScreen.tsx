import { useState } from 'react';
import { useConfirm } from '@/app/components/ConfirmDialog';
import { DrawingTab } from '@/app/components/DrawingTab';
import { Tabs } from '@/app/components/Tabs';
import { GcodeTab } from './components/GcodeTab';
import { ModelTab } from './components/ModelTab';
import { PresetThumbnail } from './components/PresetThumbnail';
import { ProgramStatus } from './components/ProgramStatus';
import { SettingsDialog } from './components/SettingsDialog';
import { SettingsTab } from './components/SettingsTab';
import { SimulationTab } from './components/SimulationTab';
import { MILLING_PRESETS, useMilling } from './use-milling';

const TABS = [
  ['drawing', '① 도면 입력'],
  ['model', '② 형상'],
  ['settings', '③ 엣지캠 설정'],
  ['nc', '④ G코드'],
  ['simulation', '⑤ 가공 시뮬레이션'],
] as const;
type Tab = (typeof TABS)[number][0];

const THUMBNAILS = MILLING_PRESETS.map((p, i) => <PresetThumbnail key={i} project={p} />);

export function MillingScreen({ active }: { active: boolean }) {
  const [tab, setTab] = useState<Tab>('drawing');
  const [choosing, setChoosing] = useState(false);
  const milling = useMilling();
  const { ask, dialog } = useConfirm();
  const { drawing, generated, program, project, lastWork, error } = milling;

  const mayDiscard = async (name: string) =>
    !milling.dirty || (await ask(`${name} 열면 직접 고친 내용이 지워집니다. 열까요?`, '열기'));
  const close = async () => {
    if (!milling.dirty || (await ask('도면을 닫으면 직접 고친 내용이 지워집니다. 닫을까요?', '닫기'))) milling.close();
  };

  const openFile = async (file: File) => {
    if (!(await mayDiscard(`'${file.name}' 파일을`))) return;
    const next = await milling.openFile(file);
    if (next === 'model') setChoosing(true);
    if (next === 'shape') setTab('model');
  };
  const openPreset = async (no: number) => {
    if (!(await mayDiscard(`공개도면 ${no}번을`))) return;
    milling.openPreset(no);
    setTab('model');
  };
  const status = <ProgramStatus milling={milling} onGoToDrawing={() => setTab('drawing')} />;
  return (
    <div className="milling" hidden={!active}>
      <Tabs tabs={TABS} current={tab} onChange={setTab} />
      <main>
        <section hidden={tab !== 'drawing'}>
          <DrawingTab
            drawing={drawing}
            accept=".step,.stp,.sldprt,.pdf,.json,image/*"
            hint="새 도면은 [도면 열기]를 누르거나 파일을 여기로 끌어다 놓으세요. CAD에서 만든 PDF, 모델(.STEP), 형상(.json)을 열 수 있습니다."
            title={milling.title}
            notice={
              <>
                {error && <div className="msg err">{error}</div>}
                {milling.buildErrors.length > 0 && (
                  <div className="msg err" role="alert">
                    <b>이 형상으로는 G코드를 만들지 못합니다.</b> {milling.buildErrors.join(' ')}
                  </div>
                )}
                {drawing.source?.kind === 'image' && (
                  <div className="msg warn">
                    사진이나 스캔한 그림에는 선과 치수 정보가 없어 자동으로 읽을 수 없습니다. CAD에서 만든 도면 PDF나
                    모델(.STEP)을 여세요.
                  </div>
                )}
              </>
            }
            presets={THUMBNAILS}
            preset={milling.preset}
            onPreset={(no) => void openPreset(no)}
            onFile={(file) => void openFile(file)}
            onConfirm={() => {
              drawing.confirm();
              setTab('nc');
            }}
            onClose={() => void close()}
          >
            {lastWork && !project && (
              <div className="msg info">
                지난번에 하던 작업이 있습니다.{' '}
                <button
                  type="button"
                  className="small"
                  onClick={() => {
                    milling.resume();
                    setTab('model');
                  }}
                >
                  이어서 하기 ({lastWork.title})
                </button>
              </div>
            )}
          </DrawingTab>
        </section>
        <section hidden={tab !== 'model'}>
          {status}
          {project && <ModelTab project={project} program={generated} />}
        </section>
        <section hidden={tab !== 'settings'}>
          <SettingsTab milling={milling} onSimulate={() => setTab('simulation')} />
        </section>
        <section hidden={tab !== 'nc'}>
          {status}
          {generated && <GcodeTab milling={milling} generated={generated} />}
        </section>
        <section hidden={tab !== 'simulation'}>
          {status}
          {program && <SimulationTab program={program} notes={milling.notes} active={active && tab === 'simulation'} />}
        </section>
      </main>
      {choosing && milling.model && (
        <SettingsDialog
          title={milling.model.name}
          settings={milling.settings}
          onCancel={() => setChoosing(false)}
          onApply={(settings, remember) => {
            setChoosing(false);
            milling.changeSettings(settings, remember);
            if (milling.importModel(settings)) setTab('simulation');
          }}
        />
      )}
      {dialog}
    </div>
  );
}
