import { useState } from 'react';
import type { CornerType, Groove, Operation, Segment, Thread, TurningProject } from '@/app/models/turning-project';
import { PITCHES, thrCalc } from '@/app/services/turning/gcode';
import { fmt, nz } from '@/app/services/turning/geometry';
import { editSegment, isChuckEnd, lineSegment, lockChuckEnd, toCell } from '@/app/services/turning/project';

interface TableProps {
  project: TurningProject;
  onChange: (next: TurningProject) => void;
}

export function SegmentTable({ project, op, onChange }: TableProps & { op: Operation }) {
  const key = `op${op}` as const,
    segs = project[key].segs;
  const [added, setAdded] = useState(-1);

  const change = (next: Segment[]) =>
    onChange({ ...project, [key]: { ...project[key], segs: op === 1 ? lockChuckEnd(next) : next } });
  const edit = (i: number, field: keyof Segment, value: string) =>
    change(segs.map((s, k) => (k === i ? editSegment(s, field, value, project.s) : s)));
  const insert = (i: number) => {
    const before = segs[i - 1] ?? { x: 0, z: 0 };
    setAdded(i);
    change(segs.toSpliced(i, 0, lineSegment(before.x, before.z)));
  };
  return (
    <>
      <table className="ed seg">
        <colgroup>
          {['c1', 'c2', '', '', 'c5', 'c6', 'c7', 'c8', 'c9'].map((c, i) => (
            <col key={i} className={c} />
          ))}
        </colgroup>
        <thead>
          <tr>
            {['#', '보간', 'X(∅)', 'Z', 'R', '모서리', '크기', '길이', ''].map((h) => (
              <th key={h}>{h}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          <tr className="fixed">
            <td className="no">0</td>
            <td>시작</td>
            <td>0</td>
            <td>0</td>
            <td colSpan={5} />
          </tr>
          {segs.map((s, i) => {
            const locked = op === 1 && isChuckEnd(segs, i),
              length = nz(segs[i - 1]?.z ?? 0, 0) - nz(s.z, 0),
              name = `${op}차 ${i + 1}번 점`,
              line = s.t === 'G01';
            return (
              <tr key={i}>
                <td className="no">{i + 1}</td>
                <td>
                  <select
                    aria-label={`${name} 보간`}
                    title="G01 직선 / G02 오목 원호(시계) / G03 볼록 원호(반시계)"
                    value={s.t}
                    onChange={(e) => edit(i, 't', e.target.value)}
                  >
                    <option>G01</option>
                    <option>G02</option>
                    <option>G03</option>
                  </select>
                </td>
                <td>
                  <input
                    aria-label={`${name} X`}
                    inputMode="decimal"
                    autoFocus={i === added}
                    value={s.x}
                    onChange={(e) => edit(i, 'x', e.target.value)}
                  />
                </td>
                <td>
                  <input
                    aria-label={`${name} Z`}
                    inputMode="decimal"
                    disabled={locked}
                    title={locked ? '1차 외경 가공 끝 Z-40 고정' : undefined}
                    value={s.z}
                    onChange={(e) => edit(i, 'z', e.target.value)}
                  />
                </td>
                <td>
                  <input
                    aria-label={`${name} R`}
                    inputMode="decimal"
                    disabled={line}
                    value={line ? '' : s.r}
                    onChange={(e) => edit(i, 'r', e.target.value)}
                  />
                </td>
                <td>
                  <select
                    aria-label={`${name} 모서리`}
                    disabled={!line}
                    value={s.ct}
                    onChange={(e) => edit(i, 'ct', e.target.value as CornerType)}
                  >
                    <option value="">-</option>
                    <option>C</option>
                    <option>R</option>
                  </select>
                </td>
                <td>
                  <input
                    aria-label={`${name} 모서리 크기`}
                    inputMode="decimal"
                    disabled={!s.ct}
                    value={s.ct ? s.cv : ''}
                    onChange={(e) => edit(i, 'cv', e.target.value)}
                  />
                </td>
                <td className="calc">{Math.abs(length) > 1e-9 ? fmt(length) : ''}</td>
                <td className="act">
                  <button type="button" title="이 점 앞에 삽입" onClick={() => insert(i)}>
                    ＋
                  </button>
                  <button type="button" title="삭제" onClick={() => change(segs.toSpliced(i, 1))}>
                    ✕
                  </button>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
      <button type="button" className="small addrow" onClick={() => insert(segs.length)}>
        ＋ 점 추가
      </button>
    </>
  );
}

export function GrooveTable({ project, op, onChange }: TableProps & { op: Operation }) {
  const key = `op${op}` as const,
    { grooves } = project[key];
  const change = (next: Groove[]) => onChange({ ...project, [key]: { ...project[key], grooves: next } });
  const cell = (i: number, field: keyof Groove, label: string) => (
    <td>
      <input
        aria-label={`${op}차 ${i + 1}번 ${label}`}
        value={grooves[i][field]}
        onChange={(e) => change(grooves.map((g, k) => (k === i ? { ...g, [field]: toCell(e.target.value) } : g)))}
      />
    </td>
  );
  // 1차는 돌려 물린 상태라 오른쪽 Z를 보여 주지 않는다
  const heads = ['#', '홈 왼쪽 Z', '폭', '홈 지름 ∅', ...(op === 2 ? ['오른쪽 Z'] : []), ''];
  return (
    <>
      <h4>
        홈 (T05){' '}
        <button type="button" className="small" onClick={() => change([...grooves, { zl: '', w: 4, d: '' }])}>
          ＋ 홈 추가
        </button>
      </h4>
      <table className="ed">
        <thead>
          <tr>
            {heads.map((h) => (
              <th key={h}>{h}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {grooves.map((g, i) => (
            <tr key={i}>
              <td className="no">{i + 1}</td>
              {cell(i, 'zl', '홈 왼쪽 Z')}
              {cell(i, 'w', '홈 폭')}
              {cell(i, 'd', '홈 지름')}
              {op === 2 && (
                <td className="calc">{g.zl !== '' && isFinite(+g.zl) && isFinite(+g.w) && 'Z' + fmt(+g.zl + +g.w)}</td>
              )}
              <td className="act">
                <button type="button" title="삭제" onClick={() => change(grooves.toSpliced(i, 1))}>
                  ✕
                </button>
              </td>
            </tr>
          ))}
          {!grooves.length && (
            <tr className="fixed">
              <td colSpan={heads.length}>홈 없음</td>
            </tr>
          )}
        </tbody>
      </table>
    </>
  );
}

export function ThreadTable({ project, onChange }: TableProps) {
  const { s, op2 } = project,
    { threads } = op2;
  const change = (next: Thread[]) => onChange({ ...project, op2: { ...op2, threads: next } });
  const edit = (i: number, field: keyof Thread, value: string) =>
    change(threads.map((t, k) => (k === i ? { ...t, [field]: toCell(value) } : t)));
  const add = () => {
    const relief = op2.grooves[0];
    change([...threads, { m: '', p: s.tools.thread.f, zs: 0, ze: relief ? +relief.zl + +relief.w : '' }]);
  };
  const cell = (i: number, field: keyof Thread, label: string) => (
    <td>
      <input
        aria-label={`${i + 1}번 나사 ${label}`}
        value={threads[i][field]}
        onChange={(e) => edit(i, field, e.target.value)}
      />
    </td>
  );
  return (
    <>
      <h4>
        나사 (T07, G76){' '}
        <button type="button" className="small" onClick={add}>
          ＋ 나사 추가
        </button>
      </h4>
      <table className="ed">
        <thead>
          <tr>
            {['#', 'M', '피치', '시작 Z(오른쪽)', '끝 Z(도피홈 시작)', 'G76 X · Z · P · Q', ''].map((h) => (
              <th key={h}>{h}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {threads.map((t, i) => (
            <tr key={i}>
              <td className="no">{i + 1}</td>
              {cell(i, 'm', 'M')}
              <td className="pitch">
                <select aria-label={`${i + 1}번 나사 피치`} value={+t.p} onChange={(e) => edit(i, 'p', e.target.value)}>
                  {[...new Set([...PITCHES, +t.p])]
                    .filter((p) => p > 0)
                    .toSorted((a, b) => a - b)
                    .map((p) => (
                      <option key={p} value={p}>
                        {Number.isInteger(p) ? p.toFixed(1) : p}
                      </option>
                    ))}
                </select>
              </td>
              {cell(i, 'zs', '시작 Z')}
              {cell(i, 'ze', '끝 Z')}
              <td className="calc">{thrCalc(t, s.thrOver)}</td>
              <td className="act">
                <button type="button" title="삭제" onClick={() => change(threads.toSpliced(i, 1))}>
                  ✕
                </button>
              </td>
            </tr>
          ))}
          {!threads.length && (
            <tr className="fixed">
              <td colSpan={7}>나사 없음</td>
            </tr>
          )}
        </tbody>
      </table>
    </>
  );
}
