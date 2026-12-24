import { type ReactNode, useState } from 'react';
import { NumberField } from '@/app/components/NumberField';
import type { ExtraTool, ExtraToolType, MillingProject, MillingSettings } from '@/app/models/milling-project';
import { num } from '@/app/services/milling/gcode';
import {
  addTool,
  canAddTool,
  countChanged,
  FACE_OPTIONS,
  getSetting,
  isChanged,
  type Param,
  PARAM_GROUPS,
  type SettingValue,
  type StockSize,
  TOOL_ROWS,
  withSetting,
} from '@/app/services/milling/setting-rules';
import { DEF_SET, XCOL, XTYPES } from '@/app/services/milling/settings';

interface FormProps {
  settings: MillingSettings;
  onChange: (next: MillingSettings) => void;
}

// 교재값과 다른 칸이 몇 개인지 알린다
export function SettingsState({ settings }: { settings: MillingSettings }) {
  const changed = countChanged(settings),
    extra = settings.extra.length;
  if (!changed && !extra) return <div className="msg ok">모두 교재값입니다. 공개도면은 그대로 쓰면 됩니다.</div>;
  return (
    <div className="msg warn">
      {changed > 0 && `교재와 다른 값이 ${changed}개 있습니다. 노란 칸입니다. `}
      {extra > 0 && `추가한 공구가 ${extra}개 있습니다.`}
    </div>
  );
}

// 설정 탭과 STEP을 열 때 뜨는 창이 함께 쓰는 양식
export function SettingsForm({ settings, onChange, modelOpen }: FormProps & { modelOpen: boolean }) {
  const set = (path: string, value: SettingValue) => onChange(withSetting(settings, path, value));
  return (
    <>
      <h4>공구</h4>
      <BasicTools settings={settings} set={set} />
      <h4>가공 조건</h4>
      <div className="setcards">
        {PARAM_GROUPS.map((g) => (
          <div className="setcard" key={g.name}>
            <h5>{g.name}</h5>
            {g.params.map((p) => (
              <ParamField key={p.path} param={p} settings={settings} set={set} />
            ))}
          </div>
        ))}
      </div>
      <ExtraTools settings={settings} onChange={onChange} set={set} />
      <ModelOptions settings={settings} set={set} open={modelOpen} />
    </>
  );
}

type SetValue = (path: string, value: SettingValue) => void;

// 이름 옆에 값과 단위. 교재값은 다르게 바꾼 칸에만 보인다
export function Field({
  name,
  unit = '',
  tip,
  bookValue,
  changed = false,
  children,
}: {
  name: string;
  unit?: string;
  tip?: string;
  bookValue?: ReactNode;
  changed?: boolean;
  children: ReactNode;
}) {
  return (
    <label className={`sfld${changed ? ' diff' : ''}`} title={tip}>
      <span>{name}</span>
      <span className="sval">
        {changed && bookValue != null && <small className="def">교재 {bookValue}</small>}
        {children}
        <i>{unit}</i>
      </span>
    </label>
  );
}

function ParamField({ param, settings, set }: { param: Param; settings: MillingSettings; set: SetValue }) {
  return (
    <Field {...param} changed={isChanged(settings, param.path)} bookValue={String(getSetting(DEF_SET, param.path))}>
      <NumberField value={getSetting(settings, param.path) as number} onCommit={(v) => set(param.path, v)} />
    </Field>
  );
}

function BasicTools({ settings, set }: { settings: MillingSettings; set: SetValue }) {
  return (
    <table className="settools">
      <thead>
        <tr>
          <th>공구</th>
          <th>공구 번호</th>
          <th>
            지름 <i>mm</i>
          </th>
          <th>
            회전수 <i>rpm</i>
          </th>
          <th>
            이송 <i>mm/min</i>
          </th>
        </tr>
      </thead>
      <tbody>
        {TOOL_ROWS.map(([key, name, cycle]) => (
          <tr key={key}>
            <td className={key !== 't5' && isChanged(settings, `${key}.use`) ? 'diff' : ''}>
              <label className="tname">
                {key === 't5' ? (
                  <input type="checkbox" checked disabled title="엔드밀은 항상 씁니다" />
                ) : (
                  <input
                    type="checkbox"
                    checked={settings[key].use !== false}
                    onChange={(e) => set(`${key}.use`, e.target.checked)}
                  />
                )}
                <b>{name}</b>
                <small>{cycle}</small>
              </label>
            </td>
            {(
              [
                ['no', '번호'],
                ['d', '지름'],
                ['S', '회전수'],
                ['F', '이송'],
              ] as const
            ).map(([f, label]) => {
              const changed = isChanged(settings, `${key}.${f}`);
              return (
                <td key={f} className={changed ? 'diff' : ''}>
                  <NumberField
                    aria-label={`${name} ${label}`}
                    min={0}
                    value={settings[key][f]}
                    onCommit={(v) => set(`${key}.${f}`, v)}
                  />
                  {changed && <small className="def">교재 {DEF_SET[key][f]}</small>}
                </td>
              );
            })}
          </tr>
        ))}
      </tbody>
    </table>
  );
}

