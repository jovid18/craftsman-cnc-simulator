import { type ReactNode, useState } from 'react';
import type { Drawing } from '@/app/hooks/use-drawing';
import type { ReadLabel } from '@/app/models/drawing';
import { DrawingView } from './DrawingView';
import { PresetGrid } from './PresetGrid';
import { ReadPanel } from './ReadPanel';

export function DrawingTab({
  drawing,
  accept,
  hint,
  title,
  notice,
  presets,
  preset,
  onPreset,
  onFile,
  onPage,
  mayReread,
  onConfirm,
  onClose,
  children,
}: {
  drawing: Drawing<any>;
  accept: string;
  hint: string;
  title: string;
  notice?: ReactNode;
  presets: ReactNode[];
  /** 지금 열린 공개도면 번호. 다른 도면이면 0 */
  preset: number;
  onPreset: (no: number) => void;
  onFile: (file: File) => void;
  onPage: (pageNo: number) => void;
  /** 숫자를 고쳐 도면을 다시 읽어도 되는지 묻는다 */
  mayReread: () => Promise<boolean>;
  onConfirm: () => void;
  onClose: () => void;
  children?: ReactNode;
}) {
  const { source, read, busy, error } = drawing;
  const [browsing, setBrowsing] = useState(false);
  const [selected, setSelected] = useState<ReadLabel | null>(null);
  const [dragging, setDragging] = useState(false);
  const opened = source != null || busy !== '' || error !== '';
  const showPresets = !opened || browsing;

  const openFile = (file: File | undefined) => {
    if (!file) return;
    setBrowsing(false);
    onFile(file);
  };
  const fix = async (...args: Parameters<typeof drawing.fix>) => {
    const ok = await mayReread();
    if (ok) drawing.fix(...args);
    return ok;
  };
  const undoFixes = async () => {
    if (await mayReread()) drawing.undoFixes();
  };
  return (
    <div
      className={`dropzone${dragging ? ' dragging' : ''}`}
      onDragOver={(e) => {
        e.preventDefault();
        setDragging(true);
      }}
      onDragLeave={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setDragging(false);
      }}
      onDrop={(e) => {
        e.preventDefault();
        setDragging(false);
        openFile(e.dataTransfer.files[0]);
      }}
    >
      <div className="row spread">
        <div className="row">
          <label className="btn primary">
            도면 열기
            <input
              type="file"
              accept={accept}
              className="visually-hidden"
              onChange={(e) => {
                openFile(e.target.files?.[0]);
                e.target.value = '';
              }}
            />
          </label>
          <b>{title}</b>
          {source?.kind === 'pdf' && source.pdf.numPages > 1 && (
            <select aria-label="쪽" value={source.pageNo} onChange={(e) => onPage(+e.target.value)}>
              {Array.from({ length: source.pdf.numPages }, (_, i) => (
                <option key={i} value={i + 1}>
                  {i + 1}쪽
                </option>
              ))}
            </select>
          )}
          {opened && (
            <>
              <button type="button" onClick={() => setBrowsing(!browsing)}>
                {browsing ? '도면으로 돌아가기' : '공개도면 고르기'}
              </button>
              <button type="button" onClick={onClose}>
                도면 닫기
              </button>
            </>
          )}
        </div>
        <span className="muted">{hint}</span>
      </div>
      {busy && (
        <div className="msg info" role="status">
          <span className="spin" />
          {busy}
        </div>
      )}
      {error && <div className="msg err">{error}</div>}
      {notice}
      {showPresets ? (
        <>
          {children}
          <b>공개도면</b>
          <PresetGrid
            thumbnails={presets}
            selected={preset}
            onSelect={(no) => {
              setBrowsing(false);
              onPreset(no);
            }}
          />
        </>
      ) : (
        <div className="dwgrow">
          {source?.kind === 'pdf' && <DrawingView source={source} read={read} selected={selected} onFix={fix} />}
          {source?.kind === 'image' && (
            <div className="dwgwrap">
              <img src={source.url} alt="도면" />
            </div>
          )}
          {read && (
            <ReadPanel
              read={read}
              fixes={drawing.fixes}
              confirmed={drawing.confirmed}
              onFix={fix}
              onUndo={() => void undoFixes()}
              onConfirm={onConfirm}
              onFocusLabel={setSelected}
            />
          )}
        </div>
      )}
    </div>
  );
}
