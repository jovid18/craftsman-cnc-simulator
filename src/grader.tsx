import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { GraderApp } from './app/screens/grader';
import './assets/styles/index.css';
import './assets/styles/grader.css';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <GraderApp />
  </StrictMode>,
);
