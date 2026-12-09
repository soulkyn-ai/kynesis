// The room behind a character: one picture relit in the browser from its depth and normal maps, with the picture's
// own lamps on a separate dimmer. WebGL2, no dependency.
//
//   const room = createRoom(canvas)             // one per canvas
//   await room.load('rooms/study/')             // a folder with scene.json and its files; call again to change room
//   room.set({ px, py, own, amb, str, dist, sh, par, col, flicker, sway })   // px, py: -0.5..0.5, y up; col: '#rrggbb'
//
// A room folder (see docs/ROOM.md): scene.json = { size: [w, h], files: { color, depth, normals, unlit? } } and those
// pictures. depth: 16 bits in R,G, w = (R*256 + G) / 65535, metres = 10 * ((1 - w)^-0.5 - 1). normals: camera space,
// nx = 1 - 2R, ny = 2G - 1, nz = 2B - 1. unlit: the same picture with its own lamps out.
//
// The method (a picture, its depth and its normals, relit with no model call at view time) and the shadow march in
// the fragment shader are adapted from playbanana3 (https://github.com/xikhar/playbanana3, MIT, Shikhar Mishra). The
// "lights out" picture, so that the picture's own lamps can be dimmed, is an idea from open-scenes
// (https://github.com/egeozin/open-scenes, MIT); no code of it is used.

const VS = `#version 300 es
in vec2 a; out vec2 v;
void main() { v = a * 0.5 + 0.5; v.y = 1.0 - v.y; gl_Position = vec4(a, 0.0, 1.0); }`

const FS = `#version 300 es
precision highp float;
in vec2 v; out vec4 o;
uniform sampler2D uColor, uUnlit, uDepth, uNormal;
uniform vec2 uSize;          // map size in pixels
uniform float uF;            // focal length in pixels
uniform vec3 uLPos, uLCol;   // the moving light: metres, camera at the origin, x right, y up, z into the picture
uniform float uOwn, uAmb, uShadow, uTime, uFlicker, uHasUnlit;
uniform vec2 uCam;           // camera offset for the parallax, metres
uniform int uMode;
uniform vec4 uFeet;          // a contact shadow on the floor: centre (uv), half width (uv), strength; strength 0 = none

float metres(vec2 uv) {      // depth_w.png: 16 bits in R,G on a rainbow path
  vec2 t = texture(uDepth, uv).rg * 255.0;
  float w = min((t.x * 256.0 + t.y) / 65535.0, 0.9995);
  return 10.0 * (inversesqrt(1.0 - w) - 1.0);
}
vec3 position(vec2 uv, float z) {
  vec2 p = (uv - 0.5) * uSize;
  return vec3(p.x / uF * z, -p.y / uF * z, z);
}
vec2 project(vec3 P) { return vec2(P.x, -P.y) / P.z * uF / uSize + 0.5; }

// Is the way from P to the light blocked? Walk it in steps; each step is projected back into the picture, and if
// the depth map says a surface stands in front of that step (within a plausible thickness), the light is cut.
// Adapted from playbanana3 (MIT), src/main.js, shadow().
float shadow(vec3 P0, vec3 n, vec3 toLight, float jitter) {
  if (uShadow <= 0.0) return 1.0;
  float occ = 0.0;
  vec3 P = P0 + n * (0.03 * max(P0.z, 0.2));
  for (int i = 0; i < 28; i++) {
    float t = (float(i) + 0.75 + 0.5 * jitter) / 28.0;
    vec3 S = P + toLight * t;
    if (S.z < 0.05) continue;
    vec2 uv = project(S);
    if (uv.x < 0.0 || uv.x > 1.0 || uv.y < 0.0 || uv.y > 1.0) continue;
    float d = metres(uv), behind = S.z - d;
    float lo = 0.04 * d, hi = 0.10 * d + 0.3;
    if (behind > lo && behind < hi) occ = max(occ, smoothstep(lo, lo * 3.0, behind));
  }
  return 1.0 - uShadow * occ;
}

void main() {
  // parallax: a near pixel slides more than a far one when the camera moves sideways
  float z0 = metres(v);
  vec2 uv = v + vec2(uCam.x, -uCam.y) * uF / uSize / max(z0, 0.3);
  uv = clamp(uv, vec2(0.001), vec2(0.999));
  float z = metres(uv);
  vec3 P = position(uv, z);
  vec3 nm = texture(uNormal, uv).rgb;
  vec3 n = normalize(vec3(1.0 - 2.0 * nm.r, 2.0 * nm.g - 1.0, -(2.0 * nm.b - 1.0)));   // red = facing left; z flipped to ours
  vec3 color = texture(uColor, uv).rgb;
  vec3 unlit = mix(color * 0.55, texture(uUnlit, uv).rgb, uHasUnlit);
  vec3 own = color - unlit;                                   // the light painted into the picture, signed
  if (uMode == 1) { o = vec4(color, 1.0); return; }
  if (uMode == 2) { o = vec4(unlit, 1.0); return; }
  if (uMode == 3) { float g = clamp(1.0 - log(z) / log(45.0), 0.0, 1.0); o = vec4(vec3(g), 1.0); return; }
  if (uMode == 4) { o = vec4(n * 0.5 + 0.5, 1.0); return; }
  if (uMode == 5) { o = vec4(max(own, 0.0) * uOwn, 1.0); return; }

  float fl = 1.0;
  if (uFlicker > 0.5) fl = 0.92 + 0.05 * sin(uTime * 11.0) + 0.03 * sin(uTime * 23.7 + 1.3) + 0.02 * sin(uTime * 5.1 + uv.x * 3.0);
  vec3 col = unlit * uAmb + own * uOwn * fl;

  vec3 d = uLPos - P;
  float dist = length(d);
  vec3 L = d / max(dist, 1e-4);
  float nd = max(dot(n, L), 0.0);
  if (nd > 0.0 && dot(uLCol, vec3(1.0)) > 0.0) {
    float jit = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
    float att = 1.0 / (1.0 + dist * dist * 0.35);
    float sh = shadow(P, n, d, jit);
    vec3 V = normalize(-P);
    float spec = pow(max(dot(n, normalize(L + V)), 0.0), 32.0) * 0.25;
    col += (unlit * 2.2 * nd + spec) * uLCol * att * sh;
  }
  if (uFeet.w > 0.0) {                                        // what stands in the room darkens the floor under it
    vec2 q = (v - uFeet.xy) / vec2(uFeet.z, uFeet.z * 0.2 * uSize.x / uSize.y);
    col *= 1.0 - uFeet.w * (1.0 - smoothstep(0.15, 1.0, length(q)));
  }
  o = vec4(col, 1.0);
}`

