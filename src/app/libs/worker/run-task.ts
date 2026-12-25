import type { Tasks } from '@/app/services/tasks';

type Name = keyof Tasks;
interface Reply {
  id: number;
  value?: unknown;
  error?: string;
}
interface Lane {
  worker: Worker;
  waiting: Map<number, { resolve: (value: never) => void; reject: (e: Error) => void }>;
}

// 일마다 작업자를 따로 둔다. G코드를 만드는 동안에도 도면을 읽을 수 있다
const lanes = new Map<Name, Lane>();
let nextId = 0;

function startLane(name: Name): Lane {
  const worker = new Worker(new URL('./task-worker.ts', import.meta.url), { type: 'module' });
  const lane: Lane = { worker, waiting: new Map() };
  worker.onmessage = ({ data }: MessageEvent<Reply>) => {
    const task = lane.waiting.get(data.id);
    lane.waiting.delete(data.id);
    if (data.error != null) task?.reject(new Error(data.error));
    else task?.resolve(data.value as never);
  };
  // 작업자를 불러오지 못했거나 멈췄다. 기다리던 일을 모두 실패로 끝내고 다음에 새로 띄운다
  worker.onerror = () => stopLane(name, '계산 프로그램을 불러오지 못했습니다. 새로고침해 주세요.');
  lanes.set(name, lane);
  return lane;
}

function stopLane(name: Name, reason: string) {
  const lane = lanes.get(name);
  if (!lane) return;
  lanes.delete(name);
  lane.worker.terminate();
  for (const task of lane.waiting.values()) task.reject(new Error(reason));
}

// 필요 없어진 계산을 멈춘다. 새 계산이 앞의 것을 기다리지 않게 한다
export function cancelTask(name: Name) {
  if (lanes.get(name)?.waiting.size) stopLane(name, '취소했습니다');
}

export async function runTask<K extends Name>(name: K, ...args: Parameters<Tasks[K]>): Promise<ReturnType<Tasks[K]>> {
  // 테스트 환경에는 Worker가 없다
  if (typeof Worker === 'undefined') {
    const { tasks } = await import('@/app/services/tasks');
    const run = tasks[name] as unknown as (...a: Parameters<Tasks[K]>) => ReturnType<Tasks[K]>;
    return run(...args);
  }
  const lane = lanes.get(name) ?? startLane(name);
  const id = nextId++;
  return new Promise((resolve, reject) => {
    lane.waiting.set(id, { resolve, reject });
    lane.worker.postMessage({ id, name, args });
  });
}
