import { D2R, PI } from './geometry';
import type { CutTool, Position } from './nc-parser';
import type { ToolColorKey } from './settings';
import { type HeightMap, RES_MM } from './stock';

export type Vec3 = [number, number, number];
type ColorFn = (cell: number) => Vec3;
export interface Mesh {
  NX: number;
  NY: number;
  pos: Float32Array;
  nrm: Float32Array;
  col: Float32Array;
  /** 돌려 볼 때의 가운데 */
  center: Vec3;
}

export function mat4mul(a: Float32Array, b: Float32Array) {
  const o = new Float32Array(16);
  for (let i = 0; i < 4; i++)
    for (let j = 0; j < 4; j++) {
      let s = 0;
      for (let k = 0; k < 4; k++) s += a[k * 4 + j] * b[i * 4 + k];
      o[i * 4 + j] = s;
    }
  return o;
}
export function persp(f: number, asp: number, n: number, fa: number) {
  const t = 1 / Math.tan(f / 2);
  return new Float32Array([
    t / asp,
    0,
    0,
    0,
    0,
    t,
    0,
    0,
    0,
    0,
    (fa + n) / (n - fa),
    -1,
    0,
    0,
    (2 * fa * n) / (n - fa),
    0,
  ]);
}
export function lookAt(e: Vec3, c: Vec3, u: Vec3) {
  const z = norm3([e[0] - c[0], e[1] - c[1], e[2] - c[2]]),
    x = norm3(cross3(u, z)),
    y = cross3(z, x);
  return new Float32Array([
    x[0],
    y[0],
    z[0],
    0,
    x[1],
    y[1],
    z[1],
    0,
    x[2],
    y[2],
    z[2],
    0,
    -dot3(x, e),
    -dot3(y, e),
    -dot3(z, e),
    1,
  ]);
}
export const cross3 = (a: Vec3, b: Vec3): Vec3 => [
    a[1] * b[2] - a[2] * b[1],
    a[2] * b[0] - a[0] * b[2],
    a[0] * b[1] - a[1] * b[0],
  ],
  dot3 = (a: Vec3, b: Vec3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2],
  norm3 = (a: Vec3): Vec3 => {
    const l = Math.hypot(...a) || 1;
    return [a[0] / l, a[1] / l, a[2] / l];
  };
export const COLORS: Record<ToolColorKey, Vec3> = {
  0: [0.79, 0.81, 0.84],
  1: [0.85, 0.64, 0.0],
  3: [0.85, 0.27, 0.18],
  5: [0.27, 0.52, 0.93],
  side: [0.62, 0.65, 0.7],
  x0: [0.56, 0.36, 0.82],
  x1: [0.16, 0.62, 0.36],
  x2: [0.05, 0.62, 0.66],
  x3: [0.86, 0.33, 0.62],
  x4: [0.62, 0.42, 0.2],
  x5: [0.45, 0.5, 0.12],
};
/** 채점기에서 정답과 다른 곳 */
export const RED: Vec3 = [0.95, 0.15, 0.17];
export const colHex = (k: ToolColorKey) => {
  const c = COLORS[k] || COLORS[5];
  return (
    '#' +
    c
      .map((v) =>
        Math.round(v * 255)
          .toString(16)
          .padStart(2, '0'),
      )
      .join('')
  );
};
const HOME = { yaw: -1.25, pitch: 0.8, dist: 200 };

export class GLView {
  ok = false;
  showLines = true;
  toolPos: Position | null = null;
  toolDef: CutTool | null = null;
  cam = { ...HOME, tg: [35, 34.5, -8] as Vec3 };
  private gl!: WebGLRenderingContext;
  private pm!: WebGLProgram;
  private pl!: WebGLProgram;
  private lines: { n: number; b: WebGLBuffer | null } | null = null;
  private tool: { n: number; p: WebGLBuffer | null; nm: WebGLBuffer | null; c: WebGLBuffer | null } | null = null;
  private S: HeightMap | null = null;
  private colorFn: ColorFn = () => COLORS[0];
  private NX = 0;
  private NY = 0;
  private nIdx = 0;
  private pos = new Float32Array();
  private nrm = new Float32Array();
  private col = new Float32Array();
  private bIdx: WebGLBuffer | null = null;
  private bPos: WebGLBuffer | null = null;
  private bNrm: WebGLBuffer | null = null;
  private bCol: WebGLBuffer | null = null;

