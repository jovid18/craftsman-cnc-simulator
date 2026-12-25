import { useEffect, useState } from 'react';
import { loadJson, saveJson } from '@/app/libs/browser';
import { MACHINES, type Machine } from '@/app/models/machine';
import { type MillingTab, ROUTES, type TurningTab } from '@/app/models/routes';

interface Tabs {
  milling: MillingTab;
  turning: TurningTab;
}
interface Route {
  machine: Machine;
  /** 기계마다 보고 있던 탭. 기계를 바꿨다가 돌아오면 그 탭이 나온다 */
  tabs: Tabs;
}
const MACHINE_KEY = 'cncsim.machine';
const BASE = import.meta.env.BASE_URL;

const urlOf = (machine: Machine, tab: string) => `${BASE}${ROUTES[machine].path}/${tab}`;

function fromUrl(): { machine: Machine; tab: string } | null {
  for (const machine of Object.keys(ROUTES) as Machine[])
    for (const [tab] of ROUTES[machine].tabs) if (location.pathname === urlOf(machine, tab)) return { machine, tab };
  return null;
}

const follow = (route: Route): Route => {
  const at = fromUrl();
  return at ? { machine: at.machine, tabs: { ...route.tabs, [at.machine]: at.tab } } : route;
};

// 주소가 먼저이고, 주소에 없으면 마지막에 쓰던 기계로 시작한다
function firstRoute(): Route {
  const saved = loadJson<Machine>(MACHINE_KEY);
  return follow({
    machine: saved && saved in MACHINES ? saved : 'milling',
    tabs: { milling: 'drawing', turning: 'drawing' },
  });
}

function go(url: string, replace = false) {
  if (location.pathname === url) return;
  if (replace) history.replaceState(null, '', url);
  else history.pushState(null, '', url);
}

export function useRoute() {
  const [route, setRoute] = useState(firstRoute);
  const { machine, tabs } = route;
  const tab = tabs[machine];

  useEffect(() => {
    const name = ROUTES[machine].tabs.find(([id]) => id === tab)![1].slice(2);
    document.title = `${name} · ${MACHINES[machine].title}`;
    saveJson(MACHINE_KEY, machine);
    if (!fromUrl()) history.replaceState(null, '', urlOf(machine, tab));
  }, [machine, tab]);

  useEffect(() => {
    const onPop = () => setRoute(follow);
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, []);

  return {
    machine,
    tabs,
    openMachine: (next: Machine) => {
      go(urlOf(next, tabs[next]));
      setRoute({ machine: next, tabs });
    },
    openTab: <M extends Machine>(of: M, next: Tabs[M], replace?: boolean) => {
      // 파일을 여는 사이 다른 기계로 갔으면 탭만 바꿔 둔다
      if (fromUrl()?.machine === of) go(urlOf(of, next), replace);
      setRoute((r) => ({ ...r, tabs: { ...r.tabs, [of]: next } }));
    },
  };
}
