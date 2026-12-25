import { Header } from './components/Header';
import { useRoute } from './hooks/use-route';
import { MillingScreen } from './screens/milling';
import { TurningScreen } from './screens/turning';

export function App() {
  const { machine, tabs, openMachine, openTab } = useRoute();
  // 두 화면을 모두 켜 두어 기계를 바꿔도 하던 작업이 남는다
  return (
    <>
      <Header machine={machine} onChange={openMachine} />
      <MillingScreen
        active={machine === 'milling'}
        tab={tabs.milling}
        setTab={(tab, replace) => openTab('milling', tab, replace)}
      />
      <TurningScreen
        active={machine === 'turning'}
        tab={tabs.turning}
        setTab={(tab, replace) => openTab('turning', tab, replace)}
      />
    </>
  );
}
