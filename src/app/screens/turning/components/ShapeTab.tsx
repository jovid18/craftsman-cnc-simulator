import type { ReactNode } from 'react';
import { useCanvas } from '@/app/hooks/use-canvas';
import { drawPreview } from '@/app/services/turning/preview';
import type { Turning } from '../use-turning';
import { DrawingConditions } from './ConditionForm';
import { ChuckHelper, StepHelper } from './ShapeHelpers';
import { GrooveTable, SegmentTable, ThreadTable } from './ShapeTables';

export function ShapeTab({ turning, next }: { turning: Turning; next: ReactNode }) {
  const { project, geometry, messages, title, notice, changeProject } = turning;
  const canvas = useCanvas((cv) => drawPreview(cv, project, geometry));
  const form = { project, onChange: changeProject };
  return (
    <div className="shapegrid">
      <div className="left">
        <Panel title="사용 방법" sub="좌표를 직접 넣을 때" closed>
          <Guide />
        </Panel>
        <Panel title="기본 조건" sub="길이 · 주서 (mm)">
          <DrawingConditions settings={project.s} onChange={(s) => changeProject({ ...project, s })} />
        </Panel>
        <Panel title="1차 가공" sub="척킹부 · 도면 왼쪽을 돌려 물림">
          <ChuckHelper {...form} />
          <h4>형상 (1차 원점 = 도면 왼쪽 끝)</h4>
          <SegmentTable {...form} op={1} />
          <GrooveTable {...form} op={1} />
          <p className="hint">홈은 왼쪽 끝 Z를 넣습니다. 홈 바이트 폭 4mm보다 넓으면 한 번 더 가공합니다.</p>
        </Panel>
        <Panel title="2차 가공" sub="외곽 형상 · 홈 · 나사 (원점 = 도면 오른쪽 끝)">
          <StepHelper {...form} />
          <h4>외곽 형상 (X0 Z0 → 왼쪽으로)</h4>
          <SegmentTable {...form} op={2} />
          <GrooveTable {...form} op={2} />
          <ThreadTable {...form} />
          <p className="hint">나사 끝 Z에는 유효 나사부의 끝을 넣습니다. 보통 도피홈의 오른쪽 Z입니다.</p>
        </Panel>
      </div>
      <div className="card right">
        <div className="row spread">
          <h3>
            형상 <span className="muted">{project.no ? `공개도면 ${project.no}번` : title}</span>
          </h3>
          {next}
        </div>
        <canvas className="preview" ref={canvas} />
        <div className="legend">
          <span>
            <i className="stroke" style={{ background: '#1b2230' }} />
            완성 형상
          </span>
          <span>◆ 황삭·정삭 시작점</span>
          <span>● 홈 시작점</span>
          <span>▲ 나사 시작점</span>
          <span>①②… 형상 표의 점 번호</span>
        </div>
        <div className="msgs">
          {notice && <div className={`msg ${notice.level}`}>{notice.text}</div>}
          {messages
            .filter(([level]) => level !== 'ok')
            .map(([level, text], i) => (
              <div key={i} className={`msg ${level}`}>
                {text}
              </div>
            ))}
        </div>
      </div>
    </div>
  );
}

function Panel({
  title,
  sub,
  closed,
  children,
}: {
  title: string;
  sub: string;
  closed?: boolean;
  children: ReactNode;
}) {
  return (
    <details className="panel" open={!closed || undefined}>
      <summary>
        {title} <span className="sub">{sub}</span>
      </summary>
      <div className="pb">{children}</div>
    </details>
  );
}

function Guide() {
  return (
    <ol className="guide">
      <li>
        <b>1차 가공</b>: 도면 왼쪽(척킹부)을 180° 돌려 물린 상태입니다. 왼쪽 끝 = 1차 원점(Z0). 홈은 <b>홈의 왼쪽 Z</b>
        를 입력합니다.
      </li>
      <li>
        <b>2차 가공</b>: 도면 오른쪽 끝 = 원점(Z0). X0 Z0에서 시작하여 <b>왼쪽으로</b> 끝점 좌표(X=지름, Z)를 차례로
        입력합니다. 모서리의 모따기(C)·라운드(R)는 해당 점에 지정하면 자동 계산됩니다.
      </li>
      <li>
        볼록 원호 = <code>G03</code>, 오목 원호 = <code>G02</code>. 오목하게 파인 원호(R22 등)는 G71에서 자동으로 직선
        처리하고 정삭(T03) 후 별도로 가공합니다.
      </li>
      <li>
        홈(나사 도피홈 포함)은 형상에 넣지 말고 <b>홈 목록</b>에, 나사는 <b>나사 목록</b>에 입력합니다.
      </li>
    </ol>
  );
}
