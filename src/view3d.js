// The same heights in 3D, to judge the look: sun and shadows are baked into the ground texture once per map; the hour
// only changes the light's colour. Drag orbits, wheel or pinch zooms, shift-drag or two fingers pan, WASD/arrows fly.
import * as THREE from '../vendor/three.module.js';
import { HALF_M, REGION_MAIN_SITE } from './constants.js';
import { build3D, SUN } from './build3d.js';

const V = `varying vec2 vUv; varying vec3 vP; void main(){ vUv = uv; vP = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`;
// the ground's place in its picture follows from where it is
const VG = `varying vec2 vUv; varying vec3 vP; uniform float side; void main(){ vUv = (position.xz + 4032.0) / side + 0.5 * (1.0 - 8064.0 / side); vP = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`;
const SKY = `uniform vec3 top; uniform vec3 low; uniform vec3 sunD; uniform float day;
 vec3 sky(vec3 d){ float e = clamp(d.y, 0.0, 1.0); vec3 c = mix(low, top, pow(e, 0.45)); float s = max(dot(d, sunD), 0.0); return c + vec3(1.0, 0.78, 0.5) * (0.22 * pow(s, 8.0) + 1.4 * smoothstep(0.99985, 0.99995, s)) * day; }`;
const NOISE = `float hh(vec2 p){ return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); } float vn(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.0-2.0*f); return mix(mix(hh(i), hh(i+vec2(1,0)), f.x), mix(hh(i+vec2(0,1)), hh(i+vec2(1,1)), f.x), f.y); }`;
const F = `varying vec2 vUv; varying vec3 vP; uniform sampler2D map; uniform vec3 light; uniform float haze; ${SKY} ${NOISE}
 void main(){ vec4 t = texture2D(map, vUv); vec3 v = vP - cameraPosition; float d = length(v); v /= d; vec3 c = pow(t.rgb, vec3(2.2)) * light;
  vec3 fn = normalize(cross(dFdx(vP), dFdy(vP))); float st = smoothstep(0.82, 0.55, abs(fn.y)) * exp(-d / 3500.0); if (t.a > 0.995) c *= 1.0 + st * 0.5 * (vn(vec2(vP.y * 0.16, (vP.x + vP.z) * 0.006)) - 0.5);
  float near = exp(-d / 900.0); if (t.a > 0.995) c *= 1.0 + near * (0.34 * (vn(vP.xz * 0.45 + vP.y * 0.3) - 0.5) + 0.3 * (vn(vP.xz * 0.12 + vP.y * 0.1) - 0.5));
  if (t.a < 0.995) { float rp = exp(-d / 500.0); vec2 w = vP.xz * 0.16; vec3 n = normalize(vec3((vn(w) - 0.5) * rp + (vn(vP.xz * 0.012) - 0.5) * 0.12, 9.0, (vn(w + 31.7) - 0.5) * rp + (vn(vP.xz * 0.012 + 9.1) - 0.5) * 0.12)); float f = 0.03 + 0.97 * pow(1.0 - max(dot(-v, n), 0.0), 5.0); vec3 r = reflect(v, n); r.y = abs(r.y); c = mix(c, sky(r), f * 0.85); }
  float h = 1.0 - exp(-d * haze * (0.12 + 0.88 * exp(-max(cameraPosition.y, 0.0) / 1100.0))); c = mix(c, sky(vec3(v.x, 0.02, v.z)), h); gl_FragColor = vec4(pow(c, vec3(1.0 / 2.2)), 1.0); }`;

