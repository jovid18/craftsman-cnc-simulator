import { useEffect, useRef, useState } from 'react';
import type { MillingSettings } from '@/app/models/milling-project';
import { checkSettings } from '@/app/services/milling/setting-rules';
import { DEF_SET } from '@/app/services/milling/settings';
import { SettingsForm, SettingsState } from './SettingsForm';

// 모델(.STEP)을 열면 G코드를 만들기 전에 설정을 고른다
export function SettingsDialog({
  title,
  settings,
  onCancel,
  onApply,
}: {
  title: string;
  settings: MillingSettings;
  onCancel: () => void;
  onApply: (settings: MillingSettings, remember: boolean) => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const [draft, setDraft] = useState(settings);
  const [remember, setRemember] = useState(true);
  const [errors, setErrors] = useState<string[]>([]);

  useEffect(() => {
    ref.current?.showModal();
  }, []);

  const apply = () => {
    const found = checkSettings(draft);
    setErrors(found);
    if (!found.length) onApply(draft, remember);
  };
  return (
    <dialog ref={ref} className="modal" aria-label="가공 설정" onCancel={onCancel}>
      <h3>
        가공 설정 <span className="muted">{title}</span>
      </h3>
      <div className="muted">
        G코드를 만들기 전에 공구 번호와 설정값을 고르세요. 기본값은 교재(엣지캠설정_2026) 값입니다. 공작물 크기는 만든
        뒤 ③ 엣지캠 설정에서 바꿀 수 있습니다.
      </div>
      <div className="setform">
        <SettingsState settings={draft} />
        <SettingsForm settings={draft} onChange={setDraft} modelOpen />
      </div>
      {errors.length > 0 && (
        <div className="msg err" role="alert">
          {errors.join(' / ')}
        </div>
      )}
      <div className="row spread">
        <label className="muted">
          <input type="checkbox" checked={remember} onChange={(e) => setRemember(e.target.checked)} /> 다음에도 이
          설정을 기본으로 사용
        </label>
        <div className="row">
          <button type="button" onClick={() => setDraft(structuredClone(DEF_SET))}>
            교재값으로
          </button>
          <button type="button" onClick={onCancel}>
            취소
          </button>
          <button type="button" className="primary" onClick={apply}>
            이 설정으로 G코드 생성
          </button>
        </div>
      </div>
    </dialog>
  );
}
