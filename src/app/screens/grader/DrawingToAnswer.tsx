import { type ReactNode, useEffect, useEffectEvent, useRef, useState } from 'react';
import { useConfirm } from '@/app/components/ConfirmDialog';
import { DrawingView, PresetGrid, ReadPanel } from '@/app/components/DrawingTab';
import { type DrawingSource, useDrawing } from '@/app/hooks/use-drawing';
import type { DrawingPage, ReadLabel, ReadRequest, ReadResult } from '@/app/models/drawing';
import type { MadeAnswer } from '@/app/services/grading';

export interface AnswerDrawing<Job, Project> {
  readDrawing: (request: ReadRequest) => Promise<ReadResult<Project>>;
  /** 다른 기계의 도면이면 안내를 돌려준다 */
  wrongDrawing: (page: DrawingPage) => string;
  make: (project: Project, job: Job) => Promise<MadeAnswer<Job>>;
  /** 형상을 미리 넣어 둔 공개도면. 1번부터 차례로 */
  presets: { project: Project; thumbnail: ReactNode }[];
  /** 형상의 치수로 그린 도면 */
  sheet: (project: Project) => ReactNode;
}
/** 지금 연 도면. PDF이거나 공개도면의 형상이다 */
export type OpenDrawing<Project> = { source: DrawingSource } | { project: Project };
type Status<Job, Project> =
  | { kind: 'making' }
  | { kind: 'failed'; error: string }
  | { kind: 'made'; from: Project; notes: MadeAnswer<Job>['notes']; again: boolean };

