import type { ReactNode } from 'react';
import { DrawingView } from '@/app/components/DrawingTab';
import type { DrawingSource } from '@/app/hooks/use-drawing';

// 연 도면이 있으면 그것을, 없으면 형상의 치수로 그린 도면(children)을 보여 준다
export function Paper({ source, children }: { source: DrawingSource | null; children: ReactNode }) {
  return (
    <div className="paper">
      {source?.kind === 'pdf' && <DrawingView source={source} read={null} selected={null} onFix={() => {}} />}
      {source?.kind === 'image' && <img src={source.url} alt="도면" />}
      {!source && children}
    </div>
  );
}