/** what set() takes, and what `settings` holds */
export interface RoomLight {
  /** the picture's own lamps, 0..1.5 (1 = as painted) */
  own: number
  /** the room without its lamps, 0..1.5 */
  amb: number
  /** the moving light's strength, 0..4 (0 = off) */
  str: number
  /** its distance into the picture, metres */
  dist: number
  /** how dark its shadows are, 0..1 */
  sh: number
  /** how much the picture shifts with the pointer and the sway, 0..1 */
  par: number
  /** 0 relit, 1 the picture, 2 lights out, 3 depth, 4 normals, 5 own light only */
  mode: number
  /** the own lamps flicker (candles) */
  flicker: boolean
  /** a slow camera sway */
  sway: boolean
  /** where the moving light is, -0.5..0.5 from the middle, y up */
  px: number
  py: number
  /** the moving light's colour, '#rrggbb' */
  col: string
}

/** a room's scene.json */
export interface RoomScene {
  size: [number, number]
  files: { color: string; depth: string; normals: string; unlit?: string }
  [key: string]: unknown
}

export interface Room {
  /** the settings as they are (read them; change them with set()) */
  readonly settings: Readonly<RoomLight>
  /** loads a room folder (a URL ending in "/"); the room showing stays until the new one has all arrived. Resolves
   *  false when another load() overtook this one */
  load(base: string): Promise<boolean>
  /** changes some settings; unknown keys and values of the wrong type are ignored */
  set(changes: Partial<RoomLight>): void
  /** the light the room gives something standing in it, for tinting a character: r, g, b 0..1 (1, 1, 1 before a room
   *  is loaded). Follows `own` and `amb` */
  light(): [number, number, number]
  /** a soft shadow on the floor: centre x, y and half width as shares of the canvas (y down), strength 0..1; null removes it */
  feet(at: { x: number; y: number; width: number; strength?: number } | null): void
  /** draws one frame now (the room draws by itself while it sways or flickers, and after each set()) */
  draw(seconds?: number): void
  /** stops drawing and frees the GPU objects */
  dispose(): void
}

