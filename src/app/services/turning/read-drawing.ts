import type { DrawingPage, ReadRequest, ReadResult } from '@/app/models/drawing';
import type { TurningProject } from '@/app/models/turning-project';
import { describeReadError, failedRead } from '../drawing/read-result';
import { readLathe } from './drawing-to-project';
import { normalizeProject } from './project';

// 표제란 글자로 도면 종류를 본다. 선반 도면이 아니면 안내를 돌려준다
export function wrongTurningDrawing(page: DrawingPage): string {
  const t = page.texts
    .map((t) => t.s)
    .join('')
    .replace(/\s/g, '');
  return /밀링|머시닝/.test(t) && !/선반/.test(t) ? '밀링 도면입니다. 화면 위의 [밀링]을 누르고 여세요.' : '';
}

export function readTurningDrawing({ page, fixes }: ReadRequest): ReadResult<TurningProject> {
  const wrong = wrongTurningDrawing(page);
  if (wrong) return failedRead(page, wrong);
  // 판독 엔진(@ts-nocheck)의 결과라 모양을 적지 않는다
  let r: any;
  try {
    r = readLathe({ ...page, fix: fixes });
  } catch (e) {
    console.error(e);
    return failedRead(page, describeReadError(e));
  }
  const at = (q: any) => {
    if (q.z == null) return {};
    const p = r.view.pt(q.z, q.r);
    return { x: p[0], y: p[1] };
  };
  return {
    page,
    fail: '',
    issues: [
      ...r.ask.map((q: any) => ({
        ...at(q),
        msg: /어긋|안 맞/.test(q.t)
          ? `${q.t} (${q.v}). 숫자를 잘못 읽지 않았는지 보세요.`
          : `${q.t}: 도면의 치수만으로는 정해지지 않아 그림에서 잰 ${q.v}(으)로 정했습니다.`,
      })),
      ...r.warn.map((w: any) => ({ ...at(w), msg: w.t || w })),
    ],
    labels: r.view.labels,
    paths: r.view.paths,
    info: r.info.map((q: any) => q.t || q),
    project: normalizeProject(r.prj),
  };
}
