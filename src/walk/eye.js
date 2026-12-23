// The eye gets used to shade. A camera that shows the sky as it is shows what lies in the shade under it far too dark; an eye looks from
// one to the other and sees both. Three things, every frame, after sky and weather have set the light:
// 1. the soft light of the sky counts for more on the land than in the sky itself, most when the sun is low and there is little else, and it is less blue
// 2. it has a brighter side: the half of the sky where the sun stands, or has set; the other side gets a little back from sunlit country
// 3. where most of the ground in front of you lies in the shade the whole picture opens up, within a second or so, and closes again
//    in the sun: under a low sun a little everywhere, on black rock the most. Snow is bright enough as it is, and night stays night.
import { HALF_M } from '../constants.js';

const TURNS = [-26, 0, 26], FAR = [7, 22, 60, 140], MOST = 0.6, BLACK = 0.15, LOW = 0.42, JUMP_H = 0.1;
const ease = (a, b, v) => { const t = Math.min(1, Math.max(0, (v - a) / (b - a))); return t * t * (3 - 2 * t); };

// How much the sky's light counts on the land, by how high the sun stands (the sine of it)
const LIFT = [[-0.19, 1], [-0.09, 1.9], [-0.02, 2.2], [0.07, 1.75], [0.25, 1.35], [0.5, 1.25]];
export function lift(y) { let i = 0; while (i < LIFT.length - 2 && y > LIFT[i + 1][0]) i++; const a = LIFT[i], b = LIFT[i + 1]; return a[1] + (b[1] - a[1]) * Math.min(1, Math.max(0, (y - a[0]) / (b[0] - a[0]))); }
export function soften(U) {                                            // changes uSkyCol and uGndCol, and sets the brighter side
  const sky = U.uSkyCol.value, gnd = U.uGndCol.value, sun = U.uSunCol.value, at = U.uSunAt.value, to = U.uSunDir.value, clear = U.uClear.value, night = U.uNight.value, y = at.y;
  const k = 1 + (lift(y) - 1) * clear, warm = Math.min(1, 2 * (k - 1)); sky.x *= k * (1 + 0.12 * warm); sky.y *= k; sky.z *= k * (1 - 0.12 * warm); gnd.multiplyScalar(k);
  const less = 1 - 0.2 * night; sky.z *= less; gnd.z *= less; sun.z *= less;   // by moonlight an eye hardly sees colour: grey stones shall not turn blue
  // the side of the sun, stronger the lower it stands, until its last light has gone; then, faintly, the moon's
  const a = Math.hypot(at.x, at.z) || 1, b = Math.hypot(to.x, to.z) || 1, A = (0.3 + 0.2 * (1 - ease(0.05, 0.3, y))) * ease(-0.17, -0.08, y) * clear, M = 0.12 * night * clear, x = at.x / a * A + to.x / b * M, z = at.z / a * A + to.z / b * M, l = Math.hypot(x, z);
  const S = U.uSide.value, P = U.uSideSun.value, Q = U.uSideAway.value, D = U.uDusk.value, d = 0.1 * D.w * clear, back = 0.07 * ease(0, 0.08, y) * clear; if (l > 1e-4) { S.x = x / l; S.y = z / l; } S.z = 1 / (16 + 230 * Math.max(0, y)); S.w = (0.4 + 0.28 * ease(0.12, 0.42, y)) * ease(0, 0.06, y) * clear;
  P.copy(sky).add(gnd).multiplyScalar(0.5 * l); Q.copy(P); P.set(P.x * 1.12 + d * D.x, P.y * 1.04 + d * D.y, P.z * 0.88 + d * D.z); Q.set(back * sun.x - 0.8 * Q.x, back * sun.y - 0.95 * Q.y, back * sun.z - 1.1 * Q.z);
}

