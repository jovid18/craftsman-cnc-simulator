export const MACHINES = {
  milling: {
    name: '밀링',
    logo: 'MCT',
    title: '밀링 시뮬레이터',
    subtitle: '컴퓨터응용밀링기능사 · 머시닝센터 · FANUC G코드',
  },
  turning: {
    name: '선반',
    logo: '⌀',
    title: '선반 시뮬레이터',
    subtitle: '컴퓨터응용선반기능사 · CNC 선반 · FANUC G코드',
  },
} as const;
export type Machine = keyof typeof MACHINES;
