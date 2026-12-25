import { useEffect, useState } from 'react';
import { NumberField } from '@/app/components/NumberField';
import type { MillingProject } from '@/app/models/milling-project';
import type { StockSize } from '@/app/services/milling/setting-rules';
import type { Milling } from '../use-milling';
import { Field, StockForm, TextField } from './SettingsForm';

// 도면마다 다른 값. 모든 도면에 함께 쓰는 값은 엣지캠 설정에 있다
export function DrawingForm({ project, milling }: { project: MillingProject; milling: Milling }) {
  const { changeProject, changeStock } = milling;
  const [errors, setErrors] = useState<string[]>([]);

  useEffect(() => setErrors([]), [project]);

  return (
    <div className="setform">
      {errors.length > 0 && (
        <div className="msg err" role="alert">
          {errors.join(' / ')} — 고치기 전에는 바뀐 값을 쓰지 않습니다.
        </div>
      )}
      <div className="setcards">
        <div className="setcard">
          <h5>프로그램</h5>
          <Field name="프로그램 번호 O">
            <TextField
              value={project.prog}
              onCommit={(v) => changeProject({ ...project, prog: v.replace(/\D/g, '').padStart(4, '0').slice(-4) })}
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
    </div>
  );
}
