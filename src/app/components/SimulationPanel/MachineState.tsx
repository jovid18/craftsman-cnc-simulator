import type { MachineStatus, Simulation } from '@/app/services/simulation';

const time = (seconds: number) => {
  const s = Math.max(0, seconds),
    m = Math.floor(s / 60);
  return `${m}분 ${(s - m * 60).toFixed(1).padStart(4, '0')}초`;
};

export function MachineState({ sim, status }: { sim: Simulation; status: MachineStatus }) {
  return (
    <div className="card">
      <h3>기계 상태</h3>
      <dl className="stat">
        <dt>이동</dt>
        <dd>{status.motion}</dd>
        <dt>주축</dt>
        <dd>{status.spindle}</dd>
        <dt>절삭유</dt>
        <dd>{status.coolant ? 'ON' : 'OFF'}</dd>
        <dt>시간</dt>
        <dd>
          {time(sim.progress)} / {time(sim.total)}
        </dd>
      </dl>
    </div>
  );
}
