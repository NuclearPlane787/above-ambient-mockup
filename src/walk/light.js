// One light, one haze, one exposure for everything in the walk, so ground, trees, water and blocks always agree.
// Every shader starts with LIGHT_GLSL and hands its colour (linear, not yet exposed) to aaOut(). sky.js sets the uniforms.
// Axes are three.js's: x east, y up, z south.
import * as THREE from '../../vendor/three.module.js';

// The maps of what stands round the walker (shadow.js draws them): texels a side; how far from the eye each fades out, in metres; half their width
export const CAST_N = 2048, CAST_NEAR_M = [44, 55], CAST_FAR_M = [240, 296], CAST_HALF_M = [71, 345];

const texel = (i) => 2 * CAST_HALF_M[i] / CAST_N;

// Is something built where this plant or stone stands? Part of LIGHT_GLSL, and by itself for shaders that need no light
export const BUILT_GLSL = `uniform sampler2D uBuilt; // where something is built nothing grows (src/play/cleared.js): one dot a metre
uniform vec4 uBuiltAt;    // x, y: its corner in three.js's x and z; z: one over its width in metres, 0 when nothing is built
bool aaBuilt(vec3 p) { if (uBuiltAt.z <= 0.0) return false; vec2 q = (p.xz - uBuiltAt.xy) * uBuiltAt.z; return q.x > 0.0 && q.y > 0.0 && q.x < 1.0 && q.y < 1.0 && textureLod(uBuilt, q, 0.0).r > 0.5; }
`;
export const LIGHT_GLSL = `
uniform vec3 uSunDir, uSunCol, uSkyCol, uGndCol, uZenith, uHorizon, uGlow;
uniform float uHazeDen, uHazeTop, uExposure, uTime, uDay, uNight, uShadeOn;
uniform vec4 uWind;       // x, y: where it blows to, in three.js's x and z, length 1; z: m/s; w: how strong a gust is passing, 0..1
uniform sampler2D uShade;
uniform vec3 uSunAt;      // where the sun itself is, also below the horizon (uSunDir is the moon at night)
uniform vec4 uDusk, uBelt; // dawn and dusk: the horizon under the sun, and the rosy band opposite it; w: how much of each
uniform float uClear;     // 1 in clear air, 0 in a blizzard
uniform float uFresh;     // how much new snow a blizzard has laid on what lies open, 0..1 (weather.js)
// the soft light has a brighter side (eye.js works all three out)
uniform vec4 uSide;       // x, z: the way to it, length 1; z: one over how deep in a hill's shade (m) the glow behind its edge ends; w: how strong that is
uniform vec3 uSideSun, uSideAway; // what a wall that looks that way gets on top, and one that looks the other way (less sky, more of what sunlit country throws back)
// what stands in the sun's way round the walker (shadow.js): trees, stones, waymarks, buildings
uniform float uCastOn;    // 1 when it's there (see aaCastHere)
uniform vec4 uCastK;      // x: how dark, 0..1; y: metres along the light for each metre up; z, w: how much the near and the far map hold
uniform vec2 uCastReach;  // from where to where the far map fades out (m); it reaches further when the eye is high up
uniform mat4 uCastNear, uCastFar; // from a place to each map: x, y 0..1, z the height above its middle
uniform vec4 uCastTurn;   // how far to shift a read for each metre along the light, as the sun has turned since the map was drawn: near, far
uniform sampler2DArray uCast; // the two maps. r: how much of the light is taken, g: r times the height where it leaves the thing
uniform sampler2D uCastWoods; // the whole land in 8 m squares: r how thick the trees stand, g the height of their tops
${BUILT_GLSL}// the sky's own colour in a direction (no sun disc, no stars)
vec3 aaSky(vec3 d) {
  float e = clamp(d.y, 0.0, 1.0), s = max(dot(d, uSunDir), 0.0), t = clamp(0.5 + 0.5 * dot(d.xz, uSunAt.xz), 0.0, 1.0), b = 19.0 * e * exp(-7.0 * e);
  vec3 c = mix(uHorizon, uZenith, 1.05 * (1.0 - exp(-3.0 * e)));
  c = mix(c, uBelt.rgb, uBelt.a * (1.0 - t) * (1.0 - t) * b * b);
  c = mix(c, uDusk.rgb, uDusk.a * t * t * t * exp(-5.5 * e));
  return c + uGlow * (0.35 * pow(s, 6.0) + 0.65 * pow(s, 60.0)) * exp(-e * 2.5);
}
// how much of the view is haze at a world position: thicker low down, thinner high up
float aaHazeAmount(vec3 wp) { float d = distance(wp, cameraPosition), a = max(cameraPosition.y, 0.0), b = max(wp.y, 0.0), k = (b - a) / uHazeTop, m = exp(-a / uHazeTop) * (abs(k) < 0.001 ? 1.0 : (1.0 - exp(-k)) / k); return 1.0 - exp(-d * uHazeDen * m); }
// Thin haze is bluer than the sky behind it (blue light scatters first), thick haze is the sky's own colour; in fog, the sky's right behind it
vec3 aaHaze(vec3 c, vec3 wp) {
  vec3 v = normalize(wp - cameraPosition); float a = aaHazeAmount(wp);
  return mix(c, aaSky(vec3(v.x, mix(max(v.y, 0.03), 0.03, uClear), v.z)), a * (1.0 + vec3(-0.18, 0.0, 0.3) * uClear * (1.0 - a)));
}
// 1 in the sun, 0 where a hill stands in its way. uShade holds the height of the hills' shadow in metres, over the map.
// aaRim: how much more soft light a place in that shade gets: 1 right behind its edge, where the sky beside the sun and sunlit country are in sight, 0.8 deep
// inside, for an eye that stands in broad shade is used to it. A tree's own narrow shadow gets none of it and stays dark
float aaRim = 0.0;
float aaHills(vec3 wp) {
  if (uShadeOn < 0.5) return 1.0; vec2 uv = (wp.xz + 4032.0) / 8064.0; if (uv.x < 0.0 || uv.y < 0.0 || uv.x > 1.0 || uv.y > 1.0) return 1.0;
  float up = wp.y - texture2D(uShade, uv).r, s = smoothstep(-4.0, 5.0, up); float q = max(0.0, 1.0 + min(up, 0.0) * uSide.z); aaRim = (1.0 - s) * (0.8 + 0.2 * q * q); return s;
}
// What a read of a map (g) says about a place at height y: the light goes from full to none within the first hand's breadth behind a thing, so nothing shades itself
float aaBehind(vec2 g, float y) { return g.r < 0.004 ? 1.0 : 1.0 - g.r * smoothstep(0.03, 0.24, (g.g / g.r - y) * uCastK.y); }
#ifdef gl_FragColor
// by: the way to the next pixel down the screen, which on the ground is the long side of a pixel's own print. Reads are drawn out along
// it, so nothing flickers far off. (The sums are kept few: they are done for every pixel, and cost more than the reads.)
#define aaNext(p) dFdy(p)
#define aaKept 0.1                                                      // some light always finds a way through a crown
// Near: a first, coarse look says how far up the light (t) the thing in its way is. From that follow how soft its edge is (the sun
// is a disc, not a point) and where to read: the map was drawn for a sun a little further back, and so a shadow creeps on
// between two maps. Then three reads in a small triangle.
float aaCastNear(vec3 wp, vec3 by) {
  vec3 q = (uCastNear * vec4(wp, 1.0)).xyz; vec2 g = textureLod(uCast, vec3(q.xy, 0.0), 4.0).rg; if (g.r < 0.004) return 1.0;
  float t = max(0.0, (g.g / g.r - q.z) * uCastK.y), soft = max(2.0, t * ${(0.0115 / texel(0)).toFixed(4)}), r = soft * ${(1 / CAST_N).toFixed(9)}; vec2 far = (mat3(uCastNear) * by).xy; float most = length(far) * ${CAST_N}.0, lod = log2(max(soft * 0.62, most * 0.36));
  far *= 0.34 * min(1.0, 24.0 / (most + 0.01)); q.xy += uCastTurn.xy * t;
  return aaBehind((textureLod(uCast, vec3(q.xy + vec2(0.0, 0.36) * r, 0.0), lod).rg + textureLod(uCast, vec3(q.xy + vec2(0.31, -0.18) * r - far, 0.0), lod).rg + textureLod(uCast, vec3(q.xy + vec2(-0.31, -0.18) * r + far, 0.0), lod).rg) * 0.33333, q.z);
}
// Far: its texels are wider than nearly every soft edge, so two reads will do
float aaCastFar(vec3 wp, vec3 by) {
  vec3 q = (uCastFar * vec4(wp, 1.0)).xyz; vec2 g = textureLod(uCast, vec3(q.xy, 1.0), 3.0).rg; if (g.r < 0.004) return 1.0;
  vec2 far = (mat3(uCastFar) * by).xy; float most = length(far) * ${CAST_N}.0, lod = log2(max(1.4, most * 0.5)); far = far * 0.26 * min(1.0, 24.0 / (most + 0.01)) + vec2(${(0.34 / CAST_N).toFixed(9)}, ${(0.6 / CAST_N).toFixed(9)}); q.xy += uCastTurn.zw * max(0.0, (g.g / g.r - q.z) * uCastK.y);
  return aaBehind(0.5 * (textureLod(uCast, vec3(q.xy + far, 1.0), lod).rg + textureLod(uCast, vec3(q.xy - far, 1.0), lod).rg), q.z);
}
#else
// a corner of a leaf or a blade of grass: there are a great many of them and no pixels to be smooth over, so one read each
#define aaNext(p) vec3(0.0)
#define aaKept 0.24                                                     // leaves hand light on to one another: a crown in another's shade is dark green, not black
float aaCastNear(vec3 wp, vec3 by) { vec3 q = (uCastNear * vec4(wp, 1.0)).xyz; return aaBehind(textureLod(uCast, vec3(q.xy, 0.0), 2.0).rg, q.z); }
float aaCastFar(vec3 wp, vec3 by) { vec3 q = (uCastFar * vec4(wp, 1.0)).xyz; return aaBehind(textureLod(uCast, vec3(q.xy, 1.0), 1.0).rg, q.z); }
#endif
// Further off than the maps reach: does the light come through the tops of a wood on its way down?
float aaCastWoods(vec3 wp, float d) { vec3 p = wp + uSunDir * (5.5 * uCastK.y); vec2 w = textureLod(uCastWoods, p.xz * ${(1 / 8064).toFixed(9)} + 0.5, clamp(log2(d * 0.002), 0.0, 5.0)).rg; return 1.0 - w.r * smoothstep(0.0, 5.0, w.g - p.y); }
float aaCast(vec3 wp, vec3 by) {
  float d = distance(wp, cameraPosition), s;
  if (d < ${CAST_NEAR_M[0]}.0 && uCastK.z > 0.999) s = aaCastNear(wp, by); else if (d > uCastReach.y) s = aaCastWoods(wp, d);
  else {
    float near = uCastK.z * (1.0 - smoothstep(${CAST_NEAR_M[0]}.0, ${CAST_NEAR_M[1]}.0, d)), far = uCastK.w * (1.0 - smoothstep(uCastReach.x, uCastReach.y, d));
    s = far > 0.0 ? aaCastFar(wp, by) : 1.0; if (far < 1.0) s = mix(aaCastWoods(wp, d), s, far); if (near > 0.0) s = mix(s, aaCastNear(wp, by), near);
  }
  return 1.0 - uCastK.x * (1.0 - aaKept) * (1.0 - s);
}
vec3 aaSunAt = vec3(1e9); float aaSunWas = 1.0, aaRimWas = 0.0;                       // many shaders ask twice for the same place
float aaSunFor(vec3 wp, bool lit) {                                   // lit: whether anybody wants to know: on a side turned away from the sun nobody does. The way to the next pixel is asked for before any branch, where alone it is sure
  if (uCastOn < 0.5) return aaHills(wp); vec3 by = aaNext(wp); if (!lit) { aaRim = 0.0; return 1.0; } if (wp == aaSunAt) { aaRim = aaRimWas; return aaSunWas; }
  float s = aaHills(wp); if (uCastK.x > 0.0 && s > 0.0) s *= aaCast(wp, by); aaSunAt = wp; aaSunWas = s; aaRimWas = aaRim; return s;
}
float aaSun(vec3 wp) { return aaSunFor(wp, true); }
// How well the maps know a place, 0..1. A part that paints soft shadows of its own leaves them out by as much, or they'd count twice
float aaCastHere(vec3 wp) { return uCastOn * uCastK.x * uCastK.w * (1.0 - smoothstep(uCastReach.x, uCastReach.y, distance(wp, cameraPosition))); }
// the soft light of sky and ground on a side that looks along n; every shader takes it from here, after it has asked for the sun (aaRim). A side turned away from the sun gets a part of what broad shade gets, or a north slope would be a black smear beside it
vec3 aaSoft(vec3 n) { float t = dot(n.xz, uSide.xy), k = clamp(4.0 * dot(n, uSunDir), 0.0, 1.0); return (mix(uGndCol, uSkyCol, 0.5 + 0.5 * n.y) + abs(t) * (t > 0.0 ? uSideSun : uSideAway)) * (1.0 + uSide.w * max(aaRim * k, 0.3 - 0.3 * k)); }
// diffuse light on a surface; open = how much of the sky it sees, 0..1
vec3 aaLit(vec3 albedo, vec3 n, vec3 wp, float open) { float l = max(dot(n, uSunDir), 0.0); l *= aaSunFor(wp, l > 0.0); return albedo * (uSunCol * l + aaSoft(n) * open); }
// from light to screen: true to the colour up to the middle, then a soft shoulder, so sunlit snow keeps its shape
vec4 aaOut(vec3 c) {
  c = max(c, 0.0) * uExposure; c = min(c, 0.45) + 0.55 * (1.0 - exp(-max(c - 0.45, 0.0) / 0.55)); c = pow(c, vec3(1.0 / 2.2));
#ifdef gl_FragColor
  c += (fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))) - 0.5) / 255.0;   // half a step of grain: no rings in a dark sky
#endif
  return vec4(c, 1.0);
}
vec3 aaLinear(vec3 srgb) { return pow(srgb, vec3(2.2)); }
`;

