import { ToolPill } from '@/app/components/SimulationPanel';
import type { ToolUse } from '@/app/services/simulation';

export function ToolSummary({ tools }: { tools: ToolUse[] }) {
  return (
    <table className="toolsummary">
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
        {tools.map((t) => (
          <tr key={t.start}>
            <td>
              <ToolPill no={t.no} pill={t.pill} />
            </td>
            <td>{t.name}</td>
            <td>{t.work}</td>
            <td className="num">{t.spindle}</td>
            <td className="num">{t.feed}</td>
            <td className="num">{t.length.toFixed(0)} mm</td>
            <td className="num">{(t.seconds / 60).toFixed(1)} 분</td>
            <td className="num">
              {t.start + 1}~{t.end + 1}행
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}
