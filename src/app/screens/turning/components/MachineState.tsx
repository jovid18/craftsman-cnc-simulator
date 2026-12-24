import { fmt } from '@/app/services/turning/geometry';
import type { MotionKind } from '@/app/services/turning/nc-runner';
import type { TurningSimulation } from '@/app/services/turning/simulation';

const KIND: Record<MotionKind, string> = {
  rapid: '급속 G00',
  feed: '절삭 이송',
  thread: '나사 절삭',
  dwell: '드웰',
  stop: '정지',
};

const time = (seconds: number) => {
  const s = Math.max(0, seconds),
    m = Math.floor(s / 60);
  return `${m}분 ${(s - m * 60).toFixed(1).padStart(4, '0')}초`;
};

export function MachineState({ sim }: { sim: TurningSimulation }) {
  const { current, finished, pos, progress, total, warnings, hits } = sim;
  const m = finished ? null : current;

  const motion = () => {
    if (!current) return '대기';
    if (!m) return '가공 완료';
    const feed = m.kind === 'thread' ? m.lead : m.F;
    return KIND[m.kind] + (m.kind === 'rapid' || m.kind === 'stop' ? '' : ` F${fmt(feed ?? 0)}`);
  };
  const spindle = () => {
    if (!m) return '-';
    const rpm = Math.round(Math.min(m.smax, (1000 * m.S) / (Math.PI * Math.max(Math.abs(pos.r) * 2, 1))));
    const speed = m.css ? `${rpm} rpm (G96 S${fmt(m.S)})` : m.S ? `${fmt(m.S)} rpm` : '-';
    return speed + (m.sp ? '' : ' · 정지');
  };
  return (
    <div className="card">
      <h3>기계 상태</h3>
      <dl className="stat">
        <dt>이동</dt>
        <dd>{motion()}</dd>
        <dt>주축</dt>
        <dd>{spindle()}</dd>
        <dt>절삭유</dt>
        <dd>{m?.cool ? 'ON' : 'OFF'}</dd>
        <dt>시간</dt>
        <dd>
          {time(progress)} / {time(total)}
        </dd>
      </dl>
      <div className="msgs">
        {[...warnings.map((w) => ['warn', w] as const), ...hits.map((w) => ['err', w] as const)].map(([level, w]) => (
          <div key={`${level}${w.line}${w.msg}`} className={`msg ${level}`}>
            {w.line + 1}행: {w.msg}
          </div>
        ))}
      </div>
    </div>
  );
}
