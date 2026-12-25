import { useEffect } from 'react';

// 보여 줄 것이 없는 탭은 잠근다. 주소나 뒤로 가기로 들어와도 첫 탭으로 보낸다
export function Tabs<T extends string>({
  tabs,
  current,
  locked,
  common,
  onChange,
}: {
  tabs: readonly (readonly [id: T, name: string])[];
  current: T;
  /** 잠근 탭과 그 까닭 */
  locked: { [K in T]?: string };
  /** 도면과 상관없이 함께 쓰는 설정. 작업 순서와 떨어뜨려 오른쪽 끝에 둔다 */
  common?: T;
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
          className={`${id === current ? 'on' : ''}${id === common ? ' common' : ''}`}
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
