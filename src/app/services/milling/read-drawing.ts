import type { DrawingPage, ReadIssue, ReadRequest, ReadResult } from '@/app/models/drawing';
import type { MillingProject, MillingSettings } from '@/app/models/milling-project';
import { fitScale } from '../drawing/drawing-reader';
import { describeReadError, failedRead } from '../drawing/read-result';
import { buildMilling } from './build';
import { pdfToProject } from './drawing-to-project';

const pageText = (page: DrawingPage) =>
  page.texts
    .map((t) => t.s)
    .join('')
    .replace(/\s/g, '');

// 표제란 글자로 도면 종류를 본다. 밀링 도면이 아니면 안내를 돌려준다
export function wrongMillingDrawing(page: DrawingPage): string {
  const t = pageText(page);
  if (/선반/.test(t) && !/밀링|머시닝/.test(t)) return '선반 도면입니다. 화면 위의 [선반]을 누르고 여세요.';
  if (/범용밀링/.test(t) && !/컴퓨터응용|머시닝/.test(t))
    return '범용밀링 도면입니다. 머시닝센터(컴퓨터응용밀링) 도면을 여세요.';
  return '';
}

function drawingNumber(page: DrawingPage): number {
  const t = page.texts.find((t) => /^\d{1,2}$/.test(t.s) && t.x > page.W * 0.8 && t.y < page.H * 0.09);
  return t ? +t.s : 0;
}

const signed = (v: number) => (v > 0 ? '+' : '−') + Math.abs(v).toFixed(2);

export function readMillingDrawing(
  request: ReadRequest,
  settings: MillingSettings,
  build = buildMilling,
): ReadResult<MillingProject> {
  const page: DrawingPage = fitScale(request.page);
  const wrong = wrongMillingDrawing(page);
  if (wrong) return failedRead(page, wrong);
  // 판독 엔진(@ts-nocheck)의 결과라 모양을 적지 않는다
  let r: any;
  try {
    r = pdfToProject(
      { ...page, fix: request.fixes },
      drawingNumber(page) || request.pageNo,
      request.fileName.replace(/\.pdf$/i, ''),
    );
  } catch (e) {
    console.error(e);
    return failedRead(page, describeReadError(e));
  }
  const project: MillingProject = { ...r.prj, importWarn: r.warn };
  const built = build(project, settings);
  if (!built.ok)
    return {
      ...failedRead(page, `읽은 형상으로 공구 경로를 만들지 못했습니다. ${built.errors.join(' ')}`),
      labels: r.view.labels,
      paths: r.view.paths,
    };
  return {
    page,
    fail: '',
    issues: listIssues(r),
    labels: r.view.labels,
    paths: r.view.paths,
    info: [],
    project,
  };
}

function listIssues(r: any): ReadIssue[] {
  const at = (x: number, y: number) => {
    const q = r.view.pt([x, y]);
    return { x: q[0], y: q[1] };
  };
  const issues: ReadIssue[] = [];
  for (const c of r.sol.conf) {
    let where: { x?: number; y?: number } = c.P ? at(c.P[0], c.P[1]) : {};
    if (c.e) {
      const middle = (c.e.d.a + c.e.d.b) / 2;
      where = c.ax === 'Y' ? { x: c.e.d.v, y: middle } : { x: middle, y: c.e.d.v };
    }
    issues.push({
      ...where,
      msg: c.t.startsWith('치수')
        ? `${c.t}: 다른 치수로 계산한 값과 ${signed(-c.r)}mm 어긋납니다. 도면의 치수끼리 맞지 않거나 숫자를 잘못 읽었습니다.`
        : `${c.t}: 여기는 치수대로 이으면 ${Math.abs(c.r).toFixed(2)}mm 어긋납니다.`,
    });
  }
  for (const a of r.sol.apart)
    issues.push({
      ...at(a.P[0], a.P[1]),
      msg: `치수 ${a.s}: 그림에서는 옆의 점과 같은 높이인데 적힌 치수로는 다릅니다. 적힌 치수를 따랐으니 도면과 비교해 보세요.`,
    });
  for (const a of r.ask)
    issues.push({
      ...(a.x != null ? at(a.x, a.y) : {}),
      msg: `${a.t}: 도면의 치수만으로는 정해지지 않아 그림에서 잰 ${a.v}(으)로 정했습니다.`,
    });
  for (const u of r.sol.un)
    issues.push({ ...at(u.p[0], u.p[1]), msg: `“${u.s}” 글자가 어디를 가리키는지 찾지 못했습니다.` });
  for (const w of r.warn) issues.push({ msg: w });
  return issues;
}
