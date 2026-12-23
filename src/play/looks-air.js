// Smoke and steam: a few hundred soft puffs, one drawing. Each source gives off so many a second; a puff rises, slows down, takes on the wind and thins out.
// Through the visor the same puffs are warm air: dots that carry their temperature, thicker where the puff is, which looks-visor.js makes soft again.
import * as THREE from '../../vendor/three.module.js';
import { LIGHT_GLSL } from '../walk/light.js';
import { hash } from '../gen/noise.js';
import { rampAt } from './looks-ramp.js';
import { MINE } from './looks-paint.js';
export const PUFFS = 420;
export function createAir(light, visor = { value: 0 }) {
  const g = new THREE.InstancedBufferGeometry(), at = new THREE.InstancedBufferAttribute(new Float32Array(PUFFS * 4), 4), look = new THREE.InstancedBufferAttribute(new Float32Array(PUFFS * 4), 4); at.setUsage(THREE.DynamicDrawUsage); look.setUsage(THREE.DynamicDrawUsage);
  g.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0]), 3)); g.setIndex([0, 1, 2, 0, 2, 3]); g.setAttribute('aAt', at); g.setAttribute('aLook', look); g.instanceCount = 0;   // aAt: middle, size · aLook: how white, how thick, which way up, warmth of a fire below
  const mat = new THREE.ShaderMaterial({ name: 'puffs', transparent: true, depthWrite: false, uniforms: { ...light.U, uVisor: visor },
    vertexShader: 'attribute vec4 aAt, aLook; varying vec2 vQ; varying vec4 vL; varying vec3 vWp; void main() { float c = cos(aLook.z), s = sin(aLook.z); vQ = position.xy; vL = aLook; vec2 q = mat2(c, s, -s, c) * position.xy * aAt.w; vec4 v = viewMatrix * vec4(aAt.xyz, 1.0); vWp = aAt.xyz; v.xy += q; gl_Position = projectionMatrix * v; }',
    fragmentShader: `varying vec2 vQ; varying vec4 vL; varying vec3 vWp; uniform float uVisor; ${LIGHT_GLSL}
float h2(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); } float n2(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(h2(i), h2(i + vec2(1.0, 0.0)), f.x), mix(h2(i + vec2(0.0, 1.0)), h2(i + vec2(1.0, 1.0)), f.x), f.y); }
void main() { float r = length(vQ); if (r > 1.0) discard; vec2 o = vec2(vL.z * 7.0, vL.x * 9.0); float body = (1.0 - r * r) * (0.35 + 0.9 * n2(vQ * 1.9 + o) * (0.6 + 0.8 * n2(vQ * 4.7 + o))), al = clamp(body * vL.y, 0.0, 0.92); if (al < 0.004) discard;
  if (uVisor > 0.5) { if (min(al * 2.4, 0.86) < fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))))) discard; gl_FragColor = vec4(1.0, 0.0, 1.0, ${MINE} * (1.0 - vL.w)); return; }
  vec3 a = mix(vec3(0.11, 0.1, 0.095), vec3(0.72, 0.75, 0.78), vL.x), c = a * (uSkyCol * 0.95 + uSunCol * (0.16 + 0.2 * max(0.0, 0.5 + 0.5 * vQ.y)) * smoothstep(-0.02, 0.1, uSunDir.y)); c += vec3(1.0, 0.36, 0.08) * vL.w * a * 1.4 / uExposure; gl_FragColor = vec4(aaOut(aaHaze(c, vWp)).rgb, al); }` });
  const mesh = new THREE.Mesh(g, mat); mesh.frustumCulled = false; mesh.renderOrder = 1500;
  const P = Array.from({ length: PUFFS }, () => ({ on: false })); let next = 0, seq = 0, live = 0;
  // from: { x, y, z, rate (a second), up (m/s), size, white 0..1, thick 0..1, life (s), wide, warm }, in the game's axes
  function puff(o) {
    const p = P[next]; next = (next + 1) % PUFFS; const a = hash(seq, 1, 31) * 6.283, r = Math.sqrt(hash(seq, 2, 31)) * (o.wide ?? 0.1), k = 0.8 + 0.4 * hash(seq, 3, 31); seq = (seq + 1) & 0xffffff;
    p.on = true; p.x = o.x + Math.cos(a) * r; p.y = o.y + Math.sin(a) * r; p.z = o.z; p.vx = (o.vx ?? 0) + 0.15 * Math.cos(a * 3); p.vy = (o.vy ?? 0) + 0.15 * Math.sin(a * 3); p.vz = o.up * k; p.s = o.size * k; p.grow = o.grow ?? 0.55; p.t = 0; p.life = o.life * k; p.white = o.white; p.thick = o.thick; p.turn = a; p.spin = (hash(seq, 4, 31) - 0.5) * 0.7; p.warm = o.warm ?? 0; p.hot = o.hot ?? 0; p.cool = o.cool ?? 2;
  }
  return {
    mesh, get live() { return live; },
    update(dt, sources, wind, outside = 0) {                                       // wind: uWind: x, y where it blows to in three.js's x and z; z: m/s
      const gale = Math.min(3, wind.z / 7), seen = visor.value > 0.5; mat.blending = seen ? THREE.NoBlending : THREE.NormalBlending; if (dt > 0) for (const o of sources) { o.grow = (o.widen ?? 0.6) * (1 + gale); o.left = Math.min(3, (o.left ?? hash(seq, 9, 31)) + dt * o.rate * (1 + 0.6 * gale)); while (o.left >= 1) { o.left -= 1; puff(o); } }
      const wx = wind.x * wind.z, wy = -wind.y * wind.z; let n = 0;
      for (const p of P) {
        if (!p.on) continue; p.t += dt; if (p.t >= p.life) { p.on = false; continue; } const q = p.t / p.life, k = Math.min(1, dt * (0.25 + 0.9 * q)); p.vx += (wx * 0.62 - p.vx) * k; p.vy += (wy * 0.62 - p.vy) * k; p.vz += (0.28 - p.vz) * Math.min(1, dt * 0.5); p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt; p.turn += p.spin * dt;
        const s = p.s * (1 + p.grow * p.t), o = n * 4; at.array[o] = p.x; at.array[o + 1] = p.z; at.array[o + 2] = -p.y; at.array[o + 3] = s; look.array[o] = p.white; look.array[o + 1] = p.thick * Math.min(1, q * 9) * (1 - q) ** 1.35 / (1 + 0.5 * gale); look.array[o + 2] = p.turn; look.array[o + 3] = seen ? rampAt(outside + (p.hot - outside) * Math.exp(-p.t / p.cool)) : p.warm * Math.max(0, 1 - p.t * 1.6); n++;
      }
      live = n; g.instanceCount = n; mesh.visible = n > 0; if (n) { at.clearUpdateRanges(); at.addUpdateRange(0, n * 4); at.needsUpdate = true; look.clearUpdateRanges(); look.addUpdateRange(0, n * 4); look.needsUpdate = true; }
    },
    clear() { for (const p of P) p.on = false; }, dispose() { g.dispose(); mat.dispose(); },
  };
}
