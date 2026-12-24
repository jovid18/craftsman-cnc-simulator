export function Tabs<T extends string>({
  tabs,
  current,
  onChange,
}: {
  tabs: readonly (readonly [id: T, name: string])[];
  current: T;
  onChange: (tab: T) => void;
}) {
  return (
    <nav className="tabs">
      {tabs.map(([id, name]) => (
        <button
          key={id}
          type="button"
          className={id === current ? 'on' : ''}
          aria-current={id === current ? 'page' : undefined}
          onClick={() => onChange(id)}
        >
          {name}
        </button>
      ))}
    </nav>
  );
}
