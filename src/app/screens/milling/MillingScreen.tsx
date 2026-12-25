import { useState } from 'react';
import { useConfirm } from '@/app/components/ConfirmDialog';
import { DrawingTab } from '@/app/components/DrawingTab';
import { NextStep } from '@/app/components/NextStep';
import { Tabs } from '@/app/components/Tabs';
import { ModePicker } from '@/app/components/WritingTab';
import { HOLD_MESSAGE } from '@/app/services/drawing/read-result';
import { type MillingTab, ROUTES } from '@/app/models/routes';
import { GcodeTab } from './components/GcodeTab';
import { ModelTab } from './components/ModelTab';
import { PresetThumbnail } from './components/PresetThumbnail';
import { ProgramStatus } from './components/ProgramStatus';
import { SettingsDialog } from './components/SettingsDialog';
import { SettingsTab } from './components/SettingsTab';
import { SimulationTab } from './components/SimulationTab';
import { WriteTab } from './components/WriteTab';
import { MILLING_PRESETS, useMilling } from './use-milling';

const THUMBNAILS = MILLING_PRESETS.map((p, i) => <PresetThumbnail key={i} project={p} />);

export function MillingScreen({
  active,
  tab,
  setTab,
}: {
  active: boolean;
  tab: MillingTab;
  setTab: (tab: MillingTab, replace?: boolean) => void;
}) {
  const [choosing, setChoosing] = useState(false);
  const milling = useMilling();
  const { ask, dialog } = useConfirm();
  const { drawing, generated, program, project, lastWork, error, writing, checked } = milling;
  const opened = writing ? 'gcode' : 'shape';

  const mayDiscard = async (name: string) =>
    !milling.dirty || (await ask(`${name} 열면 직접 쓰거나 고친 내용이 지워집니다. 열까요?`, '열기'));
  const close = async () => {
    if (!milling.dirty || (await ask('도면을 닫으면 직접 쓰거나 고친 내용이 지워집니다. 닫을까요?', '닫기')))
      milling.close();
  };

  const openFile = async (file: File) => {
    if (!(await mayDiscard(`'${file.name}' 파일을`))) return;
    const next = await milling.openFile(file);
    if (next === 'model') setChoosing(true);
    if (next === 'shape') setTab(opened);
  };
  const mayReread = async () =>
    !milling.edited ||
    (await ask('숫자를 고치면 형상을 다시 만들어 직접 쓰거나 고친 내용이 지워집니다. 고칠까요?', '고치기'));
  const openPage = async (no: number) => {
    if (await mayDiscard(`${no}쪽을`)) await drawing.selectPage(no);
  };
  const openPreset = async (no: number) => {
    if (!(await mayDiscard(`공개도면 ${no}번을`))) return;
    milling.openPreset(no);
    setTab(opened);
  };
  const noShape = project ? undefined : '먼저 ① 도면 입력에서 도면을 고르세요.';
  const noCode = noShape ?? (drawing.hold ? HOLD_MESSAGE : undefined);
  const simulationLock = noCode ?? (writing && !checked ? '먼저 ③ G코드에서 직접 쓰고 [검사]를 누르세요.' : undefined);
  // 형상을 고쳤거나 형상에 고칠 곳이 있으면 열어 둔다
  const shapeHidden = writing && !milling.revealed && !milling.touched && !noCode && !milling.buildErrors.length;
  const shapeLock = noShape ?? (shapeHidden ? '좌표가 나와 있어 정답을 열 때까지 잠급니다.' : undefined);
  const reveal = async () => {
    if (await ask('정답 G코드와 해설을 열까요? ② 형상의 좌표도 함께 열립니다.', '정답 열기')) milling.reveal(true);
  };
  // 직접 쓸 때는 [검사]를 누른 G코드를 보여 준다
  const shown = writing ? checked?.program : program;
  const status = <ProgramStatus milling={milling} />;
  return (
    <div className="milling" hidden={!active}>
      <Tabs
        tabs={ROUTES.milling.tabs}
        current={tab}
        common="edgecam"
        locked={{ shape: shapeLock, gcode: noCode, simulation: simulationLock }}
        onChange={setTab}
      />
      <main>
        <section hidden={tab !== 'drawing'}>
          <DrawingTab
            drawing={drawing}
            accept=".step,.stp,.sldprt,.pdf,.json,image/*"
            hint="도면 PDF, 모델(.STEP), 형상(.json)을 끌어다 놓아도 됩니다."
            title={milling.title}
            notice={
              <>
                <ModePicker writing={writing} onChange={milling.changeWriting} />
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
            onPage={(no) => void openPage(no)}
            mayReread={mayReread}
            onConfirm={() => {
              drawing.confirm();
              setTab('gcode');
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
                    setTab(opened);
                  }}
                >
                  이어서 하기 ({lastWork.title})
                </button>
              </div>
            )}
          </DrawingTab>
        </section>
        <section hidden={tab !== 'shape'}>
          {status}
          {project && (
            <ModelTab
              project={project}
              program={generated}
              milling={milling}
              next={<NextStep name="③ G코드" locked={noCode} onClick={() => setTab('gcode')} />}
            />
          )}
        </section>
        <section hidden={tab !== 'edgecam'}>
          <SettingsTab milling={milling} />
        </section>
        <section hidden={tab !== 'gcode'}>
          {status}
          {generated && writing && (
            <WriteTab
              milling={milling}
              generated={generated}
              onReveal={(next) => (next ? void reveal() : milling.reveal(false))}
              next={<NextStep name="④ 가공 시뮬레이션" locked={simulationLock} onClick={() => setTab('simulation')} />}
            />
          )}
          {generated && !writing && (
            <GcodeTab
              milling={milling}
              generated={generated}
              next={<NextStep name="④ 가공 시뮬레이션" onClick={() => setTab('simulation')} />}
            />
          )}
        </section>
        <section hidden={tab !== 'simulation'}>
          {status}
          {shown && (
            <SimulationTab
              key={String(writing)}
              program={shown}
              notes={writing ? [] : milling.notes}
              active={active && tab === 'simulation'}
            />
          )}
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
            if (milling.importModel(settings)) setTab(writing ? 'gcode' : 'simulation');
          }}
        />
      )}
      {dialog}
    </div>
  );
}
