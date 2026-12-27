import { useState } from 'react';
import { NumberField } from '@/app/components/NumberField';
import { clashes, type Tool, type ToolKind } from '@/app/services/tool-list';

export const toolNo = (no: number) => `T${String(no).padStart(2, '0')}`;

function KindSelect({
  label,
  kinds,
  value,
  onChange,
}: {
  label: string;
  kinds: ToolKind[];
  value: string;
  onChange: (kind: ToolKind) => void;
}) {
  return (
    <select
      aria-label={label}
      value={value}
      onChange={(e) => onChange(kinds.find((k) => k.kind === e.target.value) ?? kinds[0])}
    >
      {kinds.map(({ kind, name }) => (
        <option key={kind} value={kind}>
          {name}
        </option>
      ))}
    </select>
  );
}

// 공구 하나에 한 줄. G코드에만 있는 공구는 맨 밑에 나온다
export function ToolTable({
  tools,
  kinds,
  used,
  onChange,
}: {
  tools: Tool[];
  kinds: ToolKind[];
  /** G코드가 부르는 번호 */
  used: { answer: number[]; student: number[] };
  onChange: (tools: Tool[]) => void;
}) {
  const sized = kinds.some((k) => k.d != null),
    twice = clashes(tools),
    missing = [...new Set([...used.answer, ...used.student])].filter((no) => !tools.some((t) => t.no === no)),
    change = (i: number, part: Partial<Tool>) => onChange(tools.map((t, k) => (k === i ? { ...t, ...part } : t))),
    add = (no: number, { kind, d } = kinds.find((k) => k.kind === tools.at(-1)?.kind) ?? kinds[0]) =>
      onChange([...tools, { no, kind, ...(d != null && { d }) }]),
    users = (no: number) => (
      <>
        {used.answer.includes(no) && <span className="tag">정답</span>}
        {used.student.includes(no) && <span className="tag">학생</span>}
      </>
    );
  return (
    <>
      <table className="tools">
        <thead>
          <tr>
            <th>번호</th>
            <th>종류</th>
            {sized && <th>지름</th>}
            <th>쓰는 G코드</th>
            <th aria-label="삭제" />
          </tr>
        </thead>
        <tbody>
          {tools.map((tool, i) => {
            const clash = twice.includes(tool.no);
            return (
              <tr key={i} className={clash ? 'clash' : undefined}>
                <td>
                  T
                  <NumberField
                    aria-label={`공구 ${i + 1} 번호`}
                    aria-invalid={clash}
                    value={tool.no}
                    onCommit={(no) => Number.isInteger(no) && no > 0 && no < 100 && change(i, { no })}
                  />
                </td>
                <td>
                  <KindSelect
                    label={`공구 ${i + 1} 종류`}
                    kinds={kinds}
                    value={tool.kind}
                    onChange={({ kind, d }) => change(i, { kind, ...(d != null && { d }) })}
                  />
                </td>
                {sized && (
                  <td>
                    <NumberField
                      aria-label={`공구 ${i + 1} 지름`}
                      value={tool.d}
                      onCommit={(d) => d > 0 && change(i, { d })}
                    />
                    mm
                  </td>
                )}
                <td className="users">{clash ? <b>번호가 겹칩니다</b> : users(tool.no)}</td>
                <td>
                  <button
                    type="button"
                    className="small"
                    aria-label={`공구 ${i + 1} 삭제`}
                    onClick={() => onChange(tools.filter((_, k) => k !== i))}
                  >
                    삭제
                  </button>
                </td>
              </tr>
            );
          })}
          {missing.map((no) => (
            <tr key={`missing${no}`} className="missing">
              <td>{toolNo(no)}</td>
              <td colSpan={sized ? 2 : 1}>공구 표에 없는 공구</td>
              <td className="users">{users(no)}</td>
              <td>
                <button type="button" className="small" aria-label={`${toolNo(no)} 추가`} onClick={() => add(no)}>
                  추가
                </button>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      <button type="button" onClick={() => add(Math.max(0, ...tools.map((t) => t.no)) + 1)}>
        + 공구 추가
      </button>
    </>
  );
}

// 검사하다가 공구 표에 없는 공구가 나오면 그 자리에서 넣는다
export function MissingTool({
  no,
  kinds,
  like,
  again,
  onAdd,
}: {
  no: number;
  kinds: ToolKind[];
  /** 같은 공구로 보이는 것. 처음에 골라 둔다 */
  like?: Tool;
  /** 넣은 뒤에 할 일 */
  again: string;
  onAdd: (tool: Tool) => void;
}) {
  const [{ kind, d }, setPicked] = useState<Pick<Tool, 'kind' | 'd'>>(like ?? kinds[0]);
  return (
    <div className="msg warn missingtool" role="group" aria-label={`${toolNo(no)} 추가`}>
      <b>{toolNo(no)}</b> – 공구 표에 없는 공구입니다. 어떤 공구인가요?
      <span className="row">
        <KindSelect label={`${toolNo(no)} 종류`} kinds={kinds} value={kind} onChange={setPicked} />
        {d != null && (
          <label>
            지름 <NumberField value={d} onCommit={(next) => next > 0 && setPicked((old) => ({ ...old, d: next }))} /> mm
          </label>
        )}
        <button type="button" className="primary" onClick={() => onAdd({ no, kind, ...(d != null && { d }) })}>
          추가하고 {again}
        </button>
      </span>
    </div>
  );
}
