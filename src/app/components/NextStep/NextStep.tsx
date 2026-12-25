// 다음 탭으로 간다. 갈 수 없으면 까닭(locked)을 보여 준다
export function NextStep({ name, locked, onClick }: { name: string; locked?: string; onClick: () => void }) {
  return (
    <button type="button" className="small primary" disabled={Boolean(locked)} title={locked} onClick={onClick}>
      다음: {name} →
    </button>
  );
}
