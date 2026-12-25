import { useEffect, useState } from 'react';
import { NumberField } from '@/app/components/NumberField';
import type { MillingSettings } from '@/app/models/milling-project';
import { checkSettings, type StockSize } from '@/app/services/milling/setting-rules';
import { DEF_SET } from '@/app/services/milling/settings';
import type { Milling } from '../use-milling';
import { EdgecamGuide } from './EdgecamGuide';
import { Field, SettingsForm, SettingsState, StockForm, TextField } from './SettingsForm';

// 고친 값은 바로 적용한다. 틀린 값이 있으면 적용하지 않고 까닭을 보여 준다
export function SettingsTab({ milling, onSimulate }: { milling: Milling; onSimulate: () => void }) {
  const { settings, project, changeSettings, changeStock, changeProject } = milling;
  const [draft, setDraft] = useState(settings);
  const [errors, setErrors] = useState<string[]>([]);

  useEffect(() => {
    setDraft(settings);
    setErrors([]);
  }, [settings]);

  const change = (next: MillingSettings) => {
    const found = checkSettings(next);
    setDraft(next);
    setErrors(found);
    if (!found.length) changeSettings(next);
  };
  return (
    <div className="grid2">
      <div className="card">
        <div className="row spread">
          <h3>가공 설정</h3>
          <div className="row">
            <button type="button" className="small" onClick={() => change(structuredClone(DEF_SET))}>
              교재값으로
            </button>
            <button
              type="button"
              className="small primary"
              disabled={!project || milling.drawing.hold}
              title="바뀐 설정으로 만든 G코드를 시뮬레이션"
              onClick={onSimulate}
            >
              가공 시뮬레이션 ▶
            </button>
          </div>
        </div>
        <div className="setform">
          <SettingsState settings={draft} />
          {errors.length > 0 && (
            <div className="msg err" role="alert">
              {errors.join(' / ')} — 고치기 전에는 바뀐 값을 쓰지 않습니다.
            </div>
          )}
          {project && (
            <>
              <h4>지금 도면</h4>
              <div className="setcards">
                <div className="setcard">
                  <h5>프로그램</h5>
                  <Field name="프로그램 번호 O">
                    <TextField
                      value={project.prog}
                      onCommit={(v) =>
                        changeProject({ ...project, prog: v.replace(/\D/g, '').padStart(4, '0').slice(-4) })
                      }
                    />
                  </Field>
                  {project.outer && (
                    <Field name="외곽 진입 Y" unit="mm">
                      <NumberField
                        value={project.outer.entryY}
                        onCommit={(entryY) => changeProject({ ...project, outer: { ...project.outer!, entryY } })}
                      />
                    </Field>
                  )}
                </div>
                <StockForm project={project} onChange={(size: StockSize) => setErrors(changeStock(size))} />
              </div>
            </>
          )}
          <SettingsForm settings={draft} onChange={change} modelOpen={milling.model != null} />
        </div>
      </div>
      <EdgecamGuide />
    </div>
  );
}
