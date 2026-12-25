// 사용: node tests/.build/readpdf.js <mill|lathe> file.pdf [쪽 ...]   → 앱의 판독·생성 코드로 읽어 쪽마다 JSON 한 줄
// {page, ok, fail, issues[], info[], prj, nc}   ok=false: 읽지 못함(사유 fail). issues가 비어 있지 않으면 G코드가 막힌 상태.
import { readFileSync } from 'node:fs';
import * as pdfjs from 'pdfjs-dist';
import { pdfItems } from '@/app/libs/pdf/pdf-items';
import type { ReadRequest, ReadResult } from '@/app/models/drawing';
import { buildMilling } from '@/app/services/milling/build';
import { readMillingDrawing } from '@/app/services/milling/read-drawing';
import { DEF_SET } from '@/app/services/milling/settings';
import { generate } from '@/app/services/turning/gcode';
import { readTurningDrawing } from '@/app/services/turning/read-drawing';

const [, , kind, file, ...pageArgs] = process.argv;
const log = console.log;
console.log = console.warn = console.error = () => {};

type Reading = { result: ReadResult<unknown>; nc: string };

function readMill(request: ReadRequest): Reading {
  const result = readMillingDrawing(request);
  if (!result.project) return { result, nc: '' };
  const build = buildMilling(result.project, structuredClone(DEF_SET));
  if (build.ok) return { result, nc: build.program.text };
  const fail = `읽은 형상으로 공구 경로를 만들지 못했습니다. ${build.errors.join(' ')}`;
  return { result: { ...result, fail, issues: [], project: null }, nc: '' };
}

function readLathe(request: ReadRequest): Reading {
  const result = readTurningDrawing(request);
  if (!result.project) return { result, nc: '' };
  const { op1, op2 } = generate(result.project);
  return { result, nc: [op1, op2].map((lines) => lines.map(([code]) => code).join('\n')).join('\n') };
}

const read = kind === 'mill' ? readMill : readLathe;
const pdf = await pdfjs.getDocument({ data: new Uint8Array(readFileSync(file)), isEvalSupported: false }).promise;
const pages = pageArgs.length ? pageArgs.map(Number) : Array.from({ length: pdf.numPages }, (_, i) => i + 1);
for (const pageNo of pages) {
  try {
    const page = await pdfItems(await pdf.getPage(pageNo));
    const { result, nc } = read({ page, pageNo, fileName: 'x.pdf', fixes: [] });
    const { fail, issues, info, project } = result;
    log(JSON.stringify({ page: pageNo, ok: !fail, fail, issues: issues.map((q) => q.msg), info, prj: project, nc }));
  } catch (e) {
    const fail =
      'CRASH ' +
      String((e as Error).stack ?? e)
        .split('\n')
        .slice(0, 3)
        .join(' ');
    log(JSON.stringify({ page: pageNo, ok: false, fail, issues: [], info: [] }));
  }
}
process.exit(0);