/** the pure part of light(): what a room whose lamps give `ownShare` of its brightness shows of each colour */
export function roomTint(unlit: [number, number, number], own: [number, number, number], amb: number, ownGain: number): [number, number, number] {
  const full = [0, 1, 2].map((i) => unlit[i] + own[i])
  const now = [0, 1, 2].map((i) => Math.max(0, unlit[i] * amb + own[i] * ownGain))
  const lum = (c: number[]) => 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]
  const level = lum(full) > 1e-4 ? lum(now) / lum(full) : 1
  const peak = Math.max(now[0], now[1], now[2], 1e-4)
  // the colour of the light (its hue, at full brightness) at the room's level, never brighter than 1.25 of as painted
  const k = Math.min(1.25, level)
  return [now[0] / peak * k, now[1] / peak * k, now[2] / peak * k]
}

/** A room on a canvas. Throws where WebGL2 is missing. */
export function createRoom(canvas: HTMLCanvasElement): Room {
  const gl = canvas.getContext('webgl2', { antialias: false })
  if (!gl) throw new Error('Kynesis: this browser has no WebGL2')
  const shader = (type: number, src: string) => {
    const s = gl.createShader(type)!
    gl.shaderSource(s, src); gl.compileShader(s)
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s) || 'shader')
    return s
  }
  const prog = gl.createProgram()!
  const vs = shader(gl.VERTEX_SHADER, VS), fs = shader(gl.FRAGMENT_SHADER, FS)
  gl.attachShader(prog, vs); gl.attachShader(prog, fs)
  gl.linkProgram(prog)
  if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(prog) || 'program')
  gl.useProgram(prog)
  const buf = gl.createBuffer()
  gl.bindBuffer(gl.ARRAY_BUFFER, buf)
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW)
  const loc = gl.getAttribLocation(prog, 'a')
  gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0)
  const U = (n: string) => gl.getUniformLocation(prog, n)
  const tex = [0, 1, 2, 3].map(() => gl.createTexture())

  const S: RoomLight = { own: 1, amb: 1, str: 1.4, dist: 3.2, sh: 0.7, par: 0.25, mode: 0, flicker: false, sway: true, px: 0.2, py: 0.25, col: '#ff9a4d' }
  let W = 1, H = 1, f = 1, ready = false, loading = 0, alive = true, dirty = true
  let feet: [number, number, number, number] = [0, 0, 0, 0]
  let avgUnlit: [number, number, number] = [1, 1, 1], avgOwn: [number, number, number] = [0, 0, 0]

  const image = (url: string) => new Promise<HTMLImageElement>((ok, ko) => {
    const i = new Image(); i.onload = () => ok(i); i.onerror = () => ko(new Error(`Kynesis: cannot load ${url}`)); i.src = url
  })
  function upload(unit: number, img: HTMLImageElement, name: string, nearest = false) {
    gl!.activeTexture(gl!.TEXTURE0 + unit); gl!.bindTexture(gl!.TEXTURE_2D, tex[unit])
    gl!.pixelStorei(gl!.UNPACK_COLORSPACE_CONVERSION_WEBGL, gl!.NONE)     // the depth bytes must arrive untouched
    gl!.texImage2D(gl!.TEXTURE_2D, 0, gl!.RGBA, gl!.RGBA, gl!.UNSIGNED_BYTE, img)
    const k = nearest ? gl!.NEAREST : gl!.LINEAR                          // two packed bytes cannot be blended
    gl!.texParameteri(gl!.TEXTURE_2D, gl!.TEXTURE_MIN_FILTER, k); gl!.texParameteri(gl!.TEXTURE_2D, gl!.TEXTURE_MAG_FILTER, k)
    gl!.texParameteri(gl!.TEXTURE_2D, gl!.TEXTURE_WRAP_S, gl!.CLAMP_TO_EDGE); gl!.texParameteri(gl!.TEXTURE_2D, gl!.TEXTURE_WRAP_T, gl!.CLAMP_TO_EDGE)
    gl!.uniform1i(U(name), unit)
  }
  /** a picture's mean colour, 0..1 (linear enough for a tint) */
  function mean(img: HTMLImageElement): [number, number, number] {
    try {
      const c = document.createElement('canvas'); c.width = c.height = 8
      const g = c.getContext('2d', { willReadFrequently: true })!
      g.drawImage(img, 0, 0, 8, 8)
      const d = g.getImageData(0, 0, 8, 8).data
      let r = 0, gg = 0, b = 0
      for (let i = 0; i < d.length; i += 4) { r += d[i]; gg += d[i + 1]; b += d[i + 2] }
      return [r / 64 / 255, gg / 64 / 255, b / 64 / 255]
    } catch { return [1, 1, 1] }                                         // a picture from another origin: no tint
  }

  async function load(base: string): Promise<boolean> {
    const mine = ++loading
    const res = await fetch(base + 'scene.json')
    if (!res.ok) throw new Error(`Kynesis: no room at ${base} (HTTP ${res.status})`)
    const scene = await res.json() as RoomScene
    const F = scene.files
    const [color, unlit, depth, normals] = await Promise.all([image(base + F.color), image(base + (F.unlit || F.color)), image(base + F.depth), image(base + F.normals)])
    if (mine !== loading || !alive) return false
    upload(0, color, 'uColor'); upload(1, unlit, 'uUnlit'); upload(2, depth, 'uDepth', true); upload(3, normals, 'uNormal')
    ;[W, H] = scene.size
    f = (W / 2) / Math.tan((60 / 2) * Math.PI / 180)                     // a 60 degree lens is assumed for the picture
    gl!.uniform2f(U('uSize'), W, H); gl!.uniform1f(U('uF'), f); gl!.uniform1f(U('uHasUnlit'), F.unlit ? 1 : 0)
    const c = mean(color)
    avgUnlit = F.unlit ? mean(unlit) : [c[0] * 0.55, c[1] * 0.55, c[2] * 0.55]
    avgOwn = [c[0] - avgUnlit[0], c[1] - avgUnlit[1], c[2] - avgUnlit[2]]
    ready = true; dirty = true
    return true
  }
  function draw(t = performance.now() / 1000) {
    if (!ready || !alive) return
    const dpr = Math.min(devicePixelRatio || 1, 2)
    const cw = Math.round(canvas.clientWidth * dpr), ch = Math.round(canvas.clientHeight * dpr)
    if (!cw || !ch) return
    if (canvas.width !== cw || canvas.height !== ch) { canvas.width = cw; canvas.height = ch }
    gl!.viewport(0, 0, cw, ch)
    const z = S.dist
    const rgb = [1, 3, 5].map((i) => (parseInt(S.col.slice(i, i + 2), 16) || 0) / 255 * S.str)
    gl!.uniform3f(U('uLPos'), S.px * W / f * z, S.py * H / f * z, z)      // under the pointer, at that distance
    gl!.uniform3f(U('uLCol'), rgb[0], rgb[1], rgb[2])
    gl!.uniform1f(U('uOwn'), S.own); gl!.uniform1f(U('uAmb'), S.amb); gl!.uniform1f(U('uShadow'), S.sh)
    gl!.uniform1f(U('uTime'), t); gl!.uniform1f(U('uFlicker'), S.flicker ? 1 : 0); gl!.uniform1i(U('uMode'), S.mode)
    gl!.uniform4f(U('uFeet'), feet[0], feet[1], feet[2], feet[3])
    const sw = S.sway ? [Math.sin(t * 0.5) * 0.06, Math.sin(t * 0.33) * 0.02] : [0, 0]
    gl!.uniform2f(U('uCam'), (sw[0] + S.px * 0.12) * S.par, (sw[1] + S.py * 0.05) * S.par)
    gl!.drawArrays(gl!.TRIANGLE_STRIP, 0, 4)
  }
  // one frame per animation tick while something moves (sway, flicker); otherwise only after a change
  const loop = (now: number) => {
    if (!alive) return
    if (dirty || S.sway || S.flicker) { dirty = false; draw(now / 1000) }
    requestAnimationFrame(loop)
  }
  requestAnimationFrame(loop)

  return {
    settings: S,
    load,
    draw,
    set(changes) {
      const m = changes as Record<string, unknown>, s = S as unknown as Record<string, unknown>
      for (const k in m) if (k in s && typeof m[k] === typeof s[k] && (typeof m[k] !== 'number' || Number.isFinite(m[k]))) s[k] = m[k]
      dirty = true
    },
    light: () => (ready ? roomTint(avgUnlit, avgOwn, S.amb, S.own) : [1, 1, 1]),
    feet(at) {
      const next: [number, number, number, number] = at ? [at.x, at.y, Math.max(0, at.width), Math.max(0, Math.min(1, at.strength ?? 0.45))] : [0, 0, 0, 0]
      if (next.some((v, i) => Math.abs(v - feet[i]) > 1e-4)) { feet = next; dirty = true }
    },
    dispose() {
      alive = false; ready = false
      tex.forEach((t) => gl.deleteTexture(t)); gl.deleteBuffer(buf); gl.deleteProgram(prog); gl.deleteShader(vs); gl.deleteShader(fs)
    },
  }
}