  constructor(readonly canvas: HTMLCanvasElement) {
    const cv = canvas;
    const gl = cv.getContext('webgl', { antialias: true, preserveDrawingBuffer: true });
    if (!gl) return;
    this.ok = true;
    this.gl = gl;
    gl.getExtension('OES_element_index_uint');
    const sh = (t: number, s: string) => {
      const o = gl.createShader(t)!;
      gl.shaderSource(o, s);
      gl.compileShader(o);
      return o;
    };
    const prog = (vs: string, fs: string) => {
      const p = gl.createProgram();
      gl.attachShader(p, sh(gl.VERTEX_SHADER, vs));
      gl.attachShader(p, sh(gl.FRAGMENT_SHADER, fs));
      gl.linkProgram(p);
      return p;
    };
    this.pm = prog(
      'attribute vec3 p;attribute vec3 n;attribute vec3 c;uniform mat4 M;uniform vec3 off;varying vec3 vn;varying vec3 vc;void main(){vn=n;vc=c;gl_Position=M*vec4(p+off,1.0);}',
      'precision mediump float;varying vec3 vn;varying vec3 vc;void main(){vec3 n=normalize(vn);float l=0.35+0.55*max(dot(n,normalize(vec3(0.4,-0.5,0.9))),0.0)+0.2*max(dot(n,normalize(vec3(-0.6,0.4,0.5))),0.0);gl_FragColor=vec4(vc*l,1.0);}',
    );
    this.pl = prog(
      'attribute vec3 p;attribute vec3 c;uniform mat4 M;varying vec3 vc;void main(){vc=c;gl_Position=M*vec4(p,1.0);}',
      'precision mediump float;varying vec3 vc;void main(){gl_FragColor=vec4(vc,1.0);}',
    );
    let drag: [number, number] | null = null;
    cv.addEventListener('pointerdown', (e) => {
      drag = [e.clientX, e.clientY];
      cv.setPointerCapture(e.pointerId);
    });
    cv.addEventListener('pointermove', (e) => {
      if (!drag) return;
      this.cam.yaw -= (e.clientX - drag[0]) * 0.01;
      this.cam.pitch = Math.max(0.05, Math.min(1.55, this.cam.pitch + (e.clientY - drag[1]) * 0.01));
      drag = [e.clientX, e.clientY];
      this.draw();
    });
    cv.addEventListener('pointerup', () => (drag = null));
    cv.addEventListener(
      'wheel',
      (e) => {
        e.preventDefault();
        this.cam.dist = Math.max(
          40,
          Math.min(400, this.cam.dist * Math.exp(Math.max(-60, Math.min(60, e.deltaY)) * 0.002)),
        );
        this.draw();
      },
      { passive: false },
    );
  }

  // 돌리거나 확대한 것을 처음 상태로
  resetView() {
    Object.assign(this.cam, HOME);
  }

  get stock() {
    return this.S;
  }

  // 형상이 없을 때 빈 화면으로 되돌린다
  clear() {
    this.S = null;
    this.nIdx = 0;
    this.lines = null;
    this.tool = null;
    this.toolDef = null;
    this.toolPos = null;
    this.draw();
  }

  setStock(S: HeightMap, colorFn: ColorFn) {
    if (!this.ok) return;
    this.S = S;
    this.colorFn = colorFn;
    const NX = S.nx + 2,
      NY = S.ny + 2;
    this.NX = NX;
    this.NY = NY;
    this.cam.tg = [S.W / 2, S.H / 2, -S.T / 2];
    this.pos = new Float32Array(NX * NY * 3);
    this.nrm = new Float32Array(NX * NY * 3);
    this.col = new Float32Array(NX * NY * 3);
    this.setGrid(NX, NY);
    this.update();
  }

  // 높이 대신 점을 직접 준 모양. 점은 NX개씩 NY줄이다
  setMesh({ NX, NY, pos, nrm, col, center }: Mesh) {
    if (!this.ok) return;
    this.S = null;
    this.cam.tg = center;
    this.setGrid(NX, NY);
    this.upload(pos, nrm, col);
  }

