// Kynesis: the light of a room's moving lamp on the character. The room is relit from its depth and normal maps; the
// character is a flat picture with neither. So it gets what a flat picture can take honestly: a soft gain on the side
// the lamp is on, in the lamp's colour, falling off across the figure, and a little shade on the far side. Two
// full-canvas passes drawn over the character's own pixels in its WebGL context, right after its frame:
//   shade:  colour × (1 − shade(d))          blend (ZERO, SRC_COLOR)
//   gain:   colour × (1 + lamp colour × g(d)) blend (DST_COLOR, ONE)
// Alpha is left alone in both, so only where the character is drawn changes. The canvas is premultiplied, and scaling
// its colour keeps it so. Every piece of GL state this touches is put back.

/** the most the lamp adds to a colour (0.3: a clear side light that does not burn skin) and the most the far side loses */
export const LIGHT_MAX = 0.3, SHADE_MAX = 0.14

/** how much the lamp adds at a point, 0..LIGHT_MAX: `d` the distance from the lamp in canvas widths, `strength` 0..1.
 *  The same curve the shader draws */
export function lightGain(d: number, strength: number): number {
  const s = Math.max(0, Math.min(1, strength))
  return LIGHT_MAX * s * Math.exp(-(d * d) / (2 * 0.42 * 0.42))
}
/** how much the far side loses, 0..SHADE_MAX */
export function lightShade(d: number, strength: number): number {
  const s = Math.max(0, Math.min(1, strength)), t = Math.max(0, Math.min(1, (d - 0.3) / 0.9))
  return SHADE_MAX * s * t * t * (3 - 2 * t)
}
/** a room's lamp strength (its slider, 0..4) as the character takes it, 0..1: a soft knee, so a slider at 4 does not burn */
export const lampStrength = (roomStrength: number) => Math.tanh(Math.max(0, roomStrength) / 2.2)

export interface CharacterLight {
  /** draws the light over what the canvas holds now. x, y: the lamp, shares of the canvas from its top left;
   *  color: r, g, b 0..1; strength 0..1 (0 draws nothing) */
  draw(lamp: { x: number; y: number; color: [number, number, number]; strength: number }): void
  dispose(): void
}

const VS = `#version 300 es
in vec2 a; out vec2 v;
void main() { v = a * 0.5 + 0.5; v.y = 1.0 - v.y; gl_Position = vec4(a, 0.0, 1.0); }`
const FS = `#version 300 es
precision mediump float;
in vec2 v; out vec4 o;
uniform vec2 uLamp; uniform vec3 uCol; uniform float uAspect, uStrength; uniform int uPass;
void main() {
  vec2 q = v - uLamp; q.y /= uAspect;                 // distances in canvas widths
  float d = length(q);
  if (uPass == 0) {
    float t = clamp((d - 0.3) / 0.9, 0.0, 1.0);
    o = vec4(vec3(1.0 - ${SHADE_MAX.toFixed(3)} * uStrength * t * t * (3.0 - 2.0 * t)), 1.0);
  } else {
    o = vec4(uCol * ${LIGHT_MAX.toFixed(3)} * uStrength * exp(-(d * d) / ${(2 * 0.42 * 0.42).toFixed(4)}), 1.0);
  }
}`

export function createCharacterLight(gl: WebGL2RenderingContext): CharacterLight {
  const shader = (type: number, src: string) => {
    const s = gl.createShader(type)!
    gl.shaderSource(s, src); gl.compileShader(s)
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error('Kynesis: ' + gl.getShaderInfoLog(s))
    return s
  }
  // every binding made here is put back at once: the player's own program, vertex array and buffer stay as it left them
  const wasProg = gl.getParameter(gl.CURRENT_PROGRAM) as WebGLProgram | null
  const wasVao = gl.getParameter(gl.VERTEX_ARRAY_BINDING) as WebGLVertexArrayObject | null
  const wasBuf = gl.getParameter(gl.ARRAY_BUFFER_BINDING) as WebGLBuffer | null
  const vs = shader(gl.VERTEX_SHADER, VS), fs = shader(gl.FRAGMENT_SHADER, FS)
  const prog = gl.createProgram()!
  gl.attachShader(prog, vs); gl.attachShader(prog, fs); gl.linkProgram(prog)
  if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) throw new Error('Kynesis: ' + gl.getProgramInfoLog(prog))
  const vao = gl.createVertexArray()!, buf = gl.createBuffer()!
  gl.bindVertexArray(vao)
  gl.bindBuffer(gl.ARRAY_BUFFER, buf)
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW)
  const loc = gl.getAttribLocation(prog, 'a')
  gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0)
  gl.bindVertexArray(wasVao); gl.bindBuffer(gl.ARRAY_BUFFER, wasBuf); gl.useProgram(wasProg)
  const U = (n: string) => gl.getUniformLocation(prog, n)
  const uLamp = U('uLamp'), uCol = U('uCol'), uAspect = U('uAspect'), uStrength = U('uStrength'), uPass = U('uPass')
  let alive = true

  return {
    draw(lamp) {
      const s = Math.max(0, Math.min(1, lamp.strength))
      if (!alive || !(s > 0.004) || gl.isContextLost()) return
      const w = gl.drawingBufferWidth, h = gl.drawingBufferHeight
      if (!w || !h) return
      const was = {
        prog: gl.getParameter(gl.CURRENT_PROGRAM) as WebGLProgram | null, vao: gl.getParameter(gl.VERTEX_ARRAY_BINDING) as WebGLVertexArrayObject | null,
        blend: gl.isEnabled(gl.BLEND), stencil: gl.isEnabled(gl.STENCIL_TEST), scissor: gl.isEnabled(gl.SCISSOR_TEST), depth: gl.isEnabled(gl.DEPTH_TEST),
        sRGB: gl.getParameter(gl.BLEND_SRC_RGB) as number, dRGB: gl.getParameter(gl.BLEND_DST_RGB) as number,
        sA: gl.getParameter(gl.BLEND_SRC_ALPHA) as number, dA: gl.getParameter(gl.BLEND_DST_ALPHA) as number,
      }
      gl.useProgram(prog); gl.bindVertexArray(vao)
      gl.disable(gl.STENCIL_TEST); gl.disable(gl.SCISSOR_TEST); gl.disable(gl.DEPTH_TEST); gl.enable(gl.BLEND)
      gl.uniform2f(uLamp, lamp.x, lamp.y); gl.uniform3f(uCol, lamp.color[0], lamp.color[1], lamp.color[2])
      gl.uniform1f(uAspect, w / h); gl.uniform1f(uStrength, s)
      gl.uniform1i(uPass, 0); gl.blendFuncSeparate(gl.ZERO, gl.SRC_COLOR, gl.ZERO, gl.ONE); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4)
      gl.uniform1i(uPass, 1); gl.blendFuncSeparate(gl.DST_COLOR, gl.ONE, gl.ZERO, gl.ONE); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4)
      gl.blendFuncSeparate(was.sRGB, was.dRGB, was.sA, was.dA)
      if (!was.blend) gl.disable(gl.BLEND)
      if (was.stencil) gl.enable(gl.STENCIL_TEST)
      if (was.scissor) gl.enable(gl.SCISSOR_TEST)
      if (was.depth) gl.enable(gl.DEPTH_TEST)
      gl.bindVertexArray(was.vao); gl.useProgram(was.prog)
    },
    dispose() {
      if (!alive) return
      alive = false
      gl.deleteProgram(prog); gl.deleteShader(vs); gl.deleteShader(fs); gl.deleteBuffer(buf); gl.deleteVertexArray(vao)
    },
  }
}