// 산업기사 수기 프로그램용 추가 공구
function ExtraTools({ settings, onChange, set }: FormProps & { set: SetValue }) {
  const { extra, order, finAllow } = settings;
  const [type, setType] = useState<ExtraToolType>('spot');
  return (
    <details className="setmore" open={extra.length > 0 || order !== '' || undefined}>
      <summary>
        공구 더 쓰기 <small>탭 · 리머 · 정삭 엔드밀 등 (산업기사)</small>
      </summary>
      <div className="setcard wide">
        {extra.length > 0 && (
          <table className="settools xtools">
            <thead>
              <tr>
                {['사용', '종류', '번호', '지름', '회전수', '이송', '깊이', '추가 값', ''].map((h) => (
                  <th key={h}>{h}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {extra.map((tool, i) => (
                <ExtraToolRow
                  key={i}
                  tool={tool}
                  index={i}
                  set={set}
                  onRemove={() => onChange({ ...settings, extra: extra.filter((_, k) => k !== i) })}
                />
              ))}
            </tbody>
          </table>
        )}
        <div className="row">
          <select aria-label="추가할 공구" value={type} onChange={(e) => setType(e.target.value as ExtraToolType)}>
            {Object.entries(XTYPES).map(([k, x]) => (
              <option key={k} value={k}>
                {x.name} ({x.cyc})
              </option>
            ))}
          </select>
          <button
            type="button"
            disabled={!canAddTool(settings, type)}
            title={canAddTool(settings, type) ? undefined : `${XTYPES[type].name}은 하나만 추가할 수 있습니다`}
            onClick={() => onChange(addTool(settings, type))}
          >
            ＋ 공구 추가
          </button>
        </div>
        <Field
          name="정삭 여유 (옆면에 남길 양)"
          unit="mm"
          bookValue={DEF_SET.finAllow}
          changed={isChanged(settings, 'finAllow')}
        >
          <NumberField min={0} value={finAllow} onCommit={(v) => set('finAllow', v)} />
        </Field>
        <Field name="가공 순서 (공구 번호)">
          <TextField value={order} placeholder="예: 1,2,3,5" onCommit={(v) => set('order', v)} />
        </Field>
        <p className="muted">
          순서를 비우면 공구 번호 순서로 깎고, 페이스 밀은 맨 먼저 씁니다. 구멍 공구는 모든 구멍에 적용됩니다. 탭 이송은
          회전수 × 피치로 계산합니다.
        </p>
      </div>
    </details>
  );
}

const EXTRA_OPTIONS: Partial<Record<ExtraToolType, [field: keyof ExtraTool, before: string, after: string][]>> = {
  drill: [
    ['q', 'Q', ''],
    ['ang', '끝각', '°'],
  ],
  spot: [['ang', '끝각', '°']],
  tap: [['pitch', '피치', '']],
  cbore: [['dwell', '드웰 P', 'ms']],
  face: [['ov', '피치', '% (직경)']],
};

function ExtraToolRow({
  tool,
  index,
  set,
  onRemove,
}: {
  tool: ExtraTool;
  index: number;
  set: SetValue;
  onRemove: () => void;
}) {
  const { name, cyc } = XTYPES[tool.type];
  const input = (field: keyof ExtraTool, label: string, min: number | undefined = 0) => (
    <NumberField
      aria-label={`${name} ${label}`}
      min={min}
      value={tool[field] as number | undefined}
      onCommit={(v) => set(`extra.${index}.${field}`, v)}
    />
  );
  const depth = () => {
    if (tool.type === 'fin' || tool.type === 'pk') return <span className="muted">형상 깊이</span>;
    if (tool.type === 'face') return <>Z {input('z', '가공 높이', undefined)}</>;
    return input('depth', '깊이');
  };
  return (
    <tr>
      <td>
        <input
          type="checkbox"
          aria-label={`${name} 사용`}
          checked={tool.use !== false}
          onChange={(e) => set(`extra.${index}.use`, e.target.checked)}
        />
      </td>
      <td title={cyc}>
        <span className={`pill p${XCOL[index % 6]}`}>{name}</span>
      </td>
      <td>{input('no', '번호')}</td>
      <td>{input('d', '지름')}</td>
      <td>{input('S', '회전수')}</td>
      <td>
        {tool.type === 'tap' ? (
          <span className="muted" title="탭 이송 = 회전수 × 피치">
            F{num(tool.S * tool.pitch!)}
          </span>
        ) : (
          input('F', '이송')
        )}
      </td>
      <td>{depth()}</td>
      <td>
        {EXTRA_OPTIONS[tool.type]?.map(([field, before, after]) => (
          <span key={field}>
            {before} {input(field, before)}
            {after}{' '}
          </span>
        ))}
      </td>
      <td>
        <button type="button" className="small" title="이 공구 삭제" onClick={onRemove}>
          삭제
        </button>
      </td>
    </tr>
  );
}

function ModelOptions({ settings, set, open }: { settings: MillingSettings; set: SetValue; open: boolean }) {
  const { face, rot, prog, entryY } = settings;
  return (
    <details className="setmore" open={open || face !== 'auto' || +rot !== 0 || prog !== '' || undefined}>
      <summary>모델(.STEP)을 열 때 쓰는 값</summary>
      <div className="setcard">
        <Field name="가공면" changed={isChanged(settings, 'face')}>
          <select value={face} onChange={(e) => set('face', e.target.value)}>
            {FACE_OPTIONS.map(([v, name]) => (
              <option key={v} value={v}>
                {name}
              </option>
            ))}
          </select>
        </Field>
        <Field name="회전" changed={isChanged(settings, 'rot')}>
          <select value={rot} onChange={(e) => set('rot', +e.target.value)}>
            {[0, 90, 180, 270].map((v) => (
              <option key={v} value={v}>
                {v}°
              </option>
            ))}
          </select>
        </Field>
        <Field name="프로그램 번호">
          <TextField value={prog} placeholder="파일 이름 숫자" onCommit={(v) => set('prog', v)} />
        </Field>
        <Field name="외곽 진입 Y" unit="mm" bookValue={DEF_SET.entryY} changed={isChanged(settings, 'entryY')}>
          <NumberField value={entryY} onCommit={(v) => set('entryY', v)} />
        </Field>
      </div>
    </details>
  );
}

export function TextField({
  value,
  placeholder,
  onCommit,
}: {
  value: string;
  placeholder?: string;
  onCommit: (value: string) => void;
}) {
  const [draft, setDraft] = useState<string | null>(null);
  const commit = () => {
    if (draft != null && draft.trim() !== value) onCommit(draft.trim());
    setDraft(null);
  };
  return (
    <input
      type="text"
      value={draft ?? value}
      placeholder={placeholder}
      onChange={(e) => setDraft(e.target.value)}
      onBlur={commit}
      onKeyDown={(e) => {
        if (e.key === 'Enter') commit();
      }}
    />
  );
}

// 공작물(소재) 크기 (원점: 소재 왼쪽 아래, Z0 = 윗면)
export function StockForm({ project, onChange }: { project: MillingProject; onChange: (size: StockSize) => void }) {
  const { stock, stockOrig } = project;
  return (
    <div className="setcard">
      <h5>공작물 크기</h5>
      {(
        [
          ['w', '가로 X'],
          ['h', '세로 Y'],
          ['t', '두께 Z'],
        ] as const
      ).map(([k, name]) => (
        <Field key={k} name={name} unit="mm">
          <NumberField min={0} value={stock[k]} onCommit={(v) => onChange({ ...stock, [k]: v })} />
        </Field>
      ))}
      {stockOrig && (
        <button type="button" className="small" title="처음 불러온 크기로" onClick={() => onChange(stockOrig)}>
          원래 크기 ({stockOrig.w}×{stockOrig.h}×{stockOrig.t})
        </button>
      )}
    </div>
  );
}
