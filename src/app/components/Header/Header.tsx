import { MACHINES, type Machine } from '@/app/models/machine';

export function Header({ machine, onChange }: { machine: Machine; onChange: (machine: Machine) => void }) {
  const { logo, title, subtitle } = MACHINES[machine];
  return (
    <header className="top">
      <div className="brand">
        <div className="logo">{logo}</div>
        <div>
          <h1>{title}</h1>
          <p>{subtitle}</p>
        </div>
      </div>
      <div className="machine-toggle" role="group" aria-label="기계 선택">
        {(Object.keys(MACHINES) as Machine[]).map((m) => (
          <button key={m} type="button" aria-pressed={m === machine} onClick={() => onChange(m)}>
            {MACHINES[m].name}
          </button>
        ))}
      </div>
    </header>
  );
}
