// The night in the field: Luke 2:8-14.
import * as THREE from 'three';
import type { Game } from './game.ts';
import { VERSES } from './text.ts';
import { CAMP, STAR, ground, rng } from '../world/layout.ts';
import { U } from '../core/env.ts';
import type { Actor } from '../actors/actor.ts';
import { BOTH_KNEES, BRACE, LOW_KNEEL, TALL_KNEEL } from '../actors/pose.ts';
import { BOW, COVER, CRADLE_L, CRADLE_R, DEEP_BOW, FOLDED, HAIL, HANG, HEART, ON_KNEE, RECEIVE, SHIELD, SPREAD, UPRIGHT, WARD, pointing } from '../actors/acts.ts';

const HOST = 26;

export async function intro(g: Game) {
  const { cast, sound, world, gfx, director: d } = g,
    [cx, cz] = CAMP,
    y = ground(cx, cz),
    f = gfx.final.uniforms,
    A = cast.angel,
    P = cast.player,
    ax = cx + 1.6,
    az = cz - 8.5,
    ay = ground(ax, az) + 2.5,
    head = new THREE.Vector3();
  const R = rng(21);
  const places = Array.from({ length: HOST }, (_, i) => {
    const k = i / (HOST - 1),
      a = (k - 0.5) * 2.3,
      r = 15 + R() * 17;
    return {
      x: ax + Math.sin(a) * r,
      y: ay + 1.5 + R() * 9 + Math.cos(a) * 3,
      z: az + 4 - Math.cos(a) * r,
      ry: -a * 0.8,
      s: 1.15,
      late: R(),
    };
  });
  cast.host.items = places.map((p) => ({ ...p }));
  const glory = (k: number) => {
    U.uGlory.value = k * 0.9;
    world.key.color.setRGB(1, 0.84, 0.58);
    world.key.distance = 60;
    world.key.decay = 0.85;
    world.key.intensity = 15 * k;
    f.expo.value = 1.25 - 0.15 * k;
  };
  /** the light comes from the angel; when she is in the picture herself it has to stand on our side of her */
  const light = (onThem: boolean) => {
    if (onThem) world.key.position.set(ax - 0.4, ay + 1.6, az + 1.6);
    else world.key.position.set(ax - 1.5, ay + 5.5, az + 7.5);
  };
  light(false);
  /** something that happens `sec` from now, unless the scene has been skipped by then */
  const at = (sec: number, what: () => void) =>
    void d.wait(sec).then(() => {
      if (d.active && !d.skipping) what();
    });
  /** turning round while the legs do something else */
  const shift = (a: Actor, x: number, z: number, ry: number, dur: number) => {
    const p = a.root.position,
      x0 = p.x,
      y0 = p.y,
      z0 = p.z,
      r0 = a.root.rotation.y,
      turn = Math.atan2(Math.sin(ry - r0), Math.cos(ry - r0));
    void d.tween(dur, (k) => {
      a.root.position.set(x0 + (x - x0) * k, y0 + (ground(x, z) - y0) * k, z0 + (z - z0) * k);
      a.root.rotation.y = r0 + turn * k;
    });
  };
  g.control.place(4.5, 148.9, Math.PI + 0.25);
  cast.lookAt = null;
  A.root.visible = false;
  f.fade.value = 1;
  f.bars.value = 1;
  sound.play('road');

  await d.play(async () => {
    void d.tween(2.6, (k) => {
      f.fade.value = 1 - k;
    });
    void d.wait(1.6).then(() => g.tell(VERSES.field));
    await d.shot({
      from: [cx + 11, y + 4.6, cz + 13],
      look: [STAR[0] - 8, STAR[1] - 18, STAR[2]],
      to: [cx + 8.4, y + 2.6, cz + 9.6],
      lookTo: [cx - 0.4, y + 1.7, cz - 4],
      fov: 46,
      dur: g.seconds(VERSES.field, 9.5, 1.6),
    });
    g.tell(null);

    // the sky opens
    sound.play('glory');
    if (!d.skipping) sound.play1('glory', { v: 0.5 });
    void d.wait(1.8).then(() => g.tell(VERSES.glory));
    cast.direct(true);
    fright();
    A.root.visible = true;
    A.root.scale.setScalar(1.25);
    A.at(ax, az, 0, ay + 14);
    A.wings!.set(6.4, 1.75, 0.3);
    A.act({ arms: HAIL, spine: { bend: -8, head: [16, 0, 0] } }, 0);
    // she comes down in a long curve, beating hard, and slows into a hover
    const rise = d.tween(
      5.2,
      (k) => {
        const far = 1 - k;
        A.root.position.set(ax + Math.sin(far * 2.2) * 6 * far, ay + 13 * far ** 1.4, az - 11 * far);
        A.model.rotation.set(0.5 * far * (1 - far) * 2, 0, Math.sin(far * 2.6) * 0.22);
        A.headWorld(head);
        glory(Math.min(1, k * 1.15));
        f.white.value = Math.sin(Math.min(1, k * 1.7) * Math.PI) * 0.62;
      },
      'out',
    );
    cast.lookAt = head;
    at(1.7, () => {
      A.wings!.rate = 3.4;
      A.act({ arms: RECEIVE, spine: null }, 2.2);
    });
    at(3.6, () => {
      A.wings!.rate = 2.1;
      A.wings!.power = 1;
      A.wings!.raise = 0;
      A.act({ arms: null }, 1.6);
    });
    const rest = g.seconds(VERSES.glory, 6, 1.8) - 6.5;
    await d.shot({
      from: [5.9, y + 1.45, cz + 6.2],
      look: [3.3, y + 2.3, cz - 6],
      to: [5.7, y + 1.3, cz + 5.9],
      lookTo: [3.3, y + 2.7, cz - 6],
      fov: 54,
      dur: 2.9,
    });
    // their faces, as they go down
    light(true);
    await d.shot({
      from: [cx + 1.75, y + 1.35, cz - 5.0],
      look: [cx + 0.75, y + 0.75, cz + 0.6],
      to: [cx + 1.6, y + 1.05, cz - 4.2],
      lookTo: [cx + 0.75, y + 0.62, cz + 0.6],
      fov: 46,
      dur: 3.6,
    });
    light(false);
    await d.shot({
      from: [5.6, y + 0.95, cz + 5.6],
      look: [3.5, y + 1.75, cz - 6],
      to: [5.4, y + 0.9, cz + 5.0],
      lookTo: [3.5, y + 1.95, cz - 6],
      fov: 50,
      dur: Math.max(2.4, rest),
    });
    await rise;

    // fear not: a hand to calm them, the other on her heart
    g.tell(VERSES.fear, A);
    A.gaze = P.headWorld();
    A.act({ r: { ...WARD, at: [0.2, 0.06, 0.45], hand: [0.1, 0.85, 0.6], curl: 12 }, l: HEART, spine: { bend: 12, lean: -3 } }, 1.1);
    at(2.7, () => A.act({ arms: SPREAD, spine: { bend: 2, head: [-4, 0, 5] } }, 1.5));
    at(4.8, () => A.act({ arms: { ...RECEIVE, at: [0.4, 0.08, 0.36] }, spine: { bend: -5 } }, 1.4));
    calmed();
    await d.shot({
      from: [ax - 2.3, ay + 1.0, az + 7.4],
      look: [ax, ay + 2.1, az],
      to: [ax - 1.6, ay + 1.4, az + 5.6],
      lookTo: [ax, ay + 2.2, az],
      fov: 36,
      dur: g.seconds(VERSES.fear, 6.4),
    });

    // unto you is born: one face, and then the other two
    g.tell(VERSES.born, A);
    A.gaze = cast.elder.headWorld();
    A.act({ l: HEART, r: { ...RECEIVE, at: [0.34, 0.02, 0.42] }, spine: { bend: 6, twist: -8 } }, 1.2);
    const born = g.seconds(VERSES.born, 6);
    light(true);
    await d.shot({
      from: [2.95, y + 0.95, cz + 0.3],
      look: [4.5, y + 0.92, cz + 2.8],
      to: [3.3, y + 1.0, cz + 0.85],
      lookTo: [4.48, y + 0.98, cz + 2.8],
      fov: 40,
      dur: born * 0.52,
    });
    await d.shot({
      from: [cx + 1.5, y + 1.0, cz - 4.6],
      look: [cx + 0.35, y + 0.75, cz - 0.6],
      to: [cx + 1.3, y + 1.15, cz - 4.1],
      lookTo: [cx + 0.4, y + 0.8, cz - 0.6],
      fov: 42,
      dur: born * 0.48,
    });

    light(false);

    // a sign: she shows them what they will find, and where
    g.tell(VERSES.sign, A);
    A.gaze = P.headWorld();
    const sign = g.seconds(VERSES.sign, 7.4);
    A.act({ r: { at: [0.17, 0.12, 0.4], pole: [1, -0.8, 0], hand: [0.05, 1, 0.12], palm: [-0.3, 0, 1], curl: 58, point: true }, l: HEART, spine: { bend: 6 } }, 0.9);
    at(sign * 0.36, () => {
      A.gaze = null;
      A.act({ l: CRADLE_L, r: CRADLE_R, spine: { bend: 9, neck: 6, head: [10, 12, 6] } }, 1.3);
    });
    at(sign * 0.76, () => {
      A.gaze = P.headWorld();
      A.act({ l: pointing([0.95, 0.12, -0.12]), r: HEART, spine: { bend: 0, twist: 12, head: [0, 0, 0] } }, 1.1);
    });
    await d.shot({
      from: [ax + 1.0, ay + 1.95, az + 4.3],
      look: [ax + 0.1, ay + 2.25, az],
      to: [ax + 0.7, ay + 2.1, az + 3.4],
      lookTo: [ax + 0.12, ay + 2.2, az],
      fov: 33,
      dur: sign,
    });
    A.talking = 0;
    g.tell(null);

    // and suddenly there was with the angel a multitude
    cast.host.g.visible = true;
    sound.play('host');
    cast.host.beat.set(4.6, 1.5, 0.15);
    A.gaze = null;
    A.act({ arms: HAIL, spine: { bend: -12, head: [-14, 0, 0] } }, 1.8);
    A.wings!.rate = 2.6;
    A.wings!.power = 1.25;
    praise();
    void d.tween(
      5.5,
      (k) => {
        // out of the height and from all sides, some sooner than others
        cast.host.items.forEach((a, i) => {
          const p = places[i],
            q = 1 - Math.min(1, Math.max(0, (k * 1.45 - p.late * 0.45) / 1)),
            e = q * q * (3 - 2 * q);
          a.x = p.x + (p.x - ax) * 1.3 * e;
          a.y = p.y + 26 * e;
          a.z = p.z - 14 * e;
          a.pitch = 0.5 * e;
          a.roll = (p.x > ax ? 1 : -1) * 0.5 * e;
        });
      },
      'linear',
    );
    at(4.5, () => {
      cast.host.beat.rate = 2.2;
      cast.host.beat.power = 1.05;
      cast.host.beat.raise = 0;
    });
    void d.tween(1.6, (k) => {
      f.white.value = Math.sin(k * Math.PI) * 0.5;
    });
    void d.wait(1.2).then(() => g.tell(VERSES.host));
    await d.shot({
      from: [cx + 5.6, y + 1.7, cz + 8.6],
      look: [ax, ay + 3.0, az - 6],
      to: [cx + 6.6, y + 2.4, cz + 11],
      lookTo: [ax, ay + 3.8, az - 6],
      fov: 56,
      dur: 14.5,
    });
    g.tell(null);
    if (!d.skipping) sound.play1('wings', { v: 0.6, wait: 0.4 });
    A.wings!.rate = cast.host.beat.rate = 5.4;
    A.wings!.power = cast.host.beat.power = 1.6;
    A.wings!.raise = 0.12;
    cast.lookAt = null;
    const sky = head.clone();
    cast.lookAt = sky;
    void d.tween(7.6, (k) => {
      cast.host.items.forEach((a, i) => {
        const p = places[i],
          q = Math.max(0, k * 1.25 - p.late * 0.25);
        a.y = p.y + q * q * 60;
        a.pitch = -0.35 * Math.min(1, q * 3);
      });
      A.root.position.y = ay + k * k * 46;
      sky.set(ax, ay + 2 + k * k * 30, az);
      glory(1 - k);
    });
    // it gets dark again, and he gets up
    at(3.2, () => P.act({ legs: null, spine: null, arms: { ...HANG } }, 2.6));
    at(4.6, () => cast.elder.act({ arms: FOLDED, spine: UPRIGHT }, 1.6));
    await d.shot({
      from: [cx + 2.6, y + 1.5, cz + 6.2],
      look: [ax, ay + 3, az],
      to: [cx + 3.4, y + 1.75, cz + 7.2],
      lookTo: [STAR[0], STAR[1] - 40, STAR[2]],
      fov: 50,
      dur: 8,
    });
    await d.tween(1, (k) => {
      f.fade.value = k;
    });
  });
  // whatever was skipped, end in the same place
  g.tell(null);
  glory(0);
  world.key.distance = 14;
  world.key.decay = 1.2;
  f.white.value = 0;
  U.uAwe.value.set(0, 0);
  cast.host.g.visible = false;
  A.root.visible = false;
  A.model.rotation.set(0, 0, 0);
  A.talking = 0;
  cast.lookAt = null;
  cast.reset(P, cast.elder, cast.boy, A);
  cast.direct(false);
  sound.play('road');

  // ---- three shepherds, each afraid in his own way
  function fright() {
    const { elder, boy } = cast;
    void d.tween(7, (k) => {
      U.uAwe.value.set(Math.max(0, 1 - k * 2.6) * Math.min(1, k * 20), Math.min(1, k * 4));
    });
    // the wanderer steps back and loses his crook; then his knees give way
    at(0.35, () => {
      P.act({ legs: BRACE, l: SHIELD, spine: { bend: -13, twist: -14, head: [8, -10, 0] } }, 0.42, 'start');
      P.act({ r: { ...WARD, at: [0.3, 0.05, 0.4] } }, 0.5, 'start');
      const s = P.letGo(),
        p0 = s.position.clone(),
        r0 = s.quaternion.clone(),
        r1 = new THREE.Quaternion().setFromEuler(new THREE.Euler(Math.PI / 2 - 0.02, 0.5, 0, 'YXZ')),
        p1 = new THREE.Vector3(p0.x + 0.75, 0, p0.z + 0.25);
      p1.y = ground(p1.x, p1.z) + 0.04;
      void d.tween(0.75, (k) => {
        const q = k * k;
        s.position.lerpVectors(p0, p1, q);
        s.quaternion.slerpQuaternions(r0, r1, q);
      }, 'linear');
    });
    at(3.5, () => {
      P.act({ legs: { ...TALL_KNEEL, hold: 'foot_r' } }, 0.95, 'fall');
      P.act({ spine: { bend: 4, twist: -8, head: [4, 0, 0] } }, 0.9);
    });
    at(4.3, () => sound.play1('kneel', { v: 0.8 }));
    at(5.6, () => P.act({ l: { ...SHIELD, at: [0.12, 0.27, 0.38] }, r: ON_KNEE, spine: UPRIGHT }, 1.6));
    at(7.6, () => P.act({ arms: { ...RECEIVE, at: [0.25, -0.12, 0.38] } }, 1.8));

    // the old man turns on his log, sees, and goes down with his face to it
    at(0.55, () => elder.act({ r: SHIELD, l: { ...ON_KNEE, curl: 40 }, spine: { bend: -12, twist: 44, head: [-4, 26, 0] } }, 0.55, 'start'));
    at(3.0, () => {
      shift(elder, 0.89, 145.3, 2.81, 1.7);
      elder.act({ legs: { ...BOTH_KNEES, hold: 'calf_l' } }, 1.6);
      elder.act({ l: WARD, spine: { bend: 6 } }, 1);
    });
    at(4.9, () => elder.act({ arms: FOLDED, spine: BOW }, 1.5));
    at(7.6, () => elder.act({ spine: UPRIGHT }, 1.8));

    // the boy scrambles away backwards and hides his head
    at(0.25, () => boy.act({ arms: { ...WARD, at: [0.16, 0.2, 0.36] }, spine: { bend: -20, twist: 30 } }, 0.35, 'start'));
    at(0.7, () => {
      shift(boy, 3.75, 146.55, Math.PI, 1.05);
      boy.gaze = new THREE.Vector3(3.7, y - 0.2, 145.8);
      boy.act({ legs: { ...LOW_KNEEL, hold: 'calf_l' }, arms: COVER }, 1, 'fall');
      boy.act({ spine: { bend: 40, neck: 10, head: [16, 0, 0] } }, 0.9);
    });
  }
  function calmed() {
    const { elder, boy } = cast;
    // one arm down, one eye open
    at(1.6, () => {
      boy.gaze = null;
      boy.act({ l: FOLDED.l, spine: { bend: 20, twist: 8 } }, 1.7);
    });
    at(4.2, () => boy.act({ legs: { ...BOTH_KNEES, hold: 'calf_l' }, arms: FOLDED, spine: { bend: -8 } }, 2));
    at(2.4, () => P.act({ l: HEART, r: ON_KNEE, spine: { bend: -2 } }, 1.8));
    at(5.2, () => elder.act({ l: HEART, r: { ...RECEIVE, at: [0.24, 0.02, 0.4] } }, 1.8));
  }
  function praise() {
    const { elder, boy } = cast;
    at(0.4, () => P.act({ arms: { ...RECEIVE, at: [0.36, 0.2, 0.36] }, spine: { bend: -14 } }, 1.3));
    at(1.2, () => boy.act({ r: pointing([0.15, 0.75, 0.75]), l: FOLDED.l, spine: { bend: -12, head: [-8, 0, 0] } }, 0.8));
    at(4.5, () => boy.act({ arms: { ...RECEIVE, at: [0.36, 0.22, 0.32] } }, 1.4));
    at(2.0, () => elder.act({ arms: { ...HAIL, up: [0.7, 0.3, 0.55] }, spine: { bend: -10 } }, 2.2));
    at(8.5, () => elder.act({ arms: { ...ON_KNEE, at: [0.14, -0.34, 0.42] }, spine: DEEP_BOW }, 2.4));
    at(10, () => P.act({ arms: FOLDED, spine: BOW }, 2.2));
  }
}
