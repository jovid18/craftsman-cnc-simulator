import type { ReactNode } from 'react';
import { NumberField } from '@/app/components/NumberField';
import type { TurningSettings, TurningTool, TurningToolKey } from '@/app/models/turning-project';
import { TOOL_NAMES } from '@/app/services/turning/tool-names';

type NumberKey = { [K in keyof TurningSettings]: TurningSettings[K] extends number ? K : never }[keyof TurningSettings];
type TextKey = { [K in keyof TurningSettings]: TurningSettings[K] extends string ? K : never }[keyof TurningSettings];

interface FormProps {
  settings: TurningSettings;
  onChange: (next: TurningSettings) => void;
}

export function Field({ name, tip, children }: { name: string; tip?: string; children: ReactNode }) {
  return (
    <label className="fld" title={tip}>
      {name}
      {children}
    </label>
  );
}

// 단위와 뜻은 칸 아래에 늘 보인다. 긴 설명(tip)은 마우스를 올리면 나온다
function HintedField({ hint, ...field }: { name: string; hint?: string; tip?: string; children: ReactNode }) {
  return (
    <div>
      <Field {...field} />
      {hint && <p className="hint">{hint}</p>}
    </div>
  );
}

function settingFields({ settings: s, onChange }: FormProps) {
  const set = (next: Partial<TurningSettings>) => onChange({ ...s, ...next });
  return {
    set,
    number: (key: NumberKey, name: string, hint?: string, tip?: string) => (
      <HintedField name={name} hint={hint} tip={tip}>
        <NumberField value={s[key]} onCommit={(v) => set({ [key]: v })} />
      </HintedField>
    ),
    text: (key: TextKey, name: string, hint?: string, tip?: string) => (
      <HintedField name={name} hint={hint} tip={tip}>
        <input value={s[key]} onChange={(e) => set({ [key]: e.target.value })} />
      </HintedField>
    ),
  };
}

// 도면마다 다른 값
export function DrawingConditions(props: FormProps) {
  const { number } = settingFields(props);
  return (
    <div className="grid3">
      {number('partL', '제품 전체 길이')}
      {number('chuckL', '척킹부 길이(1차)')}
      {number('noteR', '주서 라운드 R')}
      {number('noteC', '주서 모따기 C')}
    </div>
  );
}

export function StockConditions(props: FormProps) {
  const { number, text } = settingFields(props);
  return (
    <div className="grid3">
      {number('stockD', '소재 지름 ∅', 'mm')}
      {number('stockL', '소재 길이', 'mm')}
      {number('startZ', '시작점 Z', 'mm · 황삭·정삭이 시작하는 곳')}
      {number('smax', 'G50 최고 회전수', 'rpm · 이보다 빨리 돌지 않음')}
      {text('o1', '1차 프로그램 O', '4자리 번호')}
      {text('o2', '2차 프로그램 O', '4자리 번호')}
      {text(
        'o3',
        '1·2차 연속 프로그램 O',
        '4자리 번호',
        '1차 M00에서 돌려 물려 2차로 이어지는 연속 프로그램의 번호 (파일 이름 O번호.nc)',
      )}
    </div>
  );
}

export function CuttingConditions(props: FormProps) {
  const s = props.settings;
  const { set, number, text } = settingFields(props);
  const setTool = (key: TurningToolKey, next: Partial<TurningTool>) =>
    set({ tools: { ...s.tools, [key]: { ...s.tools[key], ...next } } });
  return (
    <>
      <div className="toolrow head">
        <span>공정</span>
        <span>공구번호</span>
        <span>속도 제어</span>
        <span>S 속도</span>
        <span>F 이송 (mm/rev)</span>
      </div>
      {(Object.entries(TOOL_NAMES) as [TurningToolKey, string][]).map(([key, name]) => {
        const tool = s.tools[key];
        return (
          <div className="toolrow" key={key}>
            <b>{name}</b>
            <NumberField aria-label={`${name} 공구번호`} value={tool.t} onCommit={(t) => setTool(key, { t })} />
            <select
              aria-label={`${name} 속도 제어`}
              value={tool.css ? '1' : '0'}
              onChange={(e) => setTool(key, { css: e.target.value === '1' })}
            >
              <option value="1">G96 m/min</option>
              <option value="0">G97 rpm</option>
            </select>
            <NumberField aria-label={`${name} S`} value={tool.s} onCommit={(v) => setTool(key, { s: v })} />
            <NumberField
              aria-label={`${name} F`}
              title={key === 'thread' ? '나사 피치(리드) 기본값' : '이송 mm/rev'}
              value={tool.f}
              onCommit={(f) => setTool(key, { f })}
            />
          </div>
        );
      })}
      <div className="grid3">
        {number('g71d', 'G71 절입량 U', 'mm(반경) · 한 번에 깎는 깊이')}
        {number('g71e', 'G71 도피량 R', 'mm · 깎고 물러나는 거리')}
        {number('allowU', '정삭 여유 U(X)', 'mm(지름) · 정삭에 남길 살')}
        {number('allowW', '정삭 여유 W(Z)', 'mm · 정삭에 남길 살')}
        {number('dwell', '홈 드웰 P(ms)', '1000 = 1초 멈춤')}
        {number('pocketStep', '오목R 1회 깊이', 'mm(반경)', '오목 원호가 이보다 깊으면 여러 번 나누어 가공 (반경값)')}
        {number('faceZ', '단면 시작 Z (G94)', 'mm · 처음 깎는 위치')}
        {number('faceStep', '단면 1회 절입', 'mm · 한 번에 깎는 두께')}
        {number(
          'directMax',
          '1차 직접가공 한계',
          'mm(반경)',
          '1차 외경 절입(반경)이 이 값 이하이면 G01로 바로 가공, 넘으면 G71/G70 사용',
        )}
        {text('g76p', 'G76 첫 줄 P', '다듬질 횟수·면취·나사산 각도')}
        {number('g76q', 'G76 첫 줄 Q', '0.001mm · 가장 얕은 절입')}
        {number(
          'thrOver',
          '나사 끝 추가 이동',
          'mm · 도피홈 쪽으로 더 감',
          '나사 끝점에서 이 값만큼 더 이동한 점 = G76 Z',
        )}
        <label className="fld chk">
          <input type="checkbox" checked={s.faceOn} onChange={(e) => set({ faceOn: e.target.checked })} /> 1차 단면
          가공(G94)
        </label>
      </div>
    </>
  );
}
