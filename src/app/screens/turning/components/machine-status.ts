import type { MachineStatus } from '@/app/services/simulation';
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

export function machineStatus(sim: TurningSimulation): MachineStatus {
  const { current, finished, pos } = sim;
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
  return { motion: motion(), spindle: spindle(), coolant: m?.cool ?? false };
}
