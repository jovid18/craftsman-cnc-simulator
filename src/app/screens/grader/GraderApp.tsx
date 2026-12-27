import { useState } from 'react';
import { MACHINES, type Machine } from '@/app/models/machine';
import { MillingGrader } from './MillingGrader';
import { TurningGrader } from './TurningGrader';

const ALL = Object.keys(MACHINES) as Machine[];

/** machines가 하나면 그 기계만 있는 채점기다 */
export function GraderApp({ machines = ALL }: { machines?: Machine[] }) {
  const [machine, setMachine] = useState(machines[0]);
  const only = machines.length === 1;
  return (
    <>
      <header className="top">
        <div className="brand">
          <div className="logo">채점</div>
          <div>
            <h1>{only && `${MACHINES[machine].name} `}G코드 채점기</h1>
            <p>모의 정답과 학생 G코드를 끝까지 가공해 보고 결과물을 비교합니다</p>
          </div>
        </div>
        {!only && (
          <div className="machine-toggle" role="group" aria-label="기계 선택">
            {machines.map((m) => (
              <button key={m} type="button" aria-pressed={m === machine} onClick={() => setMachine(m)}>
                {MACHINES[m].name}
              </button>
            ))}
          </div>
        )}
      </header>
      {/* 기계를 바꿔도 쓰던 내용이 남도록 숨기기만 한다 */}
      {machines.map((m) => (
        <div key={m} hidden={machine !== m}>
          {m === 'milling' ? <MillingGrader /> : <TurningGrader />}
        </div>
      ))}
    </>
  );
}