export function create3D(canvas) {
  const gl = new THREE.WebGLRenderer({ canvas, antialias: true, preserveDrawingBuffer: true });
  const scene = new THREE.Scene(), cam = new THREE.PerspectiveCamera(50, 1, 2, 40000), sun = SUN;
  const U = { map: { value: null }, side: { value: 1 }, light: { value: new THREE.Color(1, 1, 1) }, haze: { value: 0.00004 }, top: { value: new THREE.Color() }, low: { value: new THREE.Color() }, sunD: { value: new THREE.Vector3(sun[0], sun[2], -sun[1]) }, day: { value: 1 } };
  const sky = new THREE.Mesh(new THREE.SphereGeometry(20000, 32, 16), new THREE.ShaderMaterial({ side: THREE.BackSide, depthWrite: false, uniforms: U, vertexShader: V.replace('vP = position;', 'vP = position;'), fragmentShader: `varying vec3 vP; ${SKY} void main(){ gl_FragColor = vec4(pow(sky(normalize(vP)), vec3(1.0/2.2)), 1.0); }` }));
  scene.add(sky);
  let ground = null, trees = null, ocean = null, L = null, W = null, shown = true, raf = 0, dirty = true;
  const groundMat = new THREE.ShaderMaterial({ uniforms: U, vertexShader: VG, fragmentShader: F, side: THREE.DoubleSide }), seaMat = new THREE.ShaderMaterial({ uniforms: U, vertexShader: V, fragmentShader: F, side: THREE.DoubleSide });
  const treeMat = new THREE.ShaderMaterial({ uniforms: U, vertexShader: `varying vec3 vP; varying vec3 vC; attribute vec3 tint; void main(){ vec4 p = instanceMatrix * vec4(position,1.0); vP = p.xyz; vC = tint * (0.55 + 0.7 * position.y) * (0.75 + 0.5 * dot(normalize(normal), normalize(vec3(-0.6, 0.5, 0.5)))); gl_Position = projectionMatrix * modelViewMatrix * p; }`, fragmentShader: `varying vec3 vP; varying vec3 vC; uniform vec3 light; uniform float haze; ${SKY} void main(){ vec3 v = vP - cameraPosition; float d = length(v); v /= d; float h = 1.0 - exp(-d * haze * (0.12 + 0.88 * exp(-max(cameraPosition.y, 0.0) / 1100.0))); gl_FragColor = vec4(pow(mix(vC * light, sky(vec3(v.x, 0.02, v.z)), h), vec3(1.0/2.2)), 1.0); }` });
  let shownAll = null;
  const view = { x: 0, y: 0, z: 150, az: 200, el: 30, d: 9000 };          // target, and where the camera stands from it
  const heightAt = (x, y) => { const c = Math.round((x + HALF_M) / W.step), r = Math.round((HALF_M - y) / W.step); if (c < 0 || r < 0 || c >= W.n || r >= W.n) return 0; const i = r * W.n + c; return W.waterKind[i] ? W.waterLevel[i] : W.h[i]; };

  // built: build3D()'s arrays when a worker made them; the tiles then go to the GPU a few a frame. -> Promise, all shown
  function setWorld(layout, world, built = null) {
    const b = built ?? build3D(layout, world), old = [ground, trees, ocean]; L = layout; W = world;
    const tex = new THREE.DataTexture(b.rgba, b.n, b.n); tex.generateMipmaps = true; tex.minFilter = THREE.LinearMipmapLinearFilter; tex.magFilter = THREE.LinearFilter; tex.anisotropy = 8; tex.needsUpdate = true;
    U.map.value?.dispose(); U.map.value = tex; U.side.value = b.n * b.step;
    for (const o of old) if (o) { scene.remove(o); o.traverse((q) => q.geometry?.dispose()); o.dispose?.(); }
    ground = new THREE.Group(); scene.add(ground);
    for (const t of b.tiles) {
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(t.pos, 3)); g.setIndex(new THREE.BufferAttribute(t.idx, 1)); g.boundingSphere = new THREE.Sphere(new THREE.Vector3(...t.centre), t.radius);
      const m = new THREE.Mesh(g, groundMat); m.visible = !built; ground.add(m);
    }
    ocean = null;                                                          // sea to the horizon all round, when the south edge is sea
    if (b.openSea) {
      const e = 30000, q = HALF_M - 8, sq = (d) => [[-d, -d], [d, -d], [d, d], [-d, d]].map((p) => new THREE.Vector2(...p)), shape = new THREE.Shape(sq(e)); shape.holes.push(new THREE.Path(sq(q)));   // open under the map, so the two never flicker
      const o = new THREE.ShapeGeometry(shape); o.rotateX(-Math.PI / 2); o.translate(0, -2.5, 0); for (let i = 0; i < o.attributes.uv.count; i++) o.attributes.uv.setXY(i, 0.5, (b.n - 0.5) / b.n);
      ocean = new THREE.Mesh(o, seaMat); ocean.frustumCulled = false; scene.add(ocean);
    }
    trees = new THREE.Group(); scene.add(trees);
    b.trees.forEach((set, round) => {
      const count = set.matrix.length / 16; if (!count) return; let geo;
      if (round) {                                                            // a crown on a trunk
        const crown = new THREE.IcosahedronGeometry(0.5, 1), trunk = new THREE.CylinderGeometry(0.018, 0.03, 0.42, 5, 1, true).toNonIndexed(), join = (k) => new THREE.BufferAttribute(new Float32Array([...crown.attributes[k].array, ...trunk.attributes[k].array]), 3);
        crown.scale(0.58, 0.68, 0.58); crown.translate(0, 0.66, 0); crown.computeVertexNormals(); trunk.translate(0, 0.21, 0); geo = new THREE.BufferGeometry(); geo.setAttribute('position', join('position')); geo.setAttribute('normal', join('normal')); crown.dispose(); trunk.dispose();
      } else { geo = new THREE.ConeGeometry(0.24, 1, 5, 1); geo.translate(0, 0.5, 0); }
      geo.setAttribute('tint', new THREE.InstancedBufferAttribute(set.tint, 3)); const m = new THREE.InstancedMesh(geo, treeMat, 0); m.instanceMatrix = new THREE.InstancedBufferAttribute(set.matrix, 16); m.count = count; m.frustumCulled = false; trees.add(m);
    });
    dirty = true; shownAll?.(); shownAll = null;
    return built ? new Promise((yes) => { shownAll = yes; }) : Promise.resolve();
  }
  function setHour(h) {
    const e = Math.sin((h - 7.5) / 10 * Math.PI), day = h < 7.5 || h > 17.5 ? 0 : Math.min(1, e * 2.2), dusk = Math.max(0, 1 - Math.abs(h - 17.5) / 1.6, 1 - Math.abs(h - 7.5) / 1.6);
    const mix = (a, b, t) => a + (b - a) * t, c = (o, n, d, k) => o.setRGB(mix(mix(n[0], d[0], day), k[0], dusk * 0.7), mix(mix(n[1], d[1], day), k[1], dusk * 0.7), mix(mix(n[2], d[2], day), k[2], dusk * 0.7));
    c(U.light.value, [0.05, 0.07, 0.13], [1, 1, 1], [0.62, 0.42, 0.38]); c(U.top.value, [0.004, 0.008, 0.022], [0.075, 0.2, 0.46], [0.05, 0.09, 0.24]); c(U.low.value, [0.016, 0.026, 0.052], [0.56, 0.69, 0.82], [0.72, 0.4, 0.26]); U.day.value = day; dirty = true;
  }
  function place() {
    const a = view.az * Math.PI / 180, e = view.el * Math.PI / 180; let y = view.z + view.d * Math.sin(e);
    const x = view.x + view.d * Math.cos(e) * Math.sin(a), n = view.y + view.d * Math.cos(e) * Math.cos(a); if (W) y = Math.max(y, heightAt(x, n) + 3);
    cam.position.set(x, y, -n); cam.lookAt(view.x, view.z, -view.y); sky.position.copy(cam.position);
  }
  // Stand at `from`, look at `to` ([x, y, metres above the ground])
  function stand(from, to) {
    const fz = heightAt(from[0], from[1]) + (from[2] ?? 30), tz = heightAt(to[0], to[1]) + (to[2] ?? 0), dx = from[0] - to[0], dy = from[1] - to[1], f = Math.hypot(dx, dy) || 1;
    Object.assign(view, { x: to[0], y: to[1], z: tz, d: Math.hypot(f, fz - tz), az: Math.atan2(dx, dy) * 180 / Math.PI, el: Math.atan2(fz - tz, f) * 180 / Math.PI }); dirty = true;
  }
  function lookAt(id = 'overview') {
    if (Array.isArray(id)) return stand(...id);
    if (id === 'overview') { Object.assign(view, { x: 0, y: -100, z: 100, az: 205, el: 38, d: 9000 }); dirty = true; return; }
    const r = L?.regions?.find((q) => q.id === id); if (!r) return;
    if (r.view) return stand(r.view.from, r.view.to);
    const mid = (k) => r.polygon.reduce((t, p) => t + p[k], 0) / r.polygon.length, m = r.landmark ?? { x: mid(0), y: mid(1) }, s = L.sites?.find((q) => q.id === REGION_MAIN_SITE[id]) ?? L.sites?.find((q) => q.region === id) ?? { x: m.x, y: m.y - 1 }, dx = s.x - m.x, dy = s.y - m.y, d = Math.hypot(dx, dy) || 1, k = Math.max(1, 1100 / d);
    stand([m.x + dx * k, m.y + dy * k, 90], [m.x, m.y, 40]);
  }
  const keys = new Set(); let last = 0;
  const pan = (dx, dy) => { const a = view.az * Math.PI / 180, s = view.d * 0.0011; view.x += (-dx * -Math.cos(a) - dy * Math.sin(a)) * s; view.y += (-dx * Math.sin(a) - dy * Math.cos(a)) * s; view.x = Math.max(-HALF_M, Math.min(HALF_M, view.x)); view.y = Math.max(-HALF_M, Math.min(HALF_M, view.y)); if (W) view.z += (heightAt(view.x, view.y) + 20 - view.z) * 0.15; dirty = true; };
  const on = (t, e, f, o) => { t.addEventListener(e, f, o); off.push(() => t.removeEventListener(e, f, o)); }, off = [];
  on(canvas, 'pointerdown', (e) => canvas.setPointerCapture(e.pointerId));
  on(canvas, 'pointermove', (e) => { if (!e.buttons) return; if (e.shiftKey || e.buttons === 2) return pan(e.movementX, e.movementY); view.az += e.movementX * 0.25; view.el = Math.max(-8, Math.min(89, view.el + e.movementY * 0.2)); dirty = true; });
  on(canvas, 'contextmenu', (e) => e.preventDefault());
  on(canvas, 'wheel', (e) => { e.preventDefault(); if (e.ctrlKey || Math.abs(e.deltaY) > 60) view.d = Math.max(60, Math.min(16000, view.d * Math.exp(e.deltaY * (e.ctrlKey ? 0.012 : 0.0015)))); else pan(-e.deltaX, -e.deltaY); dirty = true; }, { passive: false });
  on(window, 'keydown', (e) => { if (shown && !e.metaKey && !e.ctrlKey && !/INPUT|SELECT|TEXTAREA/.test(document.activeElement?.tagName)) keys.add(e.key.toLowerCase()); });
  on(window, 'keyup', (e) => keys.delete(e.key.toLowerCase())); on(window, 'blur', () => keys.clear());
  function frame(t) {
    raf = requestAnimationFrame(frame); if (!shown) return; const dt = Math.min(0.05, (t - last) / 1000); last = t;
    const mv = (a, b) => keys.has(a) || keys.has(b), v = dt * 700;
    if (mv('w', 'arrowup')) pan(0, v); if (mv('s', 'arrowdown')) pan(0, -v); if (mv('a', 'arrowleft')) pan(v, 0); if (mv('d', 'arrowright')) pan(-v, 0);
    if (mv('q', 'q')) { view.az += dt * 45; dirty = true; } if (mv('e', 'e')) { view.az -= dt * 45; dirty = true; }
    if (mv('+', '=')) { view.d = Math.max(60, view.d * (1 - dt)); dirty = true; } if (mv('-', '_')) { view.d = Math.min(16000, view.d * (1 + dt)); dirty = true; }
    const w = canvas.clientWidth, h = canvas.clientHeight; if (!w || !h) return;
    const pr = Math.min(2, window.devicePixelRatio || 1); if (canvas.width !== Math.round(w * pr) || canvas.height !== Math.round(h * pr)) { gl.setPixelRatio(pr); gl.setSize(w, h, false); cam.aspect = w / h; cam.updateProjectionMatrix(); dirty = true; }
    if (shownAll) { let k = 6; for (const m of ground.children) if (!m.visible && k-- > 0) m.visible = true; dirty = true; }
    if (dirty) { place(); gl.render(scene, cam); dirty = false; }
    if (shownAll && ground.children.every((m) => m.visible)) { shownAll(); shownAll = null; }
  }
  setHour(13); raf = requestAnimationFrame(frame);
  return { setWorld, setHour, lookAt, stand, view, show(b) { shown = b; if (!b) keys.clear(); dirty = true; }, redraw() { dirty = true; }, dispose() { cancelAnimationFrame(raf); off.forEach((f) => f()); ground?.children.forEach((m) => m.geometry.dispose()); trees?.children.forEach((m) => { m.geometry.dispose(); m.dispose(); }); U.map.value?.dispose(); gl.dispose(); } };
}
