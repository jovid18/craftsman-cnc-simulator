import type { DrawingPage, ReadFix, ReadIssue, ReadLabel, ReadPath, ReadResult } from '@/app/models/drawing';

export const HOLD_MESSAGE =
  '도면에서 확인할 곳이 남아 있어 G코드를 내보내지 않습니다. 도면 화면의 목록을 확인하고 [확인했습니다 → G코드 만들기]를 누르세요.';

// 엔진이 예상하지 못한 모양에서 멈춘 경우는 알기 쉬운 말로
export function describeReadError(e: unknown): string {
  if (!(e instanceof Error)) return String(e);
  return /^(Type|Range|Reference)Error$/.test(e.name)
    ? '외형선·단면도의 구조를 알아보지 못했습니다. 이 프로그램이 아는 형식의 도면이 아닐 수 있습니다.'
    : e.message;
}

export const failedRead = (page: DrawingPage, fail: string): ReadResult<never> => ({
  page,
  fail,
  issues: [],
  labels: [],
  paths: [],
  info: [],
  project: null,
});

export const normalizeReading = (s: string): string =>
  s
    .trim()
    .replace(/\s/g, '')
    .replace(/[øØφΦ⌀]/g, '∅')
    .replace(/,/g, '.')
    .replace(/x|×/g, 'X')
    .replace(/^(\d-)?(sr|r|c|m)/i, (m) => m.toUpperCase())
    .replace(/도$/, '°');

export type FixTarget = ReadLabel | { x: number; y: number; add: true };

// 숫자 고치기·넣기·지우기(빈칸). 같은 자리를 다시 고치면 앞의 것을 바꾼다
export function addFix(fixes: ReadFix[], target: FixTarget, text: string, angle?: number): ReadFix[] {
  const label = 's' in target ? target : null;
  const at = label?.key ?? target;
  const s = normalizeReading(text);
  if (fixes.some((f) => f.x === at.x && f.y === at.y))
    return fixes.map((f) => (f.x === at.x && f.y === at.y ? { ...f, s } : f));
  return [...fixes, { x: at.x, y: at.y, s, a: angle ?? label?.a ?? 0, add: Boolean(target.add || label?.key?.add) }];
}

export function findLabel(labels: ReadLabel[], x: number, y: number): ReadLabel | null {
  let best: { label: ReadLabel; d: number } | null = null;
  for (const label of labels) {
    const a = (label.a * Math.PI) / 180,
      u = (x - label.x) * Math.cos(a) + (y - label.y) * Math.sin(a),
      v = -(x - label.x) * Math.sin(a) + (y - label.y) * Math.cos(a),
      d = Math.hypot(u, v);
    if (Math.abs(u) < label.w / 2 + 2.5 && Math.abs(v) < label.h / 2 + 2.5 && (!best || d < best.d))
      best = { label, d };
  }
  return best?.label ?? null;
}

const PATH_COLOR: Record<ReadPath['kind'], string> = {
  boss: 'rgba(31,99,214,.62)',
  pocket: 'rgba(20,150,80,.62)',
  hole: 'rgba(216,69,47,.75)',
  chuck: 'rgba(130,80,200,.62)',
  body: 'rgba(31,99,214,.62)',
  thread: 'rgba(230,130,0,.75)',
};

export interface Overlay {
  page: DrawingPage;
  labels: ReadLabel[];
  paths: ReadPath[];
  issues: ReadIssue[];
}

// 도면 위에 읽은 윤곽선·숫자 상자·확인할 곳 번호를 겹쳐 그린다. 캔버스 크기는 도면 그림과 같아야 한다
export function drawOverlay(
  cv: HTMLCanvasElement,
  { page, labels, paths, issues }: Overlay,
  selected: ReadLabel | null,
) {
  const c = cv.getContext('2d');
  if (!c) return;
  const k = cv.width / page.W;
  c.setTransform(k, 0, 0, k, 0, 0);
  c.clearRect(0, 0, page.W, page.H);
  c.lineJoin = c.lineCap = 'round';
  for (const p of paths) {
    c.strokeStyle = PATH_COLOR[p.kind];
    c.lineWidth = 2.6;
    c.beginPath();
    p.pts.forEach((q, i) => (i ? c.lineTo(q[0], q[1]) : c.moveTo(q[0], q[1])));
    c.stroke();
  }
  for (const l of labels) {
    c.save();
    c.translate(l.x, l.y);
    c.rotate((l.a * Math.PI) / 180);
    c.lineWidth = 0.8;
    c.strokeStyle = l.man ? '#7a2fd0' : l.used ? 'rgba(26,127,55,.75)' : '#e07b00';
    c.fillStyle = selected === l ? 'rgba(255,210,0,.45)' : l.used ? 'rgba(26,127,55,.07)' : 'rgba(224,123,0,.18)';
    c.beginPath();
    c.rect(-l.w / 2 - 1, -l.h / 2 - 1.2, l.w + 2, l.h + 2.4);
    c.fill();
    c.stroke();
    if (l.man) {
      c.fillStyle = '#7a2fd0';
      c.font = 'bold 7px sans-serif';
      c.textAlign = 'center';
      c.fillText(l.s, 0, -l.h / 2 - 2.5);
    }
    c.restore();
  }
  issues.forEach((q, i) => {
    if (q.x == null || q.y == null) return;
    c.lineWidth = 1.4;
    c.strokeStyle = '#d11';
    c.beginPath();
    c.arc(q.x, q.y, 8, 0, 7);
    c.stroke();
    c.fillStyle = '#d11';
    c.beginPath();
    c.arc(q.x + 8, q.y - 8, 5.2, 0, 7);
    c.fill();
    c.fillStyle = '#fff';
    c.font = 'bold 7px sans-serif';
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.fillText(String(i + 1), q.x + 8, q.y - 7.7);
    c.textBaseline = 'alphabetic';
  });
}
