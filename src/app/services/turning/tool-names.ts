import type { TurningToolKey } from '@/app/models/turning-project';

export const TOOL_NAMES: Record<TurningToolKey, string> = {
  rough: '황삭',
  finish: '정삭',
  groove: '홈',
  thread: '나사',
};
