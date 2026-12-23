// The thermal visor without a second drawing of the world: while it's on, the walk's two passes go into a picture of our own instead of onto the canvas.
// Pieces and machines write their temperature into its alpha (looks-paint.js), the sky gets a number of its own, the land leaves it at 1. One pass over the
// whole screen then gives false colours, with the edges of the normal picture as thin lines. It hangs on the scene's own hooks, so nothing has to call it.
import * as THREE from '../../vendor/three.module.js';
import { RAMP, VISOR } from './looks-ramp.js';
import { MINE, SKY } from './looks-paint.js';
const vec = (h) => `vec3(${[1, 3, 5].map((i) => (parseInt(h.slice(i, i + 2), 16) / 255).toFixed(4)).join(', ')})`;
export const RAMP_GLSL = `vec3 ramp(float q) { q = clamp(q, 0.0, 1.0); vec3 c = ${vec(RAMP[0][1])}; ${RAMP.slice(1).map(([at, c], i) => `c = mix(c, ${vec(c)}, clamp((q - ${RAMP[i][0].toFixed(3)}) / ${(at - RAMP[i][0]).toFixed(3)}, 0.0, 1.0));`).join(' ')} return c; }`;
const FRAG = `uniform sampler2D uFrame; uniform vec2 uPx; uniform float uAir, uClear; varying vec2 vUv; ${RAMP_GLSL}
bool warmAir(vec4 f) { return f.r > 0.99 && f.g < 0.01 && f.b > 0.99; }                       // a dot of a puff (looks-air.js); nothing else in the world is this colour
float lum(vec3 c) { return dot(c, vec3(0.3, 0.59, 0.11)); }
float heat(vec4 f) { return f.a > ${((SKY + 1) / 2).toFixed(4)} ? uAir + 0.055 * (lum(f.rgb) - 0.42) : f.a > ${((SKY + MINE) / 2).toFixed(4)} ? uAir - 0.17 * uClear : 1.0 - f.a / ${MINE}; }
void main() {
  vec4 f = texture2D(uFrame, vUv), r = texture2D(uFrame, vUv + vec2(uPx.x, 0.0)), l = texture2D(uFrame, vUv - vec2(uPx.x, 0.0)), u = texture2D(uFrame, vUv + vec2(0.0, uPx.y)), d = texture2D(uFrame, vUv - vec2(0.0, uPx.y));
  float n = 0.0, hot = 0.0; if (warmAir(f)) { n++; hot += heat(f); } if (warmAir(r)) { n++; hot += heat(r); } if (warmAir(l)) { n++; hot += heat(l); } if (warmAir(u)) { n++; hot += heat(u); } if (warmAir(d)) { n++; hot += heat(d); }
  if (n > 0.0) { if (warmAir(f)) f = !warmAir(r) ? r : !warmAir(l) ? l : !warmAir(u) ? u : d; if (warmAir(r)) r = f; if (warmAir(l)) l = f; if (warmAir(u)) u = f; if (warmAir(d)) d = f; }   // what lies behind it, without an edge round every dot
  float q = heat(f), m = lum(f.rgb), light = (abs(lum(r.rgb) - lum(l.rgb)) + abs(lum(u.rgb) - lum(d.rgb))) / (0.12 + m + 0.5 * (lum(r.rgb) + lum(l.rgb))), warm = abs(heat(r) - heat(l)) + abs(heat(u) - heat(d)), kind = step(0.02, abs(r.a - l.a)) * step(${MINE}, max(r.a, l.a)) + step(0.02, abs(u.a - d.a)) * step(${MINE}, max(u.a, d.a));
  if (f.a > ${((SKY + MINE) / 2).toFixed(4)} && f.a < ${((SKY + 1) / 2).toFixed(4)}) light = 0.0;                      // stars and clouds leave no lines
  bool mine = f.a < ${((SKY + MINE) / 2).toFixed(4)}; float line = max(smoothstep(mine ? 0.10 : 0.34, mine ? 0.42 : 0.95, light) * (mine ? 0.72 : 0.34), max(smoothstep(0.05, 0.16, warm) * 0.5, min(kind, 1.0) * 0.8));
  vec3 c = ramp(q + (mine ? 0.05 * (m - 0.4) : 0.0)); float tone = dot(c, vec3(0.2126, 0.7152, 0.0722)); c = mix(c, tone > 0.34 ? c * 0.16 : c * 0.5 + vec3(0.42, 0.44, 0.52), line); gl_FragColor = vec4(n > 0.0 ? mix(c, ramp(hot / n), n / 5.0) : c, 1.0);
}`;
export function createVisor(ctx, U) {
  const { scene, camera, renderer } = ctx, target = new THREE.WebGLRenderTarget(4, 4, { type: THREE.UnsignedByteType, format: THREE.RGBAFormat, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, depthBuffer: true, stencilBuffer: false });
  target.texture.minFilter = target.texture.magFilter = THREE.NearestFilter;
  const mat = new THREE.ShaderMaterial({ name: 'visor', depthTest: false, depthWrite: false, uniforms: { uFrame: { value: target.texture }, uPx: { value: new THREE.Vector2() }, uAir: { value: 0 }, uClear: U.uClear }, vertexShader: 'varying vec2 vUv; void main() { vUv = position.xy * 0.5 + 0.5; gl_Position = vec4(position.xy, 0.0, 1.0); }', fragmentShader: FRAG });
  const tri = new THREE.BufferGeometry(); tri.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3)); const quad = new THREE.Mesh(tri, mat), flat = new THREE.Scene(), eye = new THREE.Camera(); quad.frustumCulled = false; flat.add(quad);
  const size = new THREE.Vector2(), back = new THREE.Color(), was = { before: scene.onBeforeRender, after: scene.onAfterRender }; let on = false, open = false, busy = false;
  // Where nothing solid was drawn there is sky: one more triangle at the very back, after the sky's own, that writes the alpha and nothing else. It's drawn with the far things only (layer 1)
  const skyMat = new THREE.ShaderMaterial({ name: 'sky for the visor', depthWrite: false, transparent: true, blending: THREE.CustomBlending, blendSrc: THREE.ZeroFactor, blendDst: THREE.OneFactor, blendSrcAlpha: THREE.OneFactor, blendDstAlpha: THREE.ZeroFactor, vertexShader: 'void main() { gl_Position = vec4(position.xy, 1.0, 1.0); }', fragmentShader: `void main() { gl_FragColor = vec4(0.0, 0.0, 0.0, ${SKY}); }` });
  const sky = new THREE.Mesh(tri, skyMat); sky.frustumCulled = false; sky.renderOrder = 1001; sky.layers.set(1); sky.visible = false;
  const begin = (cam) => {                                            // before each of the walk's two passes
    if (!on || busy || cam !== camera) return;
    if (camera.far > 1000 && renderer.getRenderTarget() === null) {
      renderer.getDrawingBufferSize(size); if (target.width !== size.x || target.height !== size.y) target.setSize(size.x, size.y); renderer.getClearColor(back); const a = renderer.getClearAlpha(), auto = renderer.autoClear;
      renderer.setRenderTarget(target); renderer.setClearColor(0x000000, 1); renderer.clear(true, true, false); renderer.setClearColor(back, a); renderer.autoClear = auto; open = true;
    }
  };
  const end = (cam) => {
    if (!open || busy || cam !== camera || camera.far > 1000) return; busy = true; open = false; renderer.setRenderTarget(null); mat.uniforms.uPx.value.set(1 / size.x, 1 / size.y).multiplyScalar(Math.max(1, Math.round(renderer.getPixelRatio()))); renderer.render(flat, eye); busy = false;
  };
  scene.onBeforeRender = function (r, s, cam, t) { was.before?.call(this, r, s, cam, t); begin(cam); }; scene.onAfterRender = function (r, s, cam) { was.after?.call(this, r, s, cam); end(cam); };
  return {
    target, sky, get on() { return on; }, set(yes, air) { mat.uniforms.uAir.value = (air - VISOR.from) / (VISOR.to - VISOR.from); U.uVisor.value = yes ? 1 : 0; if (yes !== on) { on = sky.visible = yes; if (!yes && open) { renderer.setRenderTarget(null); open = false; } } },
    dispose() { if (open) renderer.setRenderTarget(null); on = open = false; sky.removeFromParent(); skyMat.dispose(); scene.onBeforeRender = was.before; scene.onAfterRender = was.after; target.dispose(); mat.dispose(); tri.dispose(); },
  };
}
