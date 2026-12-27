import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { MACHINES, type Machine } from './app/models/machine';
import { GraderApp } from './app/screens/grader';
import './assets/styles/index.css';
import './assets/styles/grader.css';

// 빌드의 --mode가 기계 이름이면 그 기계만 넣는다
const only = (Object.keys(MACHINES) as Machine[]).filter((m) => m === import.meta.env.MODE);

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <GraderApp machines={only.length ? only : undefined} />
  </StrictMode>,
);