export function createLight() {
  const v3 = (x, y, z) => ({ value: new THREE.Vector3(x, y, z) }), v = (x) => ({ value: x });
  const none = new THREE.DataTexture(new Float32Array([-1e4]), 1, 1, THREE.RedFormat, THREE.FloatType); none.needsUpdate = true;
  const U = { uSunDir: v3(-0.62, 0.5, 0.5), uSunCol: v3(2.3, 2.1, 1.8), uSkyCol: v3(0.42, 0.52, 0.72), uGndCol: v3(0.2, 0.19, 0.18), uZenith: v3(0.09, 0.2, 0.46), uHorizon: v3(0.5, 0.62, 0.76), uGlow: v3(0.5, 0.42, 0.3),
    uHazeDen: v(0.00006), uHazeTop: v(900), uExposure: v(1.05), uTime: v(0), uDay: v(1), uNight: v(0), uWind: { value: new THREE.Vector4(1, 0, 4, 0) }, uShade: v(none), uShadeOn: v(0),
    uFresh: { value: 0 }, uSide: { value: new THREE.Vector4(0, 1, 0, 0) }, uSideSun: v3(0, 0, 0), uSideAway: v3(0, 0, 0), uSunAt: v3(-0.62, 0.5, 0.5), uDusk: { value: new THREE.Vector4(0.6, 0.6, 0.6, 0) }, uBelt: { value: new THREE.Vector4(0.4, 0.4, 0.5, 0) }, uClear: v(1) };
  // no shadows but the hills' until shadow.js draws some; until then one empty dot stands for the maps
  const blank = new THREE.DataArrayTexture(new Uint8Array(4), 1, 1, 1), bare = new THREE.DataTexture(new Uint8Array(4), 1, 1); blank.needsUpdate = bare.needsUpdate = true;
  Object.assign(U, { uCastOn: v(0), uCastReach: { value: new THREE.Vector2(...CAST_FAR_M) }, uCastK: { value: new THREE.Vector4(0, 1, 0, 0) }, uCastTurn: { value: new THREE.Vector4(0, 0, 0, 0) }, uCastNear: { value: new THREE.Matrix4() }, uCastFar: { value: new THREE.Matrix4() }, uCast: v(blank), uCastWoods: v(bare), uBuilt: v(bare), uBuiltAt: { value: new THREE.Vector4(0, 0, 0, 0) } });
  U.uSunDir.value.normalize(); U.uSunAt.value.normalize();
  return { U, glsl: LIGHT_GLSL };
}

