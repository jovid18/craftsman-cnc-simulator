import { type FormEvent, useState } from 'react';
import type { CornerType, TurningProject } from '@/app/models/turning-project';
import { addShoulder, addStep, chuckSegments } from '@/app/services/turning/project';
import { Field } from './ConditionForm';

interface HelperProps {
  project: TurningProject;
  onChange: (next: TurningProject) => void;
}

const cornerSize = (ct: CornerType, { s }: TurningProject) => (ct === 'C' ? s.noteC : ct === 'R' ? s.noteR : '');

// 척킹부의 기본 형상을 한 번에 만든다
export function ChuckHelper({ project, onChange }: HelperProps) {
  const { s, op1 } = project;
  const [form, setForm] = useState<{ d?: string; ct: CornerType; cv?: string }>({ ct: 'R' });
  const d = form.d ?? String(s.stockD - 1),
    cv = form.cv ?? String(cornerSize(form.ct, project));

  const make = (e: FormEvent) => {
    e.preventDefault();
    if (+d > 0) onChange({ ...project, op1: { ...op1, segs: chuckSegments(+d, form.ct, +cv || 0) } });
  };
  return (
    <form className="helper" onSubmit={make}>
      <Field name="외경 ∅">
        <input type="number" step="any" value={d} onChange={(e) => setForm({ ...form, d: e.target.value })} />
      </Field>
      <Field name="끝 모서리">
        <select value={form.ct} onChange={(e) => setForm({ d: form.d, ct: e.target.value as CornerType })}>
          <option value="R">R</option>
          <option value="C">C</option>
          <option value="">없음</option>
        </select>
      </Field>
      <Field name="크기">
        <input type="number" step="any" value={cv} onChange={(e) => setForm({ ...form, cv: e.target.value })} />
      </Field>
      <button type="submit" className="small">
        척킹부 기본형 만들기
      </button>
    </form>
  );
}

// 지름과 길이만으로 단을 하나씩 붙인다
export function StepHelper({ project, onChange }: HelperProps) {
  const { op2 } = project;
  const [form, setForm] = useState<{ d: string; l: string; ct: CornerType; cv: string }>({
    d: '',
    l: '',
    ct: '',
    cv: '',
  });
  const [error, setError] = useState('');

  const add = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!(+form.d > 0 && +form.l > 0)) {
      setError('단 지름과 길이를 입력하세요.');
      return;
    }
    setError('');
    onChange({ ...project, op2: { ...op2, segs: addStep(op2.segs, +form.d, +form.l, form.ct, +form.cv || 0) } });
    setForm({ ...form, d: '', l: '' });
    e.currentTarget.querySelector('input')?.focus();
  };
  const shoulder = () => {
    if (!op2.segs.length) {
      setError('먼저 외곽 형상을 입력하세요.');
      return;
    }
    setError('');
    onChange({ ...project, op2: { ...op2, segs: addShoulder(project) } });
  };
  return (
    <>
      <form className="helper" onSubmit={add}>
        <Field name="단 지름 ∅">
          <input type="number" step="any" value={form.d} onChange={(e) => setForm({ ...form, d: e.target.value })} />
        </Field>
        <Field name="길이">
          <input type="number" step="any" value={form.l} onChange={(e) => setForm({ ...form, l: e.target.value })} />
        </Field>
        <Field name="단 모서리">
          <select
            value={form.ct}
            onChange={(e) => {
              const ct = e.target.value as CornerType;
              setForm({ ...form, ct, cv: String(cornerSize(ct, project)) });
            }}
          >
            <option value="">없음</option>
            <option value="C">C</option>
            <option value="R">R</option>
          </select>
        </Field>
        <Field name="크기">
          <input type="number" step="any" value={form.cv} onChange={(e) => setForm({ ...form, cv: e.target.value })} />
        </Field>
        <button type="submit" className="small">
          단 추가
        </button>
        <button type="button" className="small" title="척킹부 지름까지 올라가는 어깨(주서 C)를 추가" onClick={shoulder}>
          척킹부 어깨 추가
        </button>
      </form>
      {error && (
        <div className="msg err" role="alert">
          {error}
        </div>
      )}
    </>
  );
}
