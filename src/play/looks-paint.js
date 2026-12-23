// The materials of the game part. Light, haze, night and exposure are the walk's (LIGHT_GLSL). On top of them: what warmth does to a surface (frost, glow),
// lamps and fires in rooms, and, with the visor on, a number for the temperature in every pixel's alpha (looks-visor.js turns it into colours).
import * as THREE from '../../vendor/three.module.js';
import { LIGHT_GLSL } from '../walk/light.js';
import { VISOR } from './looks-ramp.js';
export const LAMPS = 12, TABLE = 2048;                                // lights at once; rows of the table of temperatures
export const MINE = 0.9, SKY = 0.95;                                  // alpha with the visor on: MINE..0 is a temperature, the hottest 0 (so a rope or a snowflake that blends over it reads colder, not hotter), SKY the sky, 1 the land

const VERT = `attribute vec4 aN, aC, aH; attribute vec2 aU; uniform highp sampler2D uTable; varying vec3 vWp, vN; varying vec2 vU; varying vec4 vC; varying float vT, vHot, vCold; flat varying vec4 vF;
#ifdef MOVING
attribute vec4 aM, aX;
vec3 turn(vec3 p, vec3 a, float t) { float c = cos(t), s = sin(t); return p * c + cross(a, p) * s + a * dot(a, p) * (1.0 - c); }
#endif
vec4 row(float i) { return texelFetch(uTable, ivec2(int(i + 0.5), 0), 0); }                  // °C, speed, how far it has turned, its room (or how high its fire burns)
void main() {
  vec3 p = position, n = aN.xyz; vec4 A = row(aH.x), B = row(aH.y); int flags = int(aH.w + 0.5); bool machine = (flags & 8) != 0;
#ifdef MOVING
  { int k = int(aM.w + 0.5); float at = A.z, f = fract(at);
    if (k == 1) p.y -= aX.w * (smoothstep(0.0, 0.3, f) - smoothstep(0.5, 0.95, f));                                          // a ram: down, a moment's rest, up
    else if (k == 2) { p = aM.xyz + turn(p - aM.xyz, aX.xyz, 6.28318 * f * aX.w); n = turn(n, aX.xyz, 6.28318 * f * aX.w); }    // a wheel
    else if (k == 3) { float a = aX.w * (smoothstep(0.0, 0.3, f) - smoothstep(0.5, 0.95, f)) - 0.5 * aX.w; p = aM.xyz + turn(p - aM.xyz, aX.xyz, a); n = turn(n, aX.xyz, a); }   // an arm: there and back
    else if (k == 5) { float a = aX.w * sin(6.28318 * at); p = aM.xyz + turn(p - aM.xyz, aX.xyz, a); n = turn(n, aX.xyz, a); }   // a jaw, bellows
    else if (k == 4) p = A.y > 0.02 ? p + aX.xyz * aX.w * f : aM.xyz + (p - aM.xyz) * 0.0; }                                   // goods on a belt: each goes as far as the next one lay
#endif
  vT = mix(A.r, B.r, aH.z * 0.001); vHot = machine ? smoothstep(57.0, 95.0, A.r) : 0.0; vCold = machine ? A.r + 70.0 * B.a + 3.0 * A.y : vT; vF = vec4(aN.w * 127.0, aH.w, A.a, machine ? B.a : 1.0); vU = aU; vC = vec4(pow(aC.rgb, vec3(2.2)), aC.a);
  vWp = (modelMatrix * vec4(p, 1.0)).xyz; vN = mat3(modelMatrix) * n; gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
}`;
const FRAG = `varying vec3 vWp, vN; varying vec2 vU; varying vec4 vC; varying float vT, vHot, vCold; flat varying vec4 vF; uniform float uVisor; uniform vec4 uLampAt[${LAMPS}], uLampCol[${LAMPS}]; uniform int uLamps; ${LIGHT_GLSL}
float sHash(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
float sNoise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(sHash(i), sHash(i + vec2(1.0, 0.0)), f.x), mix(sHash(i + vec2(0.0, 1.0)), sHash(i + vec2(1.0, 1.0)), f.x), f.y); }
float px; float shown(float period) { return 1.0 - smoothstep(0.2, 0.6, px / period); }
float groove(float v, float period, float w) { return (1.0 - smoothstep(w, w + px + 0.002, abs(fract(v / period + 0.5) - 0.5) * period)) * shown(period); }
void main() {
  vec3 n = normalize(vN), eye = normalize(vWp - cameraPosition), a = vC.rgb; if (!gl_FrontFacing) n = -n; int k = int(vF.x + 0.5), flags = int(vF.y + 0.5); vec2 q = vU; px = max(length(dFdx(q)), length(dFdy(q)));
  bool inside = (flags & 2) != 0, covered = (flags & 4) != 0, machine = (flags & 8) != 0; float fire = vF.w, shine = 0.0, ice = 0.0, cloud = sNoise(q * 0.7 + 3.0); a *= 0.9 + 0.2 * cloud;
  if (k == 1) { float b = floor(q.x / 0.2), t = sHash(vec2(b, 7.0)); a *= (0.84 + 0.3 * mix(0.5, t, shown(0.2))) * (1.0 - 0.5 * groove(q.x, 0.2, 0.007)) * (0.93 + 0.14 * mix(0.5, sNoise(vec2(b * 5.0 + q.x * 14.0, q.y * 1.1)), shown(0.1))) * (1.0 - 0.2 * groove(q.y - 0.02, 2.0, 0.012)); }
  else if (k == 2) { float b = floor(q.y / 0.2), t = sHash(vec2(b, 9.0)); a *= (0.84 + 0.3 * mix(0.5, t, shown(0.2))) * (1.0 - 0.5 * groove(q.y, 0.2, 0.007)) * (1.0 - 0.35 * groove(q.x + t * 3.0, 3.0, 0.008)) * (0.93 + 0.14 * mix(0.5, sNoise(vec2(q.x * 1.1, b * 5.0 + q.y * 14.0)), shown(0.1))); }
  else if (k == 3) { float r = floor(q.y / 0.08333), o = q.x + 0.125 * mod(r, 2.0), t = sHash(vec2(floor(o / 0.25), r)), m = max(groove(q.y, 0.08333, 0.006), groove(o, 0.25, 0.006)); a *= 0.74 + 0.5 * mix(0.5, t, shown(0.25)); a = mix(a, vec3(0.25, 0.225, 0.2), 0.62 * m); a = mix(a, vec3(0.25, 0.16, 0.12), 0.12 * (1.0 - shown(0.0833))); }
  else if (k == 4) { float w = sin(q.x * 52.36) * shown(0.12); a *= 1.0 + 0.16 * w - 0.35 * groove(q.x, 1.0, 0.006); shine = 0.2; }
  else if (k == 5) { a *= 1.0 - 0.4 * max(groove(q.x, 1.0, 0.007), groove(q.y, 3.0, 0.007)); shine = 0.06; }
  else if (k == 6) { a *= 0.86 + 0.28 * mix(0.5, sNoise(q * 21.0), shown(0.06)); a = mix(a, vec3(0.13, 0.055, 0.025), 0.35 * smoothstep(0.62, 0.86, sNoise(q * 3.3 + 7.0))); shine = 0.1; }
  else if (k == 7) a *= (0.82 + 0.3 * sNoise(q * 4.0)) * (1.0 - 0.35 * smoothstep(0.035, 0.0, abs(sNoise(q * 3.1 + 11.0) - 0.5)) * shown(0.05)) * (0.94 + 0.12 * mix(0.5, sNoise(q * 31.0), shown(0.05)));
  else if (k == 8) { float r = floor(q.y / 0.25), o = q.x + 0.21 * mod(r, 2.0) + 0.1 * sHash(vec2(r, 3.0)), t = sHash(vec2(floor(o / 0.42), r)); a *= (0.74 + 0.48 * mix(0.5, t, shown(0.42))) * (1.0 - 0.5 * max(groove(q.y, 0.25, 0.01), groove(o, 0.42, 0.01))) * (0.9 + 0.2 * mix(0.5, sNoise(q * 9.0), shown(0.11))); }
  else if (k == 9) a *= 0.55 + 0.9 * mix(0.5, sNoise(q * 13.0 + n.xz * 3.0), shown(0.08)) * (0.7 + 0.6 * mix(0.5, sNoise(q * 29.0), shown(0.04)));
  else if (k == 10) { a *= 0.94 + 0.12 * mix(0.5, sNoise(q * vec2(3.0, 40.0)), shown(0.03)); shine = 0.28; }
  else if (k == 11) a *= (0.88 + 0.24 * mix(0.5, sNoise(q * 26.0), shown(0.05))) * (1.0 - 0.4 * groove(q.x, 1.0, 0.012)) * (0.95 + 0.1 * sHash(vec2(floor(q.x), 5.0)));
  else if (k == 12) { float t = 0.72 + 0.5 * sNoise(q * 7.0 + vec2(0.0, -uTime * 0.9)) - 0.2 * sNoise(q * 19.0 + vec2(uTime * 0.7, 0.0)); a = mix(vec3(0.012, 0.01, 0.01), a * vec3(1.0, t, t * t) * (0.75 + 0.5 * t), clamp(fire, 0.0, 1.0)); }
  // snow a blizzard has laid on what lies open, and frost that creeps over what is colder than about five below
  float fresh = inside || covered ? 0.0 : uFresh * smoothstep(0.45, 0.8, n.y); a = mix(a, vec3(0.72, 0.77, 0.83), 0.9 * fresh);
  if ((flags & 1) != 0 && vCold < -4.0) {                                  /* it begins as a thin bloom in patches, joins up, and at last lies thick, with a fine grain and feathers in it */
    float cold = clamp((-4.0 - vCold) / 20.0, 0.0, 1.0), wide = 0.6 * sNoise(q * 1.1 + 5.0) + 0.4 * sNoise(q * 3.7), fine = mix(0.5, 0.55 * sNoise(vec2(q.x * 9.0 + q.y * 17.0, q.y * 11.0 - q.x * 15.0)) + 0.45 * sNoise(q * 31.0), shown(0.09)), grain = 0.62 * wide + 0.38 * fine;
    ice = smoothstep(grain - 0.28, grain + 0.3, cold * 1.5 - 0.12 + 0.1 * n.y) * (0.36 + 0.42 * cold); a = mix(a, vec3(0.64, 0.74, 0.86) * mix(0.66 + 0.6 * fine, 0.86 + 0.2 * fine, cold), ice); shine *= 1.0 - ice; }
  float open = inside ? 0.3 : covered ? 0.6 : n.y < -0.4 ? 0.55 : 1.0; vec3 c = aaLit(a, n, vWp, open);
  if (shine > 0.0) { vec3 r = reflect(eye, n); r.y = abs(r.y); c = mix(c, (inside ? 0.25 : 1.0) * aaSky(r) * (0.35 + 0.65 * a), shine * (0.6 + 0.4 * pow(1.0 - abs(dot(eye, n)), 3.0))); }
  // lamps and fires light their own room, and nothing through a wall
  vec3 lit = vec3(0.0); for (int i = 0; i < uLamps; i++) { if (abs(uLampCol[i].w - vF.z) > 0.5) continue; vec3 l = uLampAt[i].xyz - vWp; float d2 = dot(l, l), r = uLampAt[i].w; lit += uLampCol[i].rgb * (0.3 + 0.7 * max(dot(n, l * inversesqrt(d2 + 0.01)), 0.0)) / (1.0 + 5.0 * d2 / (r * r)) * smoothstep(r * r * 2.2, 0.0, d2); }
  c += a * lit * (inside ? 1.0 : mix(0.3, 1.0, uNight)) / uExposure;
  if (ice > 0.0) c = mix(c, dot(c, vec3(0.3, 0.55, 0.15)) * vec3(0.86, 1.04, 1.26), 0.8 * ice);   // ice is white by lamplight too
  c += vC.rgb * vC.a * fire * (k == 12 ? 1.5 * (0.8 + 0.35 * sNoise(vec2(uTime * 2.3, vF.z))) : 1.1) / uExposure;
  if (machine && vHot > 0.0) { float t = smoothstep(0.25, 0.8, 0.65 * sNoise(q * 1.3 + 9.0) + 0.35 * sNoise(q * 5.0)), f = 0.45 + 0.55 * abs(dot(eye, n)); c += mix(vec3(0.5, 0.02, 0.003), vec3(1.0, 0.24, 0.03), vHot) * vHot * f * (0.12 + 0.3 * t * vHot + 0.2 * t) / uExposure; }   // hot iron: dull red in patches at first, orange when it's far too hot
  gl_FragColor = aaOut(aaHaze(c, vWp)); if (uVisor > 0.5) gl_FragColor.a = ${MINE} * (1.0 - clamp((vT - ${VISOR.from.toFixed(1)}) / ${(VISOR.to - VISOR.from).toFixed(1)}, 0.0, 1.0));
}`;
export function paint(light) {                                        // both materials share their uniforms
  const rows = new Float32Array(TABLE * 4), table = new THREE.DataTexture(rows, TABLE, 1, THREE.RGBAFormat, THREE.FloatType); table.minFilter = table.magFilter = THREE.NearestFilter; table.needsUpdate = true;
  const four = () => Array.from({ length: LAMPS }, () => new THREE.Vector4()), U = { ...light.U, uTable: { value: table }, uVisor: { value: 0 }, uLampAt: { value: four() }, uLampCol: { value: four() }, uLamps: { value: 0 } };
  const make = (defines) => new THREE.ShaderMaterial({ name: 'play', vertexShader: VERT, fragmentShader: FRAG, uniforms: U, defines, side: THREE.DoubleSide });
  const still = make({}), moving = make({ MOVING: 1 }); return { U, rows, table, still, moving, dispose() { table.dispose(); still.dispose(); moving.dispose(); } };
}
// What is being placed: pale and see-through, or red and striped (so it can be told without the colour); its edges are bars, so the outline is clear from anywhere. aC.a: how solid
export function ghostPaint(light) {
  return new THREE.ShaderMaterial({ name: 'ghost', transparent: true, depthWrite: false, side: THREE.DoubleSide, uniforms: { ...light.U, uTint: { value: new THREE.Color(1, 1, 1) }, uBad: { value: 0 } },
    vertexShader: 'attribute vec4 aN, aC; varying vec3 vN; varying vec4 vC; void main() { vN = aN.xyz; vC = aC; vec4 v = modelViewMatrix * vec4(position, 1.0); v.xyz *= 0.9985; gl_Position = projectionMatrix * v; }',
    fragmentShader: `varying vec3 vN; varying vec4 vC; uniform vec3 uTint; uniform float uBad, uTime; void main() { float edge = step(0.9, vC.a), l = 0.9 + 0.1 * vN.y + 0.06 * vN.x, stripe = uBad * step(0.62, fract((gl_FragCoord.x + gl_FragCoord.y) / 22.0)); gl_FragColor = vec4(uTint * mix(l * (0.86 + 0.14 * vC.g), 1.0, edge), mix(vC.a * (0.85 + 0.15 * sin(uTime * 3.0)) + 0.22 * stripe, 0.95, edge)); }` });
}
// Light on the ground before a fire or an open door by night: a soft patch that lies on the land. aP: where in the patch, how strong; aRow: the row whose last number is its fire (0: always lit)
export function poolPaint(light, table) {
  return new THREE.ShaderMaterial({ name: 'pools', transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor, uniforms: { ...light.U, uTable: { value: table } },
    vertexShader: 'attribute vec3 aP, aTint; attribute float aRow; uniform highp sampler2D uTable; varying vec3 vP, vWp, vTint; void main() { float fire = aRow < 0.5 ? 1.0 : texelFetch(uTable, ivec2(int(aRow + 0.5), 0), 0).a; vP = vec3(aP.xy, aP.z * fire); vTint = aTint; vec4 p = modelMatrix * vec4(position, 1.0); vWp = p.xyz; vec4 v = viewMatrix * p; v.xyz *= 0.9965; gl_Position = projectionMatrix * v; }',
    fragmentShader: `varying vec3 vP, vWp, vTint; ${LIGHT_GLSL} void main() { float r = dot(vP.xy, vP.xy); if (r > 1.0) discard; float f = (1.0 - r) * (1.0 - r) / (1.0 + 3.0 * r) * max(uNight, 1.0 - uDay) * (1.0 - aaHazeAmount(vWp)) * (0.94 + 0.06 * sin(uTime * 8.0 + vWp.x)); gl_FragColor = vec4(vTint * vP.z * f, 1.0); }` });
}