// A plain lit material for blocks, trunks, stones. Colour comes from the material, times the geometry's "color" attribute
// (colours: true), times each instance's "tint" attribute (tint: true). Works for Mesh and InstancedMesh. glow = its own light.
export function litMaterial(light, { colour = '#ffffff', colours = false, tint = false, glow = 0, side = THREE.FrontSide, transparent = false } = {}) {
  const c = new THREE.Color(colour);                                 // three gives it in linear light already
  return new THREE.ShaderMaterial({
    side, transparent, uniforms: { ...light.U, uColour: { value: c }, uGlowing: { value: glow } }, defines: { ...(colours && { COLOURS: 1 }), ...(tint && { TINT: 1 }) },
    vertexShader: `varying vec3 vWp, vN, vC;
#ifdef COLOURS
attribute vec3 color;
#endif
#ifdef TINT
attribute vec3 tint;
#endif
void main() { vec4 p = vec4(position, 1.0); vec3 n = normal; vC = vec3(1.0);
#ifdef COLOURS
vC *= color;
#endif
#ifdef TINT
vC *= tint;
#endif
#ifdef USE_INSTANCING
p = instanceMatrix * p; n = mat3(instanceMatrix) * n;
#endif
p = modelMatrix * p; vWp = p.xyz; vN = mat3(modelMatrix) * n; gl_Position = projectionMatrix * viewMatrix * p; }`,
    fragmentShader: `varying vec3 vWp, vN, vC; uniform vec3 uColour; uniform float uGlowing; ${LIGHT_GLSL}
void main() { vec3 n = normalize(vN); if (!gl_FrontFacing) n = -n; vec3 a = vC * uColour; gl_FragColor = aaOut(aaHaze(aaLit(a, n, vWp, 1.0) + a * uGlowing, vWp)); }`,
  });
}
