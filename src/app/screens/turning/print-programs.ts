import type { Operation } from '@/app/models/turning-project';
import { drawPreview } from '@/app/services/turning/preview';
import { programNumber } from '@/app/services/turning/project';
import type { Turning } from './use-turning';

const STYLE = `body{font:12px "Malgun Gothic",sans-serif;margin:18px;color:#111}h2{font-size:15px;margin:16px 0 6px}
table{border-collapse:collapse;width:100%}td{border-bottom:1px solid #ddd;padding:2px 6px;vertical-align:top}
td.c{font-family:Consolas,monospace;white-space:pre;width:1%}td.ln{color:#999;width:1%;text-align:right}
img{max-width:100%;border:1px solid #ccc}.cols{display:grid;grid-template-columns:1fr 1fr;gap:16px}
@media print{.cols{display:block}}`;

function previewImage({ project, geometry }: Turning): string {
  const cv = document.createElement('canvas');
  cv.style.cssText = 'position:absolute;left:-9999px;width:1100px;height:540px';
  document.body.appendChild(cv);
  drawPreview(cv, project, geometry);
  const url = cv.toDataURL('image/png');
  cv.remove();
  return url;
}

function programTable(doc: Document, { lines, texts }: Turning, op: Operation) {
  const table = doc.createElement('table');
  const rows = lines[op] ?? texts[op].split(/\r?\n/).map((code) => [code, '']);
  rows.forEach(([code, note], i) => {
    const row = table.insertRow();
    row.insertCell().className = 'ln';
    row.insertCell().className = 'c';
    row.insertCell();
    [String(i + 1), code, note].forEach((text, k) => (row.cells[k].textContent = text));
  });
  return table;
}

// 완성 형상과 1·2차 프로그램을 새 창에 펴고 인쇄한다. 팝업이 막혀 있으면 false
export function printPrograms(turning: Turning): boolean {
  const win = window.open('', '_blank');
  if (!win) return false;
  const doc = win.document;
  doc.title = 'CNC 선반 프로그램';
  const style = doc.createElement('style');
  style.textContent = STYLE;
  const heading = (text: string) => {
    const h = doc.createElement('h2');
    h.textContent = text;
    return h;
  };
  const image = doc.createElement('img');
  image.src = previewImage(turning);
  const cols = doc.createElement('div');
  cols.className = 'cols';
  for (const op of [1, 2] as const) {
    const col = doc.createElement('div');
    const number = programNumber(turning.project.s[`o${op}`]);
    col.append(heading(`${op}차 가공 (${number})`), programTable(doc, turning, op));
    cols.append(col);
  }
  doc.head.append(style);
  doc.body.append(heading('완성 형상'), image, cols);
  setTimeout(() => win.print(), 300);
  return true;
}
