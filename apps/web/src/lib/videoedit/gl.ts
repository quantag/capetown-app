// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { EFFECTS, TRANSITIONS } from './model';

/**
 * VideoEdit: the picture of the two video tracks, drawn by the graphics chip (WebGL 1, which every phone has).
 * A clip of track 1 is drawn with its effect into a picture of its own; during a transition the next clip is drawn
 * into a second one and the two are joined; the clips of track 2 are laid over the result. Texts are not drawn
 * here (./text.ts). The effects and transitions are our own small programs below, in the order of the libraries
 * in ./model.ts.
 */
const VERT = `attribute vec2 aPos; uniform vec4 uRect; varying vec2 vUV;
void main() { vUV = aPos; gl_Position = vec4(uRect.xy + (aPos * 2.0 - 1.0) * uRect.zw, 0.0, 1.0); }`;

const COMMON = `precision mediump float; varying vec2 vUV;
float hash(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float luma(vec3 c) { return dot(c, vec3(0.299, 0.587, 0.114)); }`;

const LAYER = `${COMMON}
uniform sampler2D uTex; uniform vec4 uCrop; uniform vec2 uPx; uniform int uFx; uniform float uPow, uTime, uProg, uOpacity;
vec3 S(vec2 uv) { return texture2D(uTex, uCrop.xy + clamp(uv, 0.0, 1.0) * uCrop.zw).rgb; }
vec3 B(vec2 uv, float r) {
  vec2 d = uPx * r; vec3 c = S(uv) * 2.0;
  c += S(uv + d * vec2(1.0, 0.0)) + S(uv + d * vec2(-1.0, 0.0)) + S(uv + d * vec2(0.0, 1.0)) + S(uv + d * vec2(0.0, -1.0));
  c += S(uv + d * vec2(0.7, 0.7)) + S(uv + d * vec2(-0.7, 0.7)) + S(uv + d * vec2(0.7, -0.7)) + S(uv + d * vec2(-0.7, -0.7));
  c += S(uv + d * vec2(2.0, 0.0)) + S(uv + d * vec2(-2.0, 0.0)) + S(uv + d * vec2(0.0, 2.0)) + S(uv + d * vec2(0.0, -2.0));
  return c / 14.0;
}
vec3 sepia(vec3 c) { return vec3(dot(c, vec3(0.393, 0.769, 0.189)), dot(c, vec3(0.349, 0.686, 0.168)), dot(c, vec3(0.272, 0.534, 0.131))); }
void main() {
  vec2 uv = vUV; float k = uPow; int f = uFx;
  if (f == 22) { if (uv.x > 0.5) uv.x = 1.0 - uv.x; }
  else if (f == 23) uv = abs(uv - 0.5) + 0.25;
  else if (f == 24) uv.x += sin(uv.y * 18.0 + uTime * 4.0) * 0.02 * k;
  else if (f == 25) uv = (uv - 0.5) / (1.0 + 0.1 * k * abs(sin(uTime * 6.2832))) + 0.5;
  else if (f == 26) uv = (uv - 0.5) / (1.0 + 0.05 * k) + 0.5 + k * 0.012 * vec2(sin(uTime * 37.0), cos(uTime * 29.0));
  else if (f == 27) uv = (uv - 0.5) / (1.0 + 0.3 * k * uProg) + 0.5;
  else if (f == 18) { vec2 n = vec2(mix(220.0, 22.0, k)); n.y *= uPx.x / uPx.y; uv = (floor(uv * n) + 0.5) / n; }
  else if (f == 17) { float band = floor(uv.y * 14.0), r = hash(vec2(band, floor(uTime * 9.0))); if (r > 1.0 - 0.4 * k) uv.x += (hash(vec2(r, band)) - 0.5) * 0.25; }
  vec3 c = S(uv), o = c;
  if (f == 1) c = vec3(luma(c));
  else if (f == 2) c = vec3(smoothstep(0.12, 0.82, luma(c)));
  else if (f == 3) c = sepia(c);
  else if (f == 4) { float l = luma(c); c = mix(vec3(l), c, 1.7); c = (c - 0.5) * 1.15 + 0.5; }
  else if (f == 5) c = c * vec3(1.12, 1.02, 0.84) + vec3(0.03, 0.01, 0.0);
  else if (f == 6) c = c * vec3(0.86, 1.0, 1.14) + vec3(0.0, 0.01, 0.04);
  else if (f == 7) { c = mix(vec3(luma(c)), c, 0.6) * 0.82 + 0.13; c *= vec3(1.03, 1.0, 0.94); }
  else if (f == 8) c = mix(vec3(0.16, 0.05, 0.42), vec3(1.0, 0.86, 0.3), smoothstep(0.05, 0.95, luma(c)));
  else if (f == 9) c *= 1.0 - smoothstep(0.35, 0.95, distance(vUV, vec2(0.5)) * 1.25);
  else if (f == 10) { c = B(uv, 6.0 * k); o = c; }
  else if (f == 11) { vec3 b = B(uv, 7.0); c = c + b * b * 0.9; }
  else if (f == 12) c = c + (c - B(uv, 1.5)) * 1.6;
  else if (f == 13) c += (hash(vUV * 431.0 + fract(uTime) * 91.0) - 0.5) * 0.28;
  else if (f == 14) {
    c = sepia(c) * (0.9 + 0.1 * hash(vec2(floor(uTime * 16.0), 3.0))) + (hash(vUV * 397.0 + fract(uTime) * 57.0) - 0.5) * 0.2;
    float x = hash(vec2(floor(uTime * 7.0), 9.0)); c += smoothstep(0.003, 0.0, abs(vUV.x - x)) * 0.35 * step(0.5, hash(vec2(x, 2.0)));
    c *= 1.0 - smoothstep(0.4, 1.0, distance(vUV, vec2(0.5)) * 1.2);
  }
  else if (f == 15) {
    float j = (hash(vec2(floor(vUV.y * 90.0), floor(uTime * 24.0))) - 0.5) * 0.006;
    c = vec3(S(uv + vec2(0.006 + j, 0.0)).r, S(uv + vec2(j, 0.0)).g, S(uv - vec2(0.006 - j, 0.0)).b);
    c = mix(vec3(luma(c)), c, 0.8) * (0.86 + 0.14 * sin(vUV.y / uPx.y * 1.6)) + (hash(vUV * 211.0 + fract(uTime) * 13.0) - 0.5) * 0.1;
    float roll = fract(uTime * 0.23); c += smoothstep(0.02, 0.0, abs(vUV.y - roll)) * 0.12;
  }
  else if (f == 16) { float d = 0.012; c = vec3(S(uv + vec2(d, 0.0)).r, c.g, S(uv - vec2(d, 0.0)).b); }
  else if (f == 17) { float d = 0.01 * (0.5 + hash(vec2(floor(uTime * 9.0), 1.0))); c = vec3(S(uv + vec2(d, 0.0)).r, c.g, S(uv - vec2(d, 0.0)).b); o = S(vUV); }
  else if (f == 19) c = floor(c * 5.0 + 0.5) / 5.0;
  else if (f == 20) {
    float gx = luma(S(uv + vec2(uPx.x, 0.0) * 1.5)) - luma(S(uv - vec2(uPx.x, 0.0) * 1.5)), gy = luma(S(uv + vec2(0.0, uPx.y) * 1.5)) - luma(S(uv - vec2(0.0, uPx.y) * 1.5));
    float e = smoothstep(0.04, 0.3, length(vec2(gx, gy)) * 2.0); c = e * (0.5 + 0.5 * cos(6.2832 * (vUV.y + uTime * 0.1 + vec3(0.0, 0.33, 0.67)))) * 1.4 + c * 0.12;
  }
  else if (f == 21) c = 1.0 - c;
  // The effects that move the picture are whole or not there; those that colour it are mixed in by their strength.
  if (f < 17 && f != 10 || f > 18 && f < 22) c = mix(o, c, k);
  gl_FragColor = vec4(clamp(c, 0.0, 1.0), uOpacity);
}`;

