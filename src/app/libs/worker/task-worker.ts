import { tasks } from '@/app/services/tasks';

self.onmessage = ({ data }: MessageEvent<{ id: number; name: keyof typeof tasks; args: unknown[] }>) => {
  try {
    const run = tasks[data.name] as (...args: unknown[]) => unknown;
    self.postMessage({ id: data.id, value: run(...data.args) });
  } catch (e) {
    self.postMessage({ id: data.id, error: e instanceof Error ? e.message : String(e) });
  }
};
