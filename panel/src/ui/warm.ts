import { heatmapFragmentShader } from '@paper-design/shaders';
import type { Painter } from './shader';
// The package keeps this to itself. Chrome finds a program again only when both halves are the same.
import { vertexShaderSource } from '../../node_modules/@paper-design/shaders/dist/vertex-shader.js';

/**
 * A worker: builds the star's program and draws once with it, then answers what drew it. The first time after
 * Chrome has started this takes over a second, and nothing else can happen where it runs. After that Chrome keeps the
 * program, and the panel has it at once.
 */
function build(failIfMajorPerformanceCaveat: boolean) {
  const gl = new OffscreenCanvas(8, 8).getContext('webgl2', { failIfMajorPerformanceCaveat });
  if (!gl) return false;
  const program = gl.createProgram();
  for (const [type, source] of [[gl.VERTEX_SHADER, vertexShaderSource], [gl.FRAGMENT_SHADER, heatmapFragmentShader]] as const) {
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
