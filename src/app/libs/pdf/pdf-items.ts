// @ts-nocheck 기존 HTML의 판독 계산을 그대로 옮긴 파일이다. 결과는 tests/run.py 채점으로 확인한다
import * as pdfjsLib from 'pdfjs-dist';
const tmul = (m, n) => [
  m[0] * n[0] + m[2] * n[1],
  m[1] * n[0] + m[3] * n[1],
  m[0] * n[2] + m[2] * n[3],
  m[1] * n[2] + m[3] * n[3],
  m[0] * n[4] + m[2] * n[5] + m[4],
  m[1] * n[4] + m[3] * n[5] + m[5],
];
export async function pdfItems(page) {
  const v1 = page.getViewport({ scale: 1 }),
    pk = 595 / Math.min(v1.width, v1.height),
    vp = page.getViewport({ scale: Math.abs(pk - 1) > 0.03 ? pk : 1 }),
    ol = await page.getOperatorList(),
    O = pdfjsLib.OPS,
    out = [];
  let st = { ctm: [1, 0, 0, 1, 0, 0], lw: 1 },
    pend = [],
    gCur = [0, 0],
    gStart = [0, 0];
  const fills = [];
  const stack = [];
  const STROKE = [O.stroke, O.closeStroke, O.fillStroke, O.eoFillStroke, O.closeFillStroke, O.closeEOFillStroke],
    DROP = [O.endPath, O.fill, O.eoFill];
  for (let i = 0; i < ol.fnArray.length; i++) {
    const fn = ol.fnArray[i],
      a = ol.argsArray[i];
    if (fn === O.save) stack.push({ ...st });
    else if (fn === O.restore) {
      if (stack.length) st = stack.pop();
    } else if (fn === O.transform) st.ctm = tmul(st.ctm, a);
    else if (fn === O.paintFormXObjectBegin) {
      stack.push({ ...st });
      if (a && a[0]) st.ctm = tmul(st.ctm, a[0]);
    } else if (fn === O.paintFormXObjectEnd) {
      if (stack.length) st = stack.pop();
    } else if (fn === O.setLineWidth) st.lw = a[0];
    else if (fn === O.setGState) {
      for (const kv of a[0] || []) if (kv[0] === 'LW') st.lw = kv[1];
    } else if (fn === O.constructPath) {
      const ops = a[0],
        cs = a[1],
        M = tmul(vp.transform, st.ctm),
        P = (x, y) => [M[0] * x + M[2] * y + M[4], M[1] * x + M[3] * y + M[5]];
      let k = 0,
        cur = gCur,
        start = gStart,
        poly = null;
      /* 큰 도면은 경로가 여러 조각으로 나뉘어 옴 → 앞 조각 끝점에서 이어 그림 */ const sub = [],
        flush = () => {
          if (poly && poly.length > 1) sub.push(poly);
          poly = null;
        };
      for (const op of ops) {
        if (op === O.moveTo) {
          flush();
          cur = [cs[k++], cs[k++]];
          start = cur;
          poly = [P(cur[0], cur[1])];
        } else if (op === O.lineTo) {
          const p = [cs[k++], cs[k++]];
          if (!poly) poly = [P(cur[0], cur[1])];
          poly.push(P(p[0], p[1]));
          cur = p;
        } else if (op === O.curveTo || op === O.curveTo2 || op === O.curveTo3) {
          let c1, c2, p;
          if (op === O.curveTo) {
            c1 = [cs[k++], cs[k++]];
            c2 = [cs[k++], cs[k++]];
            p = [cs[k++], cs[k++]];
          } else if (op === O.curveTo2) {
            c1 = cur;
            c2 = [cs[k++], cs[k++]];
            p = [cs[k++], cs[k++]];
          } else {
            c1 = [cs[k++], cs[k++]];
            p = [cs[k++], cs[k++]];
            c2 = p;
          }
          if (!poly) poly = [P(cur[0], cur[1])];
          for (let j = 1; j <= 8; j++) {
            const t = j / 8,
              u = 1 - t;
            poly.push(
              P(
                u * u * u * cur[0] + 3 * u * u * t * c1[0] + 3 * u * t * t * c2[0] + t * t * t * p[0],
                u * u * u * cur[1] + 3 * u * u * t * c1[1] + 3 * u * t * t * c2[1] + t * t * t * p[1],
              ),
            );
          }
          cur = p;
        } else if (op === O.closePath) {
          if (poly) poly.push(P(start[0], start[1]));
          cur = start;
          flush();
        } else if (op === O.rectangle) {
          flush();
          const x = cs[k++],
            y = cs[k++],
            w = cs[k++],
            h = cs[k++];
          sub.push([P(x, y), P(x + w, y), P(x + w, y + h), P(x, y + h), P(x, y)]);
          cur = start = [x, y];
        }
      }
      flush();
      gCur = cur;
      gStart = start;
      const sc = Math.sqrt(Math.abs(st.ctm[0] * st.ctm[3] - st.ctm[1] * st.ctm[2])) * vp.scale;
      for (const p of sub) pend.push({ w: Math.round(st.lw * sc * 1000) / 1000, p });
    } else if (STROKE.includes(fn)) {
      out.push(...pend);
      pend = [];
    } else if (DROP.includes(fn)) {
      if (fn !== O.endPath) fills.push(...pend.map((x) => ({ ...x, f: 1 })));
      pend = [];
    }
  }
  const tc = await page.getTextContent();
  const texts = tc.items
    .map((t) => {
      const m = tmul(vp.transform, t.transform);
      return {
        s: (t.str || '').trim(),
        x: m[4],
        y: m[5],
        a: (Math.atan2(m[1], m[0]) * 180) / Math.PI,
        h: Math.hypot(m[2], m[3]) * 0.72,
        w: t.width * vp.scale,
        vert: Math.abs(t.transform[1]) > Math.abs(t.transform[0]),
      };
    })
    .filter((t) => t.s);
  return { items: out, fills, texts, W: vp.width, H: vp.height };
}
