import { useState } from 'react';
import { MACHINES, type Machine } from '@/app/models/machine';
import { MillingGrader } from './MillingGrader';
import { TurningGrader } from './TurningGrader';

export function GraderApp() {
  const [machine, setMachine] = useState<Machine>('milling');
  return (
    <>
      <header className="top">
        <div className="brand">
          <div className="logo">채점</div>
          <div>
            <h1>G코드 채점기</h1>
            <p>모의 정답과 학생 G코드를 끝까지 가공해 보고 결과물을 비교합니다</p>
          </div>
        </div>
        <div className="machine-toggle" role="group" aria-label="기계 선택">
          {(Object.keys(MACHINES) as Machine[]).map((m) => (
            <button key={m} type="button" aria-pressed={m === machine} onClick={() => setMachine(m)}>
              {MACHINES[m].name}
            </button>
          ))}
        </div>
      </header>
      {/* 기계를 바꿔도 쓰던 내용이 남도록 숨기기만 한다 */}
      <div hidden={machine !== 'milling'}>
        <MillingGrader />
      </div>
      <div hidden={machine !== 'turning'}>
        <TurningGrader />
      </div>
    </>
  );
}
