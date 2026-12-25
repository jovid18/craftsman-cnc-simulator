import { useEffect } from 'react';

// 보여 줄 것이 없는 탭은 잠근다. 주소나 뒤로 가기로 들어와도 첫 탭으로 보낸다
export function Tabs<T extends string>({
  tabs,
  current,
  locked,
  onChange,
}: {
  tabs: readonly (readonly [id: T, name: string])[];
  current: T;
  /** 잠근 탭과 그 까닭 */
  locked: { [K in T]?: string };
  onChange: (tab: T, replace?: boolean) => void;
}) {
  const first = tabs[0][0],
    leave = Boolean(locked[current]);
  useEffect(() => {
    if (leave) onChange(first, true);
  }, [leave, first, onChange]);
  return (
    <nav className="tabs">
      {tabs.map(([id, name]) => (
        <button
          key={id}
          type="button"
          className={id === current ? 'on' : ''}
          aria-current={id === current ? 'page' : undefined}
          disabled={Boolean(locked[id])}
          title={locked[id]}
          onClick={() => onChange(id)}
        >
          {name}
        </button>
      ))}
    </nav>
  );
}