// What lies in front of somebody at (x, y) looking towards yaw: how much of it is in shade, and how light its ground is (0..1 each).
// sun: three.js's axes; with it a slope that is turned away from the sun counts as shade as well
export function lookAhead(land, cover, shade, x, y, yaw, out = {}, sun = null) {
  let dark = 0, tone = 0, all = 0; const { n, step, top } = land, low = sun ? Math.max(0.05, sun.y) : 1;
  for (const turn of TURNS) for (const d of FAR) {
    const a = (yaw + turn) * Math.PI / 180, px = Math.min(HALF_M, Math.max(-HALF_M, x + Math.sin(a) * d)), py = Math.min(HALF_M, Math.max(-HALF_M, y + Math.cos(a) * d)), w = turn ? 0.7 : 1;
    const c0 = Math.round((px + HALF_M) / step), r0 = Math.round((HALF_M - py) / step), i = r0 * n + c0, trees = cover ? cover.mix[i * 4 + 2] / 255 : 0; let lit = ease(-4, 5, top[i] + 1.5 - shade.at(px, -py) + 4);
    if (sun && lit > 0) { const e = Math.min(n - 1, c0 + 1), v = Math.max(0, c0 - 1), s = Math.min(n - 1, r0 + 1), o = Math.max(0, r0 - 1), gx = (top[r0 * n + e] - top[r0 * n + v]) / ((e - v) * step), gz = (top[s * n + c0] - top[o * n + c0]) / ((s - o) * step); lit *= Math.min(1, Math.max(0, (sun.y - gx * sun.x - gz * sun.z) / Math.sqrt(1 + gx * gx + gz * gz) / low)); }
    const c = cover?.albedo, l = c ? 0.3 * (c[i * 4] / 255) ** 2.2 + 0.55 * (c[i * 4 + 1] / 255) ** 2.2 + 0.15 * (c[i * 4 + 2] / 255) ** 2.2 : 0.2, snow = c ? c[i * 4 + 3] / 255 : 0;
    dark += w * (1 - lit * (1 - 0.55 * trees)); tone += w * (l + (0.8 - l) * snow); all += w;
  }
  out.dark = dark / all; out.tone = tone / all; return out;
}
// How far the picture opens. high: the sine of the sun's height; nothing in the sun, on snow or at night (sun.js has opened it already).
// Below the horizon there is no sun to be in, so everything counts as shade
export const opening = ({ dark, tone }, high, night) => 1 + (MOST + BLACK * (1 - ease(0.04, 0.14, tone))) * ease(0.25, 0.95, dark + (1 - dark) * (1 - ease(-0.02, 0.04, high))) * (1 - ease(0.18, 0.6, tone)) * (LOW + (1 - LOW) * ease(0.05, 0.28, high)) * (1 - night);

export function createEye({ land, light, cover, bus, parts }) {
  let now = 0, at = -1, hour = null, jump = true; const seen = { dark: 0, tone: 0.2 }, U = light.U, off = bus.on('teleport', () => { now = 0; jump = true; });
  // After a jump the hills' shade for the new hour takes some frames: until it is there the eye goes along at once, instead of getting used to the old one
  const caught = (shade) => { const d = shade.dir, S = U.uSunDir.value; return !d || !shade.busy && d.x * S.x + d.y * S.y + d.z * S.z > 0.999 * Math.hypot(d.x, d.y, d.z); };
  return {
    get value() { return now || 1; },
    update(s) {                                                       // after the sky and the weather have set the light
      if (parts.sky && U.uSide) soften(U);                             // only where somebody sets the light afresh each frame
      const shade = parts.ground?.shade; if (!shade?.rounds) return; if (hour !== null && Math.abs(s.hour - hour) > JUMP_H && Math.abs(s.hour - hour) < 24 - JUMP_H) jump = true; hour = s.hour ?? null;
      if (jump || s.t - at > 0.2 || !now || s.t < at) { at = s.t; lookAhead(land, land.cover ?? cover, shade, s.x, s.y, s.yaw, seen, shade.dir ? U.uSunDir.value : null); }
      const aim = opening(seen, U.uSunAt?.value.y ?? U.uSunDir.value.y, U.uNight.value); now = now && !jump ? now + (aim - now) * Math.min(1, s.dt * (aim > now ? 0.9 : 1.8)) : aim; if (jump && caught(shade)) jump = false; U.uExposure.value *= now;
    },
    dispose: off,
  };
}