// 도면 PDF를 읽거나 공개도면을 골라 모의 정답 칸을 채운다. PDF는 읽은 결과를 사람이 확인해야 G코드가 나온다
export function DrawingToAnswer<Job, Project>({
  readDrawing,
  wrongDrawing,
  make,
  presets,
  job,
  written,
  tools,
  untouched,
  onMade,
  onStale,
  onShow,
}: Omit<AnswerDrawing<Job, Project>, 'sheet'> & {
  job: Job;
  /** 모의 정답 칸에 사람이 쓴 것이 있다 */
  written: boolean;
  /** 정답을 만들 때 쓰는 공구. 번호가 겹쳐서 만들 수 없으면 비어 있다 */
  tools: string;
  /** 모의 정답 칸이 여기서 만든 그대로다 */
  untouched: boolean;
  /** again이면 공구가 바뀌어 다시 만든 것이다 */
  onMade: (made: MadeAnswer<Job>, again: boolean) => void;
  /** 만든 정답이 지금 읽은 도면과 맞지 않게 되었다 */
  onStale: () => void;
  onShow: (drawing: OpenDrawing<Project> | null) => void;
}) {
  const [status, setStatus] = useState<Status<Job, Project> | null>(null);
  const [selected, setSelected] = useState<ReadLabel | null>(null);
  const [browsing, setBrowsing] = useState(false);
  /** 고른 공개도면 번호. PDF를 열었으면 0 */
  const [preset, setPreset] = useState(0);
  const made = useRef(false);
  /** 지금의 정답을 만든 도면과 공구 */
  const basis = useRef<{ project: Project; tools: string } | null>(null);
  // 만드는 사이에 다른 도면을 고르면 앞의 결과는 버린다
  const turn = useRef(0);
  const { ask, dialog } = useConfirm();
  const drawing = useDrawing<Project>({
    readDrawing,
    wrongDrawing,
    onRead: () => {
      turn.current++;
      setPreset(0);
      setBrowsing(false);
      if (made.current) onStale();
      else setStatus(null);
    },
  });
  const { source, read, busy, error } = drawing,
    project = preset ? presets[preset - 1].project : (read?.project ?? null),
    stale = status?.kind === 'made' && status.from !== project;

  const shape = preset ? presets[preset - 1].project : null;
  useEffect(() => onShow(shape ? { project: shape } : source && { source }), [shape, source, onShow]);

  const mayReplace = async () =>
    !written || (await ask('모의 정답 칸에 있는 G코드를 지우고 도면에서 만든 것으로 바꿀까요?', '바꾸기'));
  const fill = async (project: Project, again = false) => {
    const mine = ++turn.current;
    made.current = false;
    setStatus({ kind: 'making' });
    try {
      const result = await make(project, job);
      if (mine !== turn.current) return;
      made.current = true;
      basis.current = { project, tools };
      onMade(result, again);
      setStatus({ kind: 'made', from: project, notes: result.notes, again });
    } catch (e) {
      if (mine !== turn.current) return;
      setStatus({ kind: 'failed', error: e instanceof Error ? e.message : String(e) });
    }
  };
  // 공구가 바뀌면 정답의 G코드도 달라진다. 사람이 고치지 않았으면 다시 만든다
  const remake = useEffectEvent(() => {
    const last = basis.current;
    if (!tools || !untouched || !last || last.project !== project || last.tools === tools) return;
    basis.current = { project: last.project, tools };
    void fill(last.project, true);
  });
  useEffect(() => remake(), [tools, untouched]);
  const fillFromDrawing = async () => {
    if (!project || !(await mayReplace())) return;
    if (!preset) drawing.confirm();
    await fill(project);
  };
  const openPreset = async (no: number) => {
    if (!(await mayReplace())) return;
    drawing.close();
    setBrowsing(false);
    setPreset(no);
    await fill(presets[no - 1].project);
  };
  const close = () => {
    turn.current++;
    if (status?.kind !== 'made') setStatus(null);
    setPreset(0);
    drawing.close();
  };
  return (
    <section className="fromdrawing" aria-label="도면으로 정답 만들기">
      <div className="row">
        <label className="btn">
          도면 PDF 열기
          <input
            type="file"
            accept=".pdf,application/pdf"
            className="visually-hidden"
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (file) void drawing.openPdfFile(file);
              e.target.value = '';
            }}
          />
        </label>
        <button type="button" aria-expanded={browsing} onClick={() => setBrowsing(!browsing)}>
          공개도면 고르기
        </button>
        {preset > 0 && <b>공개도면 {preset}번</b>}
        {source?.kind === 'pdf' && (
          <>
            <b>{source.name}</b>
            {source.pdf.numPages > 1 && (
              <select aria-label="쪽" value={source.pageNo} onChange={(e) => void drawing.selectPage(+e.target.value)}>
                {Array.from({ length: source.pdf.numPages }, (_, i) => (
                  <option key={i} value={i + 1}>
                    {i + 1}쪽
                  </option>
                ))}
              </select>
            )}
          </>
        )}
        {(preset > 0 || (drawing.confirmed && !!read?.issues.length)) && status?.kind !== 'making' && (
          <button type="button" onClick={() => void fillFromDrawing()}>
            G코드 다시 만들기
          </button>
        )}
        {(source || preset > 0) && (
          <button type="button" onClick={close}>
            도면 닫기
          </button>
        )}
        {!source && !busy && !preset && (
          <span className="muted">
            도면이 있으면 모의 정답 G코드를 만들어 줍니다. 직접 쓰려면 ② 모의 정답으로 가세요.
          </span>
        )}
      </div>
      {browsing && (
        <PresetGrid
          thumbnails={presets.map((p) => p.thumbnail)}
          selected={preset}
          onSelect={(no) => void openPreset(no)}
        />
      )}
      {(busy || status?.kind === 'making') && (
        <div className="msg info" role="status">
          <span className="spin" />
          {busy || 'G코드를 만드는 중입니다…'}
        </div>
      )}
      {error && <div className="msg err">{error}</div>}
      {status?.kind === 'failed' && <div className="msg err">G코드를 만들지 못했습니다: {status.error}</div>}
      {status?.kind === 'made' &&
        (stale ? (
          source && (
            <div className="msg warn" role="alert">
              모의 정답은 앞의 도면으로 만든 것입니다. 지금 도면으로 G코드를 다시 만드세요.
            </div>
          )
        ) : (
          <>
            <div className="msg ok">
              {status.again
                ? '바뀐 공구로 ② 모의 정답의 G코드를 다시 만들었습니다.'
                : '② 모의 정답에 G코드를 넣었습니다. 소재 크기도 도면대로 바꿨습니다.'}
            </div>
            {status.notes.map(([level, text]) => (
              <div key={text} className={`msg ${level}`}>
                {text}
              </div>
            ))}
          </>
        ))}
      {source?.kind === 'pdf' && (
        <div className="dwgrow">
          <DrawingView source={source} read={read} selected={selected} onFix={drawing.fix} />
          {read && (
            <ReadPanel
              read={read}
              fixes={drawing.fixes}
              confirmed={drawing.confirmed}
              onFix={async (...args) => {
                drawing.fix(...args);
                return true;
              }}
              onUndo={drawing.undoFixes}
              onConfirm={() => void fillFromDrawing()}
              onFocusLabel={setSelected}
            />
          )}
        </div>
      )}
      {dialog}
    </section>
  );
}