const JOIN = `${COMMON}
uniform sampler2D uA, uB; uniform int uT; uniform float uP, uRatio; uniform vec2 uPx;
vec3 A(vec2 uv) { return texture2D(uA, clamp(uv, 0.0, 1.0)).rgb; }
vec3 B(vec2 uv) { return texture2D(uB, clamp(uv, 0.0, 1.0)).rgb; }
bool inside(vec2 uv) { return uv.x >= 0.0 && uv.x <= 1.0 && uv.y >= 0.0 && uv.y <= 1.0; }
// 0 below the edge and 1 above it, with a soft border; the edge runs from under 0 to over 1 as the transition goes on.
float up(float v, float p, float s) { float e = mix(1.0 + s, -s, p); return smoothstep(e - s, e + s, v); }
void main() {
  vec2 uv = vUV; float p = uP; int t = uT; vec3 c;
  if (t < 0) c = A(uv);
  else if (t == 0) c = mix(A(uv), B(uv), p);
  else if (t == 1) c = p < 0.5 ? A(uv) * (1.0 - p * 2.0) : B(uv) * (p * 2.0 - 1.0);
  else if (t == 2) c = p < 0.5 ? mix(A(uv), vec3(1.0), p * 2.0) : mix(vec3(1.0), B(uv), p * 2.0 - 1.0);
  else if (t == 3) c = uv.x > 1.0 - p ? B(uv - vec2(1.0 - p, 0.0)) : A(uv);
  else if (t == 4) c = uv.x < p ? B(uv + vec2(1.0 - p, 0.0)) : A(uv);
  else if (t == 5) c = uv.y < p ? B(uv + vec2(0.0, 1.0 - p)) : A(uv);
  else if (t == 6) c = uv.y > 1.0 - p ? B(uv - vec2(0.0, 1.0 - p)) : A(uv);
  else if (t == 7) c = uv.x < 1.0 - p ? A(uv + vec2(p, 0.0)) : B(uv - vec2(1.0 - p, 0.0));
  else if (t == 8) c = uv.x > p ? A(uv - vec2(p, 0.0)) : B(uv + vec2(1.0 - p, 0.0));
  else if (t == 9) c = uv.y > p ? A(uv - vec2(0.0, p)) : B(uv + vec2(0.0, 1.0 - p));
  else if (t == 10) c = uv.y < 1.0 - p ? A(uv + vec2(0.0, p)) : B(uv - vec2(0.0, 1.0 - p));
  else if (t == 11) c = mix(A(uv), B(uv), up(uv.x, p, 0.04));
  else if (t == 12) c = mix(A(uv), B(uv), up(1.0 - uv.x, p, 0.04));
  else if (t == 13) c = mix(A(uv), B(uv), up(1.0 - uv.y, p, 0.04));
  else if (t == 14) c = mix(A(uv), B(uv), up(uv.y, p, 0.04));
  else if (t == 15) c = mix(A(uv), B(uv), up(1.0 - (uv.x + 1.0 - uv.y) * 0.5, p, 0.06));
  else if (t == 16 || t == 17) {
    float d = length((uv - 0.5) * vec2(uRatio, 1.0)) / length(vec2(uRatio, 1.0) * 0.5);
    c = t == 16 ? mix(A(uv), B(uv), up(1.0 - d, p, 0.03)) : mix(A(uv), B(uv), up(d, p, 0.03));
  }
  else if (t == 18) { vec2 q = (uv - 0.5) * vec2(uRatio, 1.0); float a = atan(q.x, q.y) / 6.2832; if (a < 0.0) a += 1.0; c = mix(A(uv), B(uv), up(1.0 - a, p, 0.008)); }
  else if (t == 19) c = mix(A(uv), B(uv), up(1.0 - abs(uv.x - 0.5) * 2.0, p, 0.03));
  else if (t == 20) c = mix(A(uv), B(uv), up(1.0 - abs(uv.y - 0.5) * 2.0, p, 0.03));
  else if (t == 21) c = mix(A(uv), B(uv), up(1.0 - fract(uv.y * 8.0), p, 0.03));
  else if (t == 22) c = mix(A((uv - 0.5) / (1.0 + p * 2.0) + 0.5), B((uv - 0.5) / (1.0 + (1.0 - p) * 0.4) + 0.5), smoothstep(0.25, 0.85, p));
  else if (t == 23) { vec2 q = (uv - 0.5) * (1.0 + p * p * 5.0) + 0.5; c = inside(q) ? mix(A(q), B(uv), smoothstep(0.7, 1.0, p)) : B(uv); }
  else if (t == 24) {
    float a = p * 3.1416, s = max(0.001, 1.0 - p); vec2 q = (uv - 0.5) * vec2(uRatio, 1.0);
    q = vec2(q.x * cos(a) - q.y * sin(a), q.x * sin(a) + q.y * cos(a)) / s; q = q / vec2(uRatio, 1.0) + 0.5; c = inside(q) ? A(q) : B(uv);
  }
  else if (t == 25) {
    vec2 d = uPx * 14.0 * sin(p * 3.1416); c = vec3(0.0);
    for (int i = -2; i <= 2; i++) for (int j = -2; j <= 2; j++) { vec2 q = uv + d * vec2(float(i), float(j)) * 0.5; c += mix(A(q), B(q), p); }
    c /= 25.0;
  }
  else if (t == 26) { vec2 n = vec2(mix(260.0, 10.0, sin(p * 3.1416))); n.y *= uPx.x / uPx.y; vec2 q = (floor(uv * n) + 0.5) / n; c = mix(A(q), B(q), smoothstep(0.4, 0.6, p)); }
  else if (t == 27) c = mix(A(uv), B(uv), up(hash(floor(uv / uPx / 3.0)), p, 0.02));
  else if (t == 28) {
    float w = sin(p * 3.1416), band = floor(uv.y * 16.0), r = hash(vec2(band, floor(p * 18.0))); vec2 q = uv; if (r < w * 0.7) q.x += (hash(vec2(r, band)) - 0.5) * 0.3 * w;
    float m = step(hash(vec2(band * 0.37, floor(p * 12.0))), p), d = 0.015 * w;
    c = vec3(mix(A(q + vec2(d, 0.0)), B(q + vec2(d, 0.0)), m).r, mix(A(q), B(q), m).g, mix(A(q - vec2(d, 0.0)), B(q - vec2(d, 0.0)), m).b);
  }
  else { float w = max(0.001, 1.0 - p); c = abs(uv.x - 0.5) < w * 0.5 ? A(vec2((uv.x - 0.5) / w + 0.5, uv.y)) : B(uv); }
  gl_FragColor = vec4(c, 1.0);
}`;

