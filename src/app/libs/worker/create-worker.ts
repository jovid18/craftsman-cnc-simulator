export const createWorker = () => new Worker(new URL('./task-worker.ts', import.meta.url), { type: 'module' });
