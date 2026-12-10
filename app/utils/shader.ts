/**
 * Procedural tile backgrounds drawn with WebGL from up to three palette colors.
 * Each render returns a PNG data URL, so the preview and the exported PNG are the same image.
 */

export const SHADERS = [
  ["mesh", "Mesh"],
  ["grain", "Grain"],
  ["contours", "Contours"],
  ["waves", "Waves"],
  ["halftone", "Halftone"],
  ["aurora", "Aurora"],
] as const;
export type ShaderStyle = (typeof SHADERS)[number][0];

const FRAG = `
precision highp float;
uniform vec2 uRes;
uniform vec3 c0;
uniform vec3 c1;
uniform vec3 c2;
uniform float uSeed;
uniform float uAmt;
uniform int uStyle;

float hash(vec2 p) {
  p = fract(p * vec2(123.34, 456.21) + uSeed * 0.137);
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}
float noise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), u.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x), u.y);
}
float fbm(vec2 p) {
  float v = 0.0, a = 0.5;
  for (int i = 0; i < 5; i++) { v += a * noise(p); p *= 2.03; a *= 0.5; }
  return v;
}
vec2 rnd2(float k) { return vec2(hash(vec2(k, 1.7)), hash(vec2(3.1, k))); }

void main() {
  vec2 uv = gl_FragCoord.xy / uRes;
  uv.y = 1.0 - uv.y;
  float ar = uRes.x / uRes.y;
  vec2 p = vec2(uv.x * ar, uv.y);
  vec3 col = c0;

  if (uStyle == 0) {
    // Mesh: three soft color fields, gently warped.
    vec2 q = p + (vec2(fbm(p * 1.5), fbm(p * 1.5 + 7.0)) - 0.5) * (0.2 + 0.4 * uAmt);
    float k = 2.0 + 4.0 * uAmt;
    vec2 a = rnd2(1.0) * vec2(ar, 1.0), b = rnd2(2.0) * vec2(ar, 1.0), c = rnd2(3.0) * vec2(ar, 1.0);
    float wa = exp(-k * dot(q - a, q - a)), wb = exp(-k * dot(q - b, q - b)), wc = exp(-k * dot(q - c, q - c));
    col = (c0 * (wa + 0.35) + c1 * wb + c2 * wc) / (wa + wb + wc + 0.35);
  } else if (uStyle == 1) {
    // Grain: a diagonal blend with film grain.
    float ang = hash(vec2(9.0, 4.0)) * 6.2831;
    float t = clamp(dot(uv - 0.5, vec2(cos(ang), sin(ang))) + 0.5, 0.0, 1.0);
    col = mix(c0, c1, smoothstep(0.0, 1.0, t));
    col = mix(col, c2, smoothstep(0.55, 1.0, t) * 0.6);
    col += (hash(gl_FragCoord.xy) - 0.5) * (0.05 + 0.12 * uAmt);
  } else if (uStyle == 2) {
    // Contours: topographic lines.
    float n = fbm(p * (1.2 + 2.2 * uAmt) + rnd2(5.0) * 10.0);
    float g = abs(fract(n * 16.0) - 0.5);
    float line = 1.0 - smoothstep(0.04, 0.1, g);
    col = mix(c0, mix(c1, c2, uv.y), line * 0.95);
  } else if (uStyle == 3) {
    // Waves: warped horizontal bands.
    float y = uv.y + sin(uv.x * 6.2831 * (0.8 + 1.5 * uAmt) + uSeed) * 0.04 + (fbm(p * 2.0) - 0.5) * 0.18;
    float s = smoothstep(0.42, 0.5, fract(y * (8.0 + 10.0 * uAmt))) * (1.0 - smoothstep(0.5, 0.58, fract(y * (8.0 + 10.0 * uAmt))));
    col = mix(c0, mix(c1, c2, uv.x), s);
  } else if (uStyle == 4) {
    // Halftone: dots that grow along a diagonal.
    float cell = mix(36.0, 14.0, uAmt) * uRes.x / 1080.0;
    vec2 g = gl_FragCoord.xy / cell;
    vec2 id = floor(g);
    vec2 f = fract(g) - 0.5;
    vec2 cuv = id * cell / uRes;
    float t = clamp((cuv.x + (1.0 - cuv.y)) * 0.5 + (hash(vec2(2.0, 2.0)) - 0.5) * 0.4, 0.0, 1.0);
    float r = 0.48 * t;
    float d = 1.0 - smoothstep(r - 0.04, r, length(f));
    col = mix(c0, mix(c1, c2, t), d);
  } else {
    // Aurora: soft glows over the base color.
    vec2 a = rnd2(7.0) * vec2(ar, 1.0), b = rnd2(8.0) * vec2(ar, 1.0);
    float n = fbm(p * 2.0);
    float ga = exp(-pow(length((p - a) * vec2(1.0, 2.2)), 2.0) * (2.5 - 1.5 * uAmt)) * (0.6 + 0.6 * n);
    float gb = exp(-pow(length((p - b) * vec2(1.6, 1.0)), 2.0) * (3.0 - 1.5 * uAmt)) * (0.6 + 0.6 * n);
    col = mix(c0, c1, clamp(ga, 0.0, 1.0));
    col = mix(col, c2, clamp(gb * 0.85, 0.0, 1.0));
  }
  gl_FragColor = vec4(clamp(col, 0.0, 1.0), 1.0);
}`;