export const effectNo = (id: string): number => Math.max(0, EFFECTS.findIndex((e) => e[0] === id));
export const transitionNo = (id: string): number => TRANSITIONS.findIndex((e) => e[0] === id);

/** One clip to draw: the name of its picture (given before with `put`), and its effect. */
export interface Layer { key: string; fx: number; power: number; /** Seconds since the clip began, and how far through it is (0 to 1). */ time: number; prog: number; fit: 'cover' | 'contain'; x: number; y: number; scale: number; opacity: number }
interface Tex { tex: WebGLTexture; w: number; h: number }
interface Target { fb: WebGLFramebuffer; tex: WebGLTexture }

export class Painter {
  readonly canvas: HTMLCanvasElement;
  private gl!: WebGLRenderingContext;
  private layer!: WebGLProgram; private join!: WebGLProgram;
  private at = new Map<WebGLProgram, Map<string, WebGLUniformLocation | null>>();
  private pics = new Map<string, Tex>();
  private targets: Target[] = [];
  /** False while the graphics chip has taken the picture away (it comes back by itself). */
  ok = false;

  constructor(w: number, h: number) {
    this.canvas = document.createElement('canvas'); this.canvas.width = w; this.canvas.height = h;
    this.canvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); this.ok = false; });
    this.canvas.addEventListener('webglcontextrestored', () => this.start());
    this.start();
  }
  private start() {
    const gl = this.canvas.getContext('webgl', { alpha: false, antialias: false, premultipliedAlpha: false, preserveDrawingBuffer: true });
    if (!gl) throw new Error('This browser cannot draw video here (no WebGL).');
    this.gl = gl; this.pics.clear(); this.at.clear(); this.targets = [];
    this.layer = this.program(LAYER); this.join = this.program(JOIN);
    const buf = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, buf); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([0, 0, 1, 0, 0, 1, 1, 1]), gl.STATIC_DRAW);
    for (const p of [this.layer, this.join]) { const a = gl.getAttribLocation(p, 'aPos'); gl.enableVertexAttribArray(a); gl.vertexAttribPointer(a, 2, gl.FLOAT, false, 0, 0); }
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, 1);
    this.ok = true;
  }
  private program(frag: string): WebGLProgram {
    const gl = this.gl, p = gl.createProgram()!;
    for (const [type, src] of [[gl.VERTEX_SHADER, VERT], [gl.FRAGMENT_SHADER, frag]] as const) {
      const s = gl.createShader(type)!; gl.shaderSource(s, src); gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(`VideoEdit shader: ${gl.getShaderInfoLog(s)}`);
      gl.attachShader(p, s);
    }
    gl.bindAttribLocation(p, 0, 'aPos'); gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(`VideoEdit program: ${gl.getProgramInfoLog(p)}`);
    this.at.set(p, new Map());
    return p;
  }
  private u(p: WebGLProgram, name: string) { const m = this.at.get(p)!; if (!m.has(name)) m.set(name, this.gl.getUniformLocation(p, name)); return m.get(name)!; }
  private blank(w: number, h: number): WebGLTexture {
    const gl = this.gl, tex = gl.createTexture()!;
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    if (w) gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
    return tex;
  }
  private target(i: number): Target {
    if (!this.targets[i]) {
      const gl = this.gl, tex = this.blank(this.canvas.width, this.canvas.height), fb = gl.createFramebuffer()!;
      gl.bindFramebuffer(gl.FRAMEBUFFER, fb); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
      this.targets[i] = { fb, tex };
    }
    return this.targets[i];
  }
  resize(w: number, h: number) {
    if (this.canvas.width === w && this.canvas.height === h) return;
    this.canvas.width = w; this.canvas.height = h;
    if (!this.ok) return;
    for (const t of this.targets) { this.gl.deleteFramebuffer(t.fb); this.gl.deleteTexture(t.tex); }
    this.targets = [];
  }
  has(key: string) { return this.pics.has(key); }
  /** Gives the painter the picture of a clip as it is now: a frame of a video, or a photo. */
  put(key: string, src: TexImageSource, w: number, h: number): boolean {
    if (!this.ok || !w || !h) return false;
    const gl = this.gl;
    let t = this.pics.get(key);
    if (!t) { t = { tex: this.blank(0, 0), w, h }; this.pics.set(key, t); }
    t.w = w; t.h = h;
    gl.bindTexture(gl.TEXTURE_2D, t.tex);
    try { gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, src); return true; } catch { return false; }
  }
  drop(key: string) { const t = this.pics.get(key); if (t) { if (this.ok) this.gl.deleteTexture(t.tex); this.pics.delete(key); } }
  keys() { return [...this.pics.keys()]; }

  private drawLayer(l: Layer, whole: boolean) {
    const gl = this.gl, t = this.pics.get(l.key), W = this.canvas.width, H = this.canvas.height, p = this.layer;
    if (!t) return;
    const src = t.w / t.h, dst = W / H;
    let rect = [0, 0, 1, 1], crop = [0, 0, 1, 1];
    if (!whole) { const w = l.scale, h = (l.scale * dst) / src; rect = [l.x * 2 - 1, 1 - l.y * 2, w, h]; }
    else if (l.fit === 'cover') crop = src > dst ? [(1 - dst / src) / 2, 0, dst / src, 1] : [0, (1 - src / dst) / 2, 1, src / dst];
    else rect = src > dst ? [0, 0, 1, dst / src] : [0, 0, src / dst, 1];
    gl.useProgram(p); gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, t.tex);
    gl.uniform1i(this.u(p, 'uTex'), 0); gl.uniform4fv(this.u(p, 'uRect'), rect); gl.uniform4fv(this.u(p, 'uCrop'), crop);
    gl.uniform2f(this.u(p, 'uPx'), 1 / (W * rect[2]), 1 / (H * rect[3]));
    gl.uniform1i(this.u(p, 'uFx'), l.fx); gl.uniform1f(this.u(p, 'uPow'), l.power); gl.uniform1f(this.u(p, 'uTime'), l.time % 600); gl.uniform1f(this.u(p, 'uProg'), l.prog); gl.uniform1f(this.u(p, 'uOpacity'), whole ? 1 : l.opacity);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
  }
  /** Draws one moment of the film: clip `a`, during a transition also `b`, and the clips of track 2 over them. */
  draw(a: Layer | null, b: Layer | null, trans: number, p: number, over: Layer[]) {
    if (!this.ok) return;
    const gl = this.gl, W = this.canvas.width, H = this.canvas.height;
    gl.viewport(0, 0, W, H); gl.disable(gl.BLEND); gl.clearColor(0, 0, 0, 1);
    const ta = this.target(0), tb = this.target(1);
    gl.bindFramebuffer(gl.FRAMEBUFFER, ta.fb); gl.clear(gl.COLOR_BUFFER_BIT); if (a) this.drawLayer(a, true);
    if (b) { gl.bindFramebuffer(gl.FRAMEBUFFER, tb.fb); gl.clear(gl.COLOR_BUFFER_BIT); this.drawLayer(b, true); }
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    const j = this.join;
    gl.useProgram(j);
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, ta.tex); gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, tb.tex); gl.activeTexture(gl.TEXTURE0);
    gl.uniform1i(this.u(j, 'uA'), 0); gl.uniform1i(this.u(j, 'uB'), 1); gl.uniform4fv(this.u(j, 'uRect'), [0, 0, 1, 1]);
    gl.uniform1i(this.u(j, 'uT'), b ? trans : -1); gl.uniform1f(this.u(j, 'uP'), p); gl.uniform1f(this.u(j, 'uRatio'), W / H); gl.uniform2f(this.u(j, 'uPx'), 1 / W, 1 / H);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    if (over.length) { gl.enable(gl.BLEND); gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA); for (const l of over) this.drawLayer(l, false); gl.disable(gl.BLEND); }
  }
  end() { this.ok = false; this.gl?.getExtension('WEBGL_lose_context')?.loseContext(); this.pics.clear(); }
}
