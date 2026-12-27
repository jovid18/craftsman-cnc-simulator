import TaskWorker from './task-worker.ts?worker&inline';

// 채점기는 HTML 파일 하나라 작업자를 따로 불러올 수 없다. vite.grader.config.ts가 create-worker 대신 넣는다
export const createWorker = () => new TaskWorker();
