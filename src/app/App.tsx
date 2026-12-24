import { useEffect, useState } from 'react';
import { Header } from './components/Header';
import { loadJson, saveJson } from './libs/browser';
import { MACHINES, type Machine } from './models/machine';
import { MillingScreen } from './screens/milling';
import { TurningScreen } from './screens/turning';

const HASHES: Record<Machine, string> = { milling: '#/mill', turning: '#/lathe' };
const MACHINE_KEY = 'cncsim.machine';

const machineFromHash = () => (Object.keys(HASHES) as Machine[]).find((m) => HASHES[m] === location.hash);

// 주소가 먼저이고, 주소에 없으면 마지막에 쓰던 기계로 시작한다
function firstMachine(): Machine {
  const saved = loadJson<Machine>(MACHINE_KEY);
  return machineFromHash() ?? (saved && saved in MACHINES ? saved : 'milling');
}

export function App() {
  const [machine, setMachine] = useState(firstMachine);

  useEffect(() => {
    document.title = MACHINES[machine].title;
    saveJson(MACHINE_KEY, machine);
    if (location.hash !== HASHES[machine]) history.replaceState(null, '', HASHES[machine]);
  }, [machine]);

  useEffect(() => {
    const onHash = () => setMachine((m) => machineFromHash() ?? m);
    window.addEventListener('hashchange', onHash);
    return () => window.removeEventListener('hashchange', onHash);
  }, []);

  // 두 화면을 모두 켜 두어 기계를 바꿔도 하던 작업이 남는다
  return (
    <>
      <Header machine={machine} onChange={setMachine} />
      <MillingScreen active={machine === 'milling'} />
      <TurningScreen active={machine === 'turning'} />
    </>
  );
}
