// Node에서는 pdfjs-dist(CommonJS)의 이름 붙은 export를 바로 가져올 수 없어 한 번 풀어 준다
import pdfjs from 'pdfjs-dist/legacy/build/pdf.js';

export const { getDocument, OPS } = pdfjs;
