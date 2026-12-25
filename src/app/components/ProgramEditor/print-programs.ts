const STYLE = `body{font:12px "Malgun Gothic",sans-serif;margin:18px;color:#111}h2{font-size:15px;margin:16px 0 6px}
table{border-collapse:collapse;width:100%}td{border-bottom:1px solid #ddd;padding:2px 6px;vertical-align:top}
td.c{font-family:Consolas,monospace;white-space:pre;width:1%}td.ln{color:#999;width:1%;text-align:right}
img{max-width:100%;border:1px solid #ccc}.cols{display:grid;grid-template-columns:1fr 1fr;gap:16px}
@media print{.cols{display:block}}`;

export interface PrintedProgram {
  title: string;
  text: string;
  notes: string[] | null;
}

function shapeImage(draw: (cv: HTMLCanvasElement) => void, height: number): string {
  const cv = document.createElement('canvas');
  cv.style.cssText = `position:absolute;left:-9999px;width:1100px;height:${height}px`;
  document.body.appendChild(cv);
  draw(cv);
  const url = cv.toDataURL('image/png');
  cv.remove();
  return url;
}

function programTable(doc: Document, { text, notes }: PrintedProgram) {
  const table = doc.createElement('table');
  text.split(/\r?\n/).forEach((code, i) => {
    const row = table.insertRow();
    row.insertCell().className = 'ln';
    row.insertCell().className = 'c';
    row.insertCell();
    [String(i + 1), code, notes?.[i] ?? ''].forEach((s, k) => (row.cells[k].textContent = s));
  });
  return table;
}

// 완성 형상과 프로그램을 새 창에 펴고 인쇄한다. 팝업이 막혀 있으면 false
export function printPrograms({
  title,
  drawShape,
  height = 540,
  programs,
}: {
  title: string;
  drawShape: (cv: HTMLCanvasElement) => void;
  height?: number;
  programs: PrintedProgram[];
}): boolean {
  const win = window.open('', '_blank');
  if (!win) return false;
  const doc = win.document;
  doc.title = title;
  const style = doc.createElement('style');
  style.textContent = STYLE;
  const heading = (text: string) => {
    const h = doc.createElement('h2');
    h.textContent = text;
    return h;
  };
  const image = doc.createElement('img');
  image.src = shapeImage(drawShape, height);
  const cols = doc.createElement('div');
  if (programs.length > 1) cols.className = 'cols';
  for (const program of programs) {
    const col = doc.createElement('div');
    col.append(heading(program.title), programTable(doc, program));
    cols.append(col);
  }
  doc.head.append(style);
  doc.body.append(heading('완성 형상'), image, cols);
  setTimeout(() => win.print(), 300);
  return true;
}
