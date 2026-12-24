import { useMemo, useState } from 'react';
import { CopyButton } from '@/app/components/CopyButton';
import { RichText } from '@/app/components/RichText';
import { ToolPill } from '@/app/components/SimulationPanel';
import { downloadNc } from '@/app/libs/browser';
import { type MillingProgram, toolOf } from '@/app/services/milling/build';
import { describeProgram, explainLines } from '@/app/services/milling/nc-notes';

export function GcodeTab({ program }: { program: MillingProgram }) {
  const { lines, text, project } = program;
  const [showNotes, setShowNotes] = useState(false);
  const notes = useMemo(() => explainLines(program), [program]);
  const outline = useMemo(() => describeProgram(program), [program]);
  return (
    <div className="grid2">
      <div className="card">
        <div className="row spread">
          <h3>
            O{project.prog}.nc ({lines.length}행)
          </h3>
          <div className="row">
            <button type="button" aria-pressed={showNotes} onClick={() => setShowNotes(!showNotes)}>
              {showNotes ? '해설 닫기' : '해설'}
            </button>
            <CopyButton getText={() => text} />
            <button type="button" className="primary" onClick={() => downloadNc(`O${project.prog}.nc`, text)}>
              저장(.nc)
            </button>
          </div>
        </div>
        <pre className="nc" aria-label="G코드">
          {lines.map((line, i) => (
            <span key={i} className={`ln${/M06/.test(line) ? ' tc' : ''}`}>
              <i>{i + 1}</i>
              {line}
              {showNotes && <em>{notes[i]}</em>}
            </span>
          ))}
        </pre>
      </div>
      <div className="card">
        <h3>공구별 요약</h3>
        <ToolSummary program={program} />
        <h3>프로그램 구성</h3>
        <ol className="steps">
          {outline.map((t) => (
            <li key={t}>
              <RichText text={t} />
            </li>
          ))}
        </ol>
      </div>
    </div>
  );
}

function ToolSummary({ program: { blocks, parsed, settings } }: { program: MillingProgram }) {
  const feed: Record<number, number> = {};
  for (const m of parsed.mot) if (m.type !== 'rapid') feed[m.tool] = (feed[m.tool] ?? 0) + m.len;
  return (
    <table>
      <thead>
        <tr>
          <th>공구</th>
          <th>이름</th>
          <th>가공</th>
          <th className="num">회전</th>
          <th className="num">이송</th>
          <th className="num">절삭길이</th>
          <th className="num">절삭시간</th>
          <th className="num">위치</th>
        </tr>
      </thead>
      <tbody>
        {blocks.map((b) => {
          const { t, pill } = toolOf(settings, b.tool),
            length = feed[b.tool] ?? 0;
          return (
            <tr key={b.start}>
              <td>
                <ToolPill no={b.tool} pill={pill} />
              </td>
              <td>
                {b.name} Ø{t.d}
              </td>
              <td>{b.desc}</td>
              <td className="num">S{t.S}</td>
              <td className="num">F{t.F}</td>
              <td className="num">{length.toFixed(0)} mm</td>
              <td className="num">{(length / t.F).toFixed(1)} 분</td>
              <td className="num">
                {b.start + 1}~{b.end + 1}행
              </td>
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}
