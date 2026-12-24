import type { TurningProject } from '@/app/models/turning-project';
import { outlinePath } from '@/app/services/turning/preview';

export function PresetThumbnail({ project }: { project: TurningProject }) {
  const length = project.s.partL;
  return (
    <svg viewBox={`${-length - 2} -27 ${length + 4} 54`} aria-hidden="true">
      <path d={outlinePath(project)} fill="#dfe6ef" stroke="#1b2230" strokeWidth=".8" />
      <path d={`M${-length - 2} 0H2`} stroke="#d9485f" strokeWidth=".5" strokeDasharray="6 2 1 2" />
    </svg>
  );
}