  private setGrid(NX: number, NY: number) {
    const gl = this.gl,
      idx = new Uint32Array((NX - 1) * (NY - 1) * 6);
    let q = 0;
    for (let j = 0; j < NY - 1; j++)
      for (let i = 0; i < NX - 1; i++) {
        const a = j * NX + i,
          b = a + 1,
          c = a + NX,
          d = c + 1;
        idx.set([a, b, d, a, d, c], q);
        q += 6;
      }
    this.nIdx = idx.length;
    for (const b of [this.bIdx, this.bPos, this.bNrm, this.bCol]) gl.deleteBuffer(b);
    this.bIdx = gl.createBuffer();
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, this.bIdx);
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, idx, gl.STATIC_DRAW);
    this.bPos = gl.createBuffer();
    this.bNrm = gl.createBuffer();
    this.bCol = gl.createBuffer();
  }

  private upload(pos: Float32Array, nrm: Float32Array, col: Float32Array) {
    const gl = this.gl;
    for (const [buffer, data] of [
      [this.bPos, pos],
      [this.bNrm, nrm],
      [this.bCol, col],
    ] as const) {
      gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
      gl.bufferData(gl.ARRAY_BUFFER, data, gl.DYNAMIC_DRAW);
    }
  }

  update() {
    if (!this.ok || !this.S) return;
    const S = this.S,
      NX = this.NX,
      NY = this.NY,
      P = this.pos,
      N = this.nrm,
      C = this.col;
    for (let j = 0; j < NY; j++) {
      const y = j === 0 ? 0 : j === NY - 1 ? S.H : (j - 0.5) * RES_MM;
      for (let i = 0; i < NX; i++) {
        const x = i === 0 ? 0 : i === NX - 1 ? S.W : (i - 0.5) * RES_MM,
          v = (j * NX + i) * 3;
        const edge = i === 0 || j === 0 || i === NX - 1 || j === NY - 1,
          k = (j - 1) * S.nx + (i - 1);
        P[v] = x;
        P[v + 1] = y;
        P[v + 2] = edge ? -S.T : Math.max(S.h[k], -S.T);
        const c = edge ? COLORS.side : this.colorFn(k);
        C[v] = c[0];
        C[v + 1] = c[1];
        C[v + 2] = c[2];
      }
    }
    for (let j = 0; j < NY; j++)
      for (let i = 0; i < NX; i++) {
        const v = (j * NX + i) * 3,
          il = Math.max(0, i - 1),
          ir = Math.min(NX - 1, i + 1),
          jd = Math.max(0, j - 1),
          ju = Math.min(NY - 1, j + 1);
        const a = (j * NX + il) * 3,
          b = (j * NX + ir) * 3,
          c = (jd * NX + i) * 3,
          d = (ju * NX + i) * 3;
        const dx: Vec3 = [P[b] - P[a], 0, P[b + 2] - P[a + 2]],
          dy: Vec3 = [0, P[d + 1] - P[c + 1], P[d + 2] - P[c + 2]];
        const n = norm3(cross3(dx, dy));
        N[v] = n[0];
        N[v + 1] = n[1];
        N[v + 2] = n[2];
      }
    this.upload(P, N, C);
  }

  setLines(arr: number[] | null) {
    if (!this.ok) return;
    const gl = this.gl;
    if (!arr || !arr.length) {
      this.lines = null;
      return;
    }
    const f = new Float32Array(arr);
    this.lines = { n: f.length / 6, b: gl.createBuffer() };
    gl.bindBuffer(gl.ARRAY_BUFFER, this.lines.b);
    gl.bufferData(gl.ARRAY_BUFFER, f, gl.STATIC_DRAW);
  }

  setTool(tool: CutTool | null, color: ToolColorKey = 5) {
    if (!this.ok) return;
    this.toolDef = tool;
    if (!tool) {
      this.tool = null;
      return;
    }
    const gl = this.gl,
      R = tool.d / 2,
      tl =
        tool.kind === 'em' || tool.kind === 'fl' || !(tool.ang! > 0 && tool.ang! < 180)
          ? 0
          : R / Math.tan((tool.ang! / 2) * D2R),
      H = 45,
      seg = 32,
      P: number[] = [],
      N: number[] = [],
      C: number[] = [];
    const col: Vec3 = COLORS[color] || [0.8, 0.8, 0.8],
      sh: Vec3 = [0.75, 0.77, 0.8];
    const tri = (a: Vec3, b: Vec3, c: Vec3, n: Vec3, cl: Vec3) => {
      P.push(...a, ...b, ...c);
      for (let i = 0; i < 3; i++) {
        N.push(...n);
        C.push(...cl);
      }
    };
    for (let s = 0; s < seg; s++) {
      const a0 = (s / seg) * 2 * PI,
        a1 = ((s + 1) / seg) * 2 * PI,
        c0 = Math.cos(a0),
        s0 = Math.sin(a0),
        c1 = Math.cos(a1),
        s1 = Math.sin(a1),
        n: Vec3 = [Math.cos((a0 + a1) / 2), Math.sin((a0 + a1) / 2), 0];
      const zb = tl,
        zf = Math.min(H, tl + 25);
      tri([R * c0, R * s0, zb], [R * c1, R * s1, zb], [R * c1, R * s1, zf], n, col);
      tri([R * c0, R * s0, zb], [R * c1, R * s1, zf], [R * c0, R * s0, zf], n, col);
      const R2 = Math.max(R, 8) * 0.8;
      tri([R * c0, R * s0, zf], [R * c1, R * s1, zf], [R2 * c1, R2 * s1, H], n, sh);
      tri([R * c0, R * s0, zf], [R2 * c1, R2 * s1, H], [R2 * c0, R2 * s0, H], n, sh);
      if (tl > 0) tri([0, 0, 0], [R * c1, R * s1, tl], [R * c0, R * s0, tl], norm3([n[0], n[1], -0.6]), col);
      else tri([0, 0, 0], [R * c1, R * s1, 0], [R * c0, R * s0, 0], [0, 0, -1], col);
    }
    const mk = (a: number[]) => {
      const b = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, b);
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(a), gl.STATIC_DRAW);
      return b;
    };
    this.tool = { n: P.length / 3, p: mk(P), nm: mk(N), c: mk(C) };
  }

  draw() {
    if (!this.ok) return;
    const gl = this.gl,
      cv = gl.canvas as HTMLCanvasElement,
      dpr = window.devicePixelRatio || 1,
      w = Math.round(cv.clientWidth * dpr) || cv.width,
      h = Math.round(cv.clientHeight * dpr) || cv.height;
    if (cv.width !== w || cv.height !== h) {
      cv.width = w;
      cv.height = h;
    }
    gl.viewport(0, 0, w, h);
    gl.clearColor(0.055, 0.09, 0.149, 1);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.enable(gl.DEPTH_TEST);
    const c = this.cam,
      e: Vec3 = [
        c.tg[0] + c.dist * Math.cos(c.pitch) * Math.cos(c.yaw),
        c.tg[1] + c.dist * Math.cos(c.pitch) * Math.sin(c.yaw),
        c.tg[2] + c.dist * Math.sin(c.pitch),
      ];
    const M = mat4mul(persp(0.6, w / h, 1, 2000), lookAt(e, c.tg, [0, 0, 1]));
    const attr = (prg: WebGLProgram, name: string, buf: WebGLBuffer | null, n: number) => {
      const l = gl.getAttribLocation(prg, name);
      if (l < 0) return;
      gl.bindBuffer(gl.ARRAY_BUFFER, buf);
      gl.enableVertexAttribArray(l);
      gl.vertexAttribPointer(l, n, gl.FLOAT, false, 0, 0);
    };
    gl.useProgram(this.pm);
    gl.uniformMatrix4fv(gl.getUniformLocation(this.pm, 'M'), false, M);
    if (this.nIdx) {
      gl.uniform3f(gl.getUniformLocation(this.pm, 'off'), 0, 0, 0);
      attr(this.pm, 'p', this.bPos, 3);
      attr(this.pm, 'n', this.bNrm, 3);
      attr(this.pm, 'c', this.bCol, 3);
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, this.bIdx);
      gl.drawElements(gl.TRIANGLES, this.nIdx, gl.UNSIGNED_INT, 0);
    }
    if (this.tool && this.toolPos) {
      gl.uniform3f(gl.getUniformLocation(this.pm, 'off'), this.toolPos.x, this.toolPos.y, this.toolPos.z);
      attr(this.pm, 'p', this.tool.p, 3);
      attr(this.pm, 'n', this.tool.nm, 3);
      attr(this.pm, 'c', this.tool.c, 3);
      gl.drawArrays(gl.TRIANGLES, 0, this.tool.n);
    }
    if (this.lines && this.showLines) {
      gl.useProgram(this.pl);
      gl.uniformMatrix4fv(gl.getUniformLocation(this.pl, 'M'), false, M);
      const st = 24;
      gl.bindBuffer(gl.ARRAY_BUFFER, this.lines.b);
      let l = gl.getAttribLocation(this.pl, 'p');
      gl.enableVertexAttribArray(l);
      gl.vertexAttribPointer(l, 3, gl.FLOAT, false, st, 0);
      l = gl.getAttribLocation(this.pl, 'c');
      gl.enableVertexAttribArray(l);
      gl.vertexAttribPointer(l, 3, gl.FLOAT, false, st, 12);
      gl.drawArrays(gl.LINES, 0, this.lines.n);
    }
  }
}
