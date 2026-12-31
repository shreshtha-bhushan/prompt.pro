import type { Painter } from './logo-shader-live';
import { fragmentShaderSource } from './logo-shader-heat';
import { vertexShaderSource } from './logo-shader-vertex';

/**
 * A worker: builds the logo shader's program and draws once with it, then answers what drew it. The first time after
 * Chrome has started this takes over a second, and nothing else can happen where it runs. After that Chrome keeps the
 * program, and the page has it at once.
 */
function build(failIfMajorPerformanceCaveat: boolean) {
  const gl = new OffscreenCanvas(8, 8).getContext('webgl2', { failIfMajorPerformanceCaveat });
  if (!gl) return false;
  // Some browsers hand out the processor's drawing as a graphics card
  const info = failIfMajorPerformanceCaveat && gl.getExtension('WEBGL_debug_renderer_info');
  if (info && /basic render|swiftshader|llvmpipe|software/i.test(String(gl.getParameter(info.UNMASKED_RENDERER_WEBGL)))) return false;
  const program = gl.createProgram();
  for (const [type, source] of [[gl.VERTEX_SHADER, vertexShaderSource], [gl.FRAGMENT_SHADER, fragmentShaderSource]] as const) {
    const shader = gl.createShader(type)!;
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    gl.attachShader(program, shader);
  }
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) return false;
  gl.useProgram(program);
  const at = gl.getAttribLocation(program, 'a_position');
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, -1, 1, 1, -1, 1, 1]), gl.STATIC_DRAW);
  gl.enableVertexAttribArray(at);
  gl.vertexAttribPointer(at, 2, gl.FLOAT, false, 0, 0);
  gl.drawArrays(gl.TRIANGLES, 0, 6);
  gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(4)); // waits until it is drawn
  return true;
}

let by: Painter | null = null;
try { by = build(true) ? 'card' : build(false) ? 'processor' : null; } catch { /* the still picture stays */ }
postMessage(by);
