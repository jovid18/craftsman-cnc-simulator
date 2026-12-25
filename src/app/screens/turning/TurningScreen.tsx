import { useMemo, useRef } from 'react';
import { useConfirm } from '@/app/components/ConfirmDialog';
import { DrawingTab } from '@/app/components/DrawingTab';
import { NextStep } from '@/app/components/NextStep';
import { Tabs } from '@/app/components/Tabs';
import { HOLD_MESSAGE } from '@/app/services/drawing/read-result';
import { type TurningTab, ROUTES } from '@/app/models/routes';
import { ConditionsTab } from './components/ConditionsTab';
import { GcodeTab } from './components/GcodeTab';
import { PresetThumbnail } from './components/PresetThumbnail';
import { ProgramStatus } from './components/ProgramStatus';
import { ShapeTab } from './components/ShapeTab';
import { type SimulationInput, SimulationTab } from './components/SimulationTab';
import { WriteTab } from './components/WriteTab';
import { TURNING_PRESETS, useTurning } from './use-turning';

const THUMBNAILS = TURNING_PRESETS.map((p, i) => <PresetThumbnail key={i} project={p} />);

export function TurningScreen({
  active,
  tab,
  setTab,
}: {
  active: boolean;
  tab: TurningTab;
  setTab: (tab: TurningTab, replace?: boolean) => void;
}) {
  const turning = useTurning();
  const { ask, dialog } = useConfirm();
  const { drawing, project, texts, notes, geometry, notice, writing, checked } = turning;
  const simulating = active && tab === 'simulation' && !drawing.hold;
  const made = useMemo(() => ({ project, texts, notes, geometry }), [project, texts, geometry]);
  // 직접 쓸 때는 [검사]를 누른 G코드를 보여 준다
  const input = writing ? checked : made;
  // 시뮬레이션을 보고 있을 때만 새 프로그램으로 바꾼다. 표를 고칠 때마다 소재를 다시 깎지 않는다
  const simulated = useRef<SimulationInput | null>(null);
  if (simulating) simulated.current = input;

  const opened = writing ? 'gcode' : 'shape';
  const mayDiscard = async (name: string) =>
    !turning.dirty || (await ask(`${name} 열면 직접 쓰거나 고친 내용이 지워집니다. 열까요?`, '열기'));

  const openFile = async (file: File) => {
    if (await mayDiscard(`'${file.name}' 파일을`))
      setTab((await turning.openFile(file)) === 'shape' ? opened : 'drawing');
  };
  const mayReread = async () =>
    !turning.edited ||
    (await ask('숫자를 고치면 형상을 다시 만들어 직접 쓰거나 고친 내용이 지워집니다. 고칠까요?', '고치기'));
  const openPage = async (no: number) => {
    if (await mayDiscard(`${no}쪽을`)) await drawing.selectPage(no);
  };
  const openPreset = async (no: number) => {
    if (!(await mayDiscard(`공개도면 ${no}번을`))) return;
    turning.openPreset(no);
    setTab(opened);
  };
  const empty = project.op2.segs.length ? undefined : '먼저 ① 도면 입력에서 도면을 고르거나 ② 형상에 값을 넣으세요.';
  const noCode = drawing.hold ? HOLD_MESSAGE : empty;
  const simulationLock = noCode ?? (writing && !checked ? '먼저 ③ G코드에서 직접 쓰고 [검사]를 누르세요.' : undefined);
  // 직접 넣은 형상이거나 형상에 고칠 곳이 있으면 열어 둔다
  const shapeHidden =
    writing && !turning.revealed && !turning.touched && !noCode && !turning.messages.some(([level]) => level === 'err');
  const shapeLock = shapeHidden ? '좌표가 나와 있어 정답을 열 때까지 잠급니다.' : undefined;
  const reveal = async () => {
    if (await ask('정답 G코드와 해설을 열까요? ② 형상의 좌표도 함께 열립니다.', '정답 열기')) turning.reveal(true);
  };
  const status = <ProgramStatus turning={turning} onGoToShape={() => setTab('shape')} />;
  return (
    <div className="turning" hidden={!active}>
      <Tabs
        tabs={ROUTES.turning.tabs}
        current={tab}
        common="conditions"
        locked={{ shape: shapeLock, gcode: noCode, simulation: simulationLock }}
        onChange={setTab}
      />
      <main>
        <section hidden={tab !== 'drawing'}>
          <DrawingTab
            drawing={drawing}
            accept=".pdf,.json,image/*"
            hint="도면 PDF, 저장한 좌표(.json)를 끌어다 놓아도 됩니다."
            title={turning.title}
            notice={
              <>
                <ModePicker writing={writing} onChange={turning.changeWriting} />
                {notice && <div className={`msg ${notice.level}`}>{notice.text}</div>}
                {drawing.source?.kind === 'image' && (
                  <div className="msg warn">
                    사진이나 스캔한 그림에는 선과 치수 정보가 없어 자동으로 읽을 수 없습니다. 그림을 보면서 ② 형상에
                    값을 넣거나, CAD에서 만든 도면 PDF를 여세요.
                  </div>
                )}
              </>
            }
            presets={THUMBNAILS}
            preset={project.no ?? 0}
            onPreset={(no) => void openPreset(no)}
            onFile={(file) => void openFile(file)}
            onPage={(no) => void openPage(no)}
            mayReread={mayReread}
            onConfirm={() => {
              drawing.confirm();
              setTab('gcode');
            }}
            onClose={turning.close}
          />
        </section>
        <section hidden={tab !== 'shape'}>
          <ShapeTab
            turning={turning}
            next={<NextStep name="③ G코드" locked={noCode} onClick={() => setTab('gcode')} />}
          />
        </section>
        <section hidden={tab !== 'gcode'}>
          {status}
          {!drawing.hold && writing && !noCode && (
            <WriteTab
              turning={turning}
              onReveal={() => void reveal()}
              next={<NextStep name="④ 가공 시뮬레이션" locked={simulationLock} onClick={() => setTab('simulation')} />}
            />
          )}
          {!drawing.hold && !writing && (
            <GcodeTab
              turning={turning}
              active={active && tab === 'gcode'}
              next={<NextStep name="④ 가공 시뮬레이션" onClick={() => setTab('simulation')} />}
            />
          )}
        </section>
        <section hidden={tab !== 'simulation'}>
          {status}
          {simulated.current && !drawing.hold && (
            <SimulationTab key={String(writing)} input={simulated.current} active={simulating} />
          )}
        </section>
        <section hidden={tab !== 'conditions'}>
          <ConditionsTab turning={turning} />
        </section>
      </main>
      {dialog}
    </div>
  );
}

function ModePicker({ writing, onChange }: { writing: boolean; onChange: (writing: boolean) => void }) {
  return (
    <div className="row modepicker">
      <b>G코드</b>
      <div className="row" role="group" aria-label="G코드 연습 방법">
        <button type="button" aria-pressed={!writing} onClick={() => onChange(false)}>
          정답 보기
        </button>
        <button type="button" aria-pressed={writing} onClick={() => onChange(true)}>
          직접 작성
        </button>
      </div>
      <span className="muted">
        {writing
          ? '빈 칸에 G코드를 직접 쓰고 검사합니다. 시험처럼 연습할 때 고르세요.'
          : '완성된 G코드와 해설이 바로 나옵니다.'}
      </span>
    </div>
  );
}
