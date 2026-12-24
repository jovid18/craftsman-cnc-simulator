import type { Tasks } from '@/app/services/tasks';

interface Reply {
  id: number;
  value?: unknown;
  error?: string;
}

let worker: Worker | null = null;
let nextId = 0;
const waiting = new Map<number, { resolve: (value: never) => void; reject: (e: Error) => void }>();

function startWorker(): Worker {
  const w = new Worker(new URL('./task-worker.ts', import.meta.url), { type: 'module' });
  w.onmessage = ({ data }: MessageEvent<Reply>) => {
    const task = waiting.get(data.id);
    waiting.delete(data.id);
    if (data.error != null) task?.reject(new Error(data.error));
    else task?.resolve(data.value as never);
  };
  // 작업자를 불러오지 못했거나 멈췄다. 기다리던 일을 모두 실패로 끝내고 다음에 새로 띄운다
  w.onerror = () => {
    for (const task of waiting.values())
      task.reject(new Error('계산 프로그램을 불러오지 못했습니다. 새로고침해 주세요.'));
    waiting.clear();
    w.terminate();
    worker = null;
  };
  return w;
}

export async function runTask<K extends keyof Tasks>(
  name: K,
  ...args: Parameters<Tasks[K]>
): Promise<ReturnType<Tasks[K]>> {
  // 테스트 환경에는 Worker가 없다
  if (typeof Worker === 'undefined') {
    const { tasks } = await import('@/app/services/tasks');
    const run = tasks[name] as unknown as (...a: Parameters<Tasks[K]>) => ReturnType<Tasks[K]>;
    return run(...args);
  }
  worker ??= startWorker();
  const id = nextId++;
  return new Promise((resolve, reject) => {
    waiting.set(id, { resolve, reject });
    worker!.postMessage({ id, name, args });
  });
}
