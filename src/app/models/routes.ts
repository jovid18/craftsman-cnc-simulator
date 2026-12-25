// 화면마다의 주소. 빌드할 때 vite.config.ts도 읽으므로 브라우저 값을 쓰지 않는다
export const ROUTES = {
  milling: {
    path: 'mill',
    tabs: [
      ['drawing', '① 도면 입력'],
      ['shape', '② 형상'],
      ['gcode', '③ G코드'],
      ['simulation', '④ 가공 시뮬레이션'],
      ['edgecam', '⚙ 엣지캠 설정'],
    ],
  },
  turning: {
    path: 'lathe',
    tabs: [
      ['drawing', '① 도면 입력'],
      ['shape', '② 형상'],
      ['gcode', '③ G코드'],
      ['simulation', '④ 가공 시뮬레이션'],
      ['conditions', '⚙ 절삭 조건'],
    ],
  },
} as const;

export type MillingTab = (typeof ROUTES.milling.tabs)[number][0];
export type TurningTab = (typeof ROUTES.turning.tabs)[number][0];

export const PAGES = Object.values(ROUTES).flatMap(({ path, tabs }) => tabs.map(([tab]) => `${path}/${tab}`));