const VERT = `attribute vec2 a; void main() { gl_Position = vec4(a, 0.0, 1.0); }`;

let gl: WebGLRenderingContext | null = null;
let program: WebGLProgram | null = null;
let canvas: HTMLCanvasElement | null = null;

function setup(): WebGLRenderingContext {
  if (gl && program) return gl;
  canvas = document.createElement("canvas");
  gl = canvas.getContext("webgl", { preserveDrawingBuffer: true, antialias: false });
  if (!gl) throw new Error("This browser can't draw shaders (WebGL is off).");
  const compile = (type: number, src: string) => {
    const s = gl!.createShader(type)!;
    gl!.shaderSource(s, src);
    gl!.compileShader(s);
    if (!gl!.getShaderParameter(s, gl!.COMPILE_STATUS)) throw new Error(gl!.getShaderInfoLog(s) ?? "Shader error");
    return s;
  };
  program = gl.createProgram()!;
  gl.attachShader(program, compile(gl.VERTEX_SHADER, VERT));
  gl.attachShader(program, compile(gl.FRAGMENT_SHADER, FRAG));
  gl.linkProgram(program);
  gl.useProgram(program);
  const buf = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, buf);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
  const loc = gl.getAttribLocation(program, "a");
  gl.enableVertexAttribArray(loc);
  gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
  return gl;
}

const vec = (hex: string) => (hexToRgb(hex) ?? [0, 0, 0]).map((v) => v / 255) as [number, number, number];

export interface ShaderOptions {
  style: ShaderStyle;
  colors: [string, string, string];
  seed: number;
  /** 0 to 1: scale / strength of the pattern. */
  amount: number;
  width: number;
  height: number;
}

export function renderShader(o: ShaderOptions): string {
  const g = setup();
  canvas!.width = o.width;
  canvas!.height = o.height;
  g.viewport(0, 0, o.width, o.height);
  const u = (n: string) => g.getUniformLocation(program!, n);
  g.uniform2f(u("uRes"), o.width, o.height);
  g.uniform3fv(u("c0"), vec(o.colors[0]));
  g.uniform3fv(u("c1"), vec(o.colors[1]));
  g.uniform3fv(u("c2"), vec(o.colors[2]));
  g.uniform1f(u("uSeed"), o.seed);
  g.uniform1f(u("uAmt"), o.amount);
  g.uniform1i(u("uStyle"), SHADERS.findIndex(([id]) => id === o.style));
  g.drawArrays(g.TRIANGLE_STRIP, 0, 4);
  return canvas!.toDataURL("image/png");
}
