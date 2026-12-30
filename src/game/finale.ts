// The stable: Luke 2:16-19, Matthew 2:11. The Child is the only light until morning comes.
import * as THREE from 'three';
import { LIGHT } from '../core/device.ts';
import type { Game } from './game.ts';
import { FINALE, VERSES, type Line } from './text.ts';
import { stage } from '../actors/cast.ts';
import { propObject } from '../world/props.ts';
import { colliders, rng } from '../world/layout.ts';
import { emitters } from '../world/town.ts';
import type { Actor } from '../actors/actor.ts';
import { TALL_KNEEL, type Arm, type Pair } from '../actors/pose.ts';
import { BOW, CROSSED, DEEP_BOW, FOLDED, HAIL, HANG, HEART, OFFER, PRAYING, RECEIVE, SPREAD, TREASURED, giving } from '../actors/acts.ts';

type V3 = [number, number, number];
const s = (x: number, y: number, z: number): V3 => stage(x, z, y).toArray() as V3;
const BABY: V3 = [-0.2, 0.84, -0.13];

export async function finale(g: Game) {
  const { cast, ui, sound, world, gfx, env, director: d, journal: j } = g,
    f = gfx.final.uniforms,
    P = cast.player,
    near = emitters.filter((e: { x: number; z: number }) => Math.hypot(e.x - 30, e.z + 126.4) < 9),
    baby = new THREE.Vector3(...s(...BABY));
  const glow = (k: number) => {
    world.child.position.set(...s(-0.1, 1.42, 0.02));
    world.child.intensity = 4.4 * k;
    world.fx.rayK.value = k;
    near.forEach((e: { k?: number }) => {
      e.k = 1 - 0.72 * k;
    });
  };
  const gifts = giveGifts(g);
  const { mary, joseph } = cast,
    [melchior, caspar, balthazar] = cast.kings;
  /** something that happens `sec` from now, unless the scene has been skipped by then */
  const at = (sec: number, what: () => void) =>
    void d.wait(sec).then(() => {
      if (d.active && !d.skipping) what();
    });
  /** a tablet draws the shadows of the stable only on cuts; while somebody is on the move, every other frame */
  let odd = false;
  const astir = (sec: number) => {
    if (LIGHT)
      void d.tween(sec, () => {
        if ((odd = !odd)) world.child.shadow.needsUpdate = true;
      });
  };
  /** the shepherd walks by himself */
  const go = async (x: number, z: number, ry: number, v = 1.15) => {
    const a = g.control.pos.clone(),
      b = stage(x, z),
      L = Math.hypot(b.x - a.x, b.z - a.z),
      h = Math.atan2(b.x - a.x, b.z - a.z),
      h0 = P.heading,
      turn = (p: number, n: number, k: number) => p + Math.atan2(Math.sin(n - p), Math.cos(n - p)) * k;
    P.speed = v;
    astir(L / v + 0.8);
    await d.tween(
      L / v,
      (k) => {
        g.control.place(a.x + (b.x - a.x) * k, a.z + (b.z - a.z) * k, turn(h0, h, Math.min(1, k * 5)));
        P.speed = v;
      },
      'linear',
    );
    P.speed = 0;
    await d.tween(0.5, (k) => {
      P.heading = P.root.rotation.y = turn(h, ry, k);
    });
  };
  cast.lookAt = baby;
  sound.play('none');
  world.child.shadow.autoUpdate = !LIGHT;
  f.bars.value = 1;
  const say = async (lines: Line[], cams: Partial<Record<Line[0], [V3, V3, number]>>, ways: Partial<Record<Line[0], () => void>> = {}) => {
    for (const [who, text] of lines) {
      const c = cams[who];
      if (!d.skipping) ways[who]?.();
      if (c) void d.shot({ from: c[0], look: c[1], to: c[0].map((v, i) => v + (c[1][i] - v) * 0.06) as V3, fov: c[2], dur: 7 });
      await g.speak(who, text, true);
    }
    ui.endTalk();
  };
  const cue = (id: string, v: number) => {
    if (!d.skipping && d.active) sound.play1(id, { v, room: 0.25 });
  };
  const CAMS: Partial<Record<Line[0], [V3, V3, number]>> = {
    joseph: [s(-0.5, 1.42, 0.75), s(0.46, 1.5, -1.12), 25],
    mary: [s(0.55, 1.2, 0.95), s(-1.16, 0.86, -0.14), 29],
    you: [s(0.35, 1.35, 0.35), s(-1.25, 1.52, 2.9), 27],
  };

  await d.play(async () => {
    await d.tween(0.5, (k) => {
      f.fade.value = k;
    });
    cast.direct(true);
    cast.reset(P, mary, joseph, ...cast.inner, ...cast.kings);
    P.speed = 0;
    g.control.place(stage(-0.75, 0).x, stage(0, 6.6).z, Math.PI);
    P.carrying = false;
    if (g.lamb) g.lamb.visible = false;
    if (journal('lamb')) {
      gifts.lamb.visible = true;
    }
    void d.tween(1.6, (k) => {
      f.fade.value = 1 - k;
    });
    void d.wait(0.8).then(() => sound.play('carol'));
    void d.tween(9, glow);
    void d.wait(2).then(() => g.tell(VERSES.haste));
    // he comes in slowly; they have been looking at the child, and look up
    at(1.2, () => void go(-1.4, 3.0, 2.65, 0.95));
    at(3.4, () => {
      joseph.gaze = P.headWorld();
      joseph.act({ spine: { bend: -7 } }, 1.6);
    });
    at(5.2, () => {
      mary.gaze = P.headWorld();
      mary.act({ spine: { twist: -16 } }, 1.6);
    });
    at(7.6, () => {
      mary.gaze = null;
      mary.act({ arms: FOLDED, spine: { bend: 3 } }, 2);
    });
    await d.shot({
      from: s(1.9, 1.9, 8.6),
      look: s(-0.1, 1.35, 0),
      to: s(1.35, 1.55, 4.3),
      lookTo: s(-0.25, 1.0, -0.2),
      fov: 44,
      dur: g.seconds(VERSES.haste, 9.5, 2),
    });
    g.tell(null);
    await d.shot({ from: s(0.95, 1.5, 0.85), look: BABYW, to: s(0.52, 1.24, 0.42), fov: 30, fovTo: 27, dur: 6 });
    await say(FINALE.welcome, CAMS, {
      joseph: () => {
        joseph.gaze = P.headWorld();
        joseph.act({ l: RECEIVE, spine: { bend: -8 } }, 0.9);
        at(2.4, () => joseph.act({ l: OFFER, spine: { bend: 2, twist: -8 } }, 1.2));
      },
      you: () => {
        joseph.act({ arms: null, spine: null }, 1.2);
        P.act({ l: HEART, spine: { bend: 6 } }, 1.1);
      },
      mary: () => {
        mary.gaze = P.headWorld();
        mary.act({ r: { ...OFFER, at: [0.2, -0.08, 0.36] }, l: HEART, spine: { bend: -4, twist: -20 } }, 1.1);
        at(2.1, () => {
          mary.gaze = null;
          mary.act({ arms: null, spine: null }, 1.6);
        });
      },
    });
    // he lays down his crook, and kneels
    joseph.gaze = null;
    P.act({ l: { ...HANG }, spine: { bend: 4 } }, 0.8);
    void go(-1.5, 2.2, 2.52, 0.9);
    layDown(1.1);
    at(1.9, () => P.act({ legs: TALL_KNEEL }, 1.5));
    at(3.0, () => cue('kneel', 0.9));
    at(2.7, () => P.act({ arms: FOLDED, spine: BOW }, 1.6));
    at(4.4, () => P.act({ spine: { bend: 6, head: [4, 0, 0] } }, 1.4));
    astir(6);
    await d.shot({
      from: s(0.75, 1.35, 0.95),
      look: s(-1.35, 1.12, 2.3),
      to: s(0.5, 1.15, 0.7),
      lookTo: s(-1.3, 0.86, 1.95),
      fov: 44,
      dur: 5.4,
    });
    const mine: typeof CAMS = { ...CAMS, you: [s(0.4, 1.1, 0.5), s(-1.25, 0.95, 1.95), 34] },
      ways: Partial<Record<Line[0], () => void>> = {
        you: () => {
          P.act({ l: HEART, r: { ...HANG }, spine: { bend: 4 } }, 1);
          at(3, () => P.act({ arms: FOLDED, spine: { bend: 8 } }, 1.2));
        },
        mary: () => {
          mary.gaze = P.headWorld();
          mary.act({ arms: TREASURED, spine: { bend: 0, twist: -20 } }, 1.2);
          at(2.4, () => {
            mary.gaze = null;
            mary.act({ spine: { bend: 2, head: [3, 0, 5] } }, 1.5);
          });
        },
        joseph: () => {
          joseph.gaze = P.headWorld();
          joseph.act({ l: HEART, spine: { bend: 8 } }, 1);
          at(2.6, () => {
            joseph.gaze = null;
          });
        },
      };
    if (journal('lamb')) {
      cue('lamb2', 0.5);
      await say(FINALE.lamb, mine, ways);
    }
    if (journal('bread')) await say(FINALE.bread, mine, ways);
    if (!journal('lamb') && !journal('bread')) await say(FINALE.empty, mine, ways);
    P.act({ arms: PRAYING, spine: BOW }, 1.8);
    mary.gaze = joseph.gaze = null;
    mary.act({ arms: null, spine: null }, 2);
    joseph.act({ arms: null, spine: null }, 2);
    astir(3);
    await d.shot({
      from: s(1.5, 1.15, 2.7),
      look: s(-0.55, 0.8, 0.2),
      to: s(1.0, 1.3, 3.1),
      lookTo: s(-0.5, 0.85, 0.1),
      fov: 40,
      dur: 5.5,
    });
    // they came from the east
    cast.kings.forEach((k) => {
      k.root.visible = true;
    });
    gifts.kings.visible = true;
    cue('camel', 0.35);
    // the eldest is on his knees already; the others are still coming in out of the night
    melchior.act({ spine: DEEP_BOW }, 0);
    caspar.at(stage(2.05, 0).x, stage(0, 5.9).z, Math.PI);
    balthazar.at(stage(2.95, 0).x, stage(0, 4.7).z, Math.PI);
    const home = [stage(2.75, 1.7), stage(3.05, 0.62)];
    caspar.walk(home[0].x, home[0].z, -2.3, 0.95);
    balthazar.walk(home[1].x, home[1].z, -1.9, 0.95);
    at(2.2, () => melchior.act({ spine: null }, 2.6));
    at(1.0, () => {
      mary.gaze = balthazar.headWorld();
      joseph.gaze = balthazar.headWorld();
      joseph.act({ l: HEART, spine: { bend: 5 } }, 1.6);
    });
    at(3.6, () => {
      P.act({ spine: { bend: -2, twist: 18, head: [0, 24, 0] } }, 1.4);
    });
    at(5.4, () => balthazar.act({ legs: TALL_KNEEL }, 1.9));
    astir(15);
    void d.wait(0.8).then(() => g.tell(VERSES.gifts));
    await d.shot({ from: s(-2.7, 1.85, -1.0), look: s(1.9, 1.0, 1.2), to: s(-2.2, 1.75, -0.7), fov: 40, dur: 6.5 });
    cue('chest', 0.5);
    mary.gaze = null;
    joseph.act({ arms: null, spine: null }, 1.6);
    melchior.act({ arms: giving(-0.08, 0.5), spine: { bend: 9 } }, 1.8);
    at(1.6, () => caspar.act({ arms: giving(-0.04, 0.46), spine: { bend: 14, head: [4, 0, 0] } }, 1.8));
    at(2.6, () => balthazar.act({ arms: giving(-0.06, 0.44), spine: { bend: 8 } }, 1.6));
    at(4.6, () => caspar.act({ arms: null, spine: { bend: 5 } }, 1.8));
    await d.shot({
      from: s(0.6, 1.35, 0.1),
      look: s(1.6, 1.0, 1.35),
      to: s(0.75, 1.5, -0.35),
      lookTo: s(2.85, 1.5, 1.2),
      fov: 38,
      dur: 6.5,
    });
    g.tell(null);
    // and the stable is full of angels
    if (!d.skipping) sound.play('host');
    const [left, right, middle] = cast.inner,
      y0 = cast.inner.map((a) => a.root.position.y);
    cast.inner.forEach((a) => {
      a.root.visible = true;
      a.wings!.set(5.2, 1.5, 0.15);
    });
    middle.act({ arms: HAIL, spine: { bend: -6 } }, 0);
    void d.tween(
      3.4,
      (k) => {
        cast.inner.forEach((a, i) => {
          a.root.position.y = y0[i] + 0.75 * (1 - k);
        });
      },
      'out',
    );
    at(2.2, () => {
      for (const a of cast.inner) {
        a.wings!.rate = 1.9;
        a.wings!.power = 1;
        a.wings!.raise = 0;
      }
    });
    at(3.8, () => middle.act({ arms: SPREAD, spine: { bend: 8 } }, 2.4));
    at(4.6, () => left.act({ arms: CROSSED, spine: { bend: 6 } }, 2));
    at(5.6, () => right.act({ spine: { bend: 9 } }, 2));
    // everyone in the stable looks up, and then down again at the one they came for
    const above = middle.headWorld();
    at(0.5, () => {
      for (const a of [P, mary, joseph, melchior, caspar, balthazar]) a.gaze = above;
      P.act({ arms: { ...RECEIVE, at: [0.3, 0.02, 0.38] }, spine: { bend: -8 } }, 1.2);
      joseph.act({ l: RECEIVE, spine: { bend: -8 } }, 1.4);
    });
    at(6.2, () => {
      for (const a of [P, mary, joseph, melchior, caspar, balthazar]) a.gaze = null;
      P.act({ arms: PRAYING, spine: BOW }, 2);
      joseph.act({ arms: null, spine: null }, 2);
    });
    astir(9);
    void d.tween(2.4, (k) => {
      f.white.value = Math.sin(k * Math.PI) * 0.6;
    });
    void d.wait(1.6).then(() => g.tell(VERSES.host));
    await d.shot({
      from: s(0.0, 1.25, 4.2),
      look: s(-0.05, 1.35, -0.6),
      to: s(0.15, 1.75, 6.6),
      lookTo: s(0, 1.75, -0.6),
      fov: 50,
      dur: 10.5,
    });
    g.tell(null);
    // outside, the choir over the roof, and the night giving way
    const R = rng(4);
    const ring = Array.from({ length: 26 }, (_, i) => ({ a: (i / 26) * Math.PI * 2, r: 7 + R() * 10, h: R() * 8 }));
    // round and round over the roof, slowly
    const circle = (turned: number) => {
      cast.host.items = ring.map(({ a, r, h }) => {
        const q = a + turned;
        return {
          x: 30 + Math.cos(q) * r * 1.35,
          y: 19.8 + h + Math.sin(q) * 1.5,
          z: -129 + Math.sin(q) * r * 0.55,
          ry: -Math.cos(q) * 0.6,
          s: 1.1,
          roll: 0.12,
        };
      });
    };
    circle(0);
    void d.tween(50, (k) => circle(-k * 2.2), 'linear');
    cast.host.g.visible = true;
    cast.host.beat.set(2.4, 1.15);
    // the first of them come up from the town, and see, and go down on their knees
    const came: [Actor, number, number, number, Arm | Pair][] = [
      [cast.watchman, -6.2, 15.5, 0.0, FOLDED],
      [cast.woman, 3.4, 13.8, 0.9, PRAYING],
      [cast.innkeeper, 6.0, 13.0, 1.8, FOLDED],
    ];
    g.gather();
    came.forEach(([a, x, z, wait, arms]) => {
      const to = a.root.position.clone(),
        ry = a.root.rotation.y,
        p = stage(x, z);
      a.act(a.pole ? { l: HANG } : { arms: HANG }, 0);
      a.gaze = baby;
      a.at(p.x, p.z, Math.atan2(to.x - p.x, to.z - p.z));
      at(wait, () => {
        const sec = a.walk(to.x, to.z, ry, 0.95);
        at(sec, () => {
          a.act({ legs: TALL_KNEEL }, 1.6);
          // the watchman holds on to his spear
          a.act({ ...(a.pole ? { l: HEART } : { arms }), spine: BOW }, 1.9);
        });
      });
    });
    void d.wait(13.5).then(() => cue('rooster', 0.5));
    void d.wait(4).then(() =>
      d.tween(15, (k) => {
        env.set(k);
        glow(1 - 0.72 * k);
      }),
    );
    await d.shot({ from: s(-1.6, 1.7, 15), look: s(0, 5.6, 0), to: s(-4.6, 4.6, 25), lookTo: s(0.5, 6.6, 0), fov: 50, dur: 12 });
    await d.shot({ from: s(11, 9, 23), look: s(0, 4.2, 0), to: s(7, 5.5, 17), lookTo: s(0, 2.6, 0), fov: 44, dur: 8 });
    // she kept all these things
    sound.play('carol');
    // her hands on her heart
    mary.act({ arms: null, spine: null }, 0);
    at(1.8, () => mary.act({ arms: TREASURED, spine: { bend: 2, head: [2, 0, 6] } }, 2.6));
    astir(5);
    cast.inner.forEach((a) => {
      a.root.visible = false;
    });
    void d.wait(0.6).then(() => g.tell(VERSES.heart));
    await d.shot({
      from: s(0.6, 1.05, 1.1),
      look: s(-1.2, 0.88, -0.12),
      to: s(0.2, 1.0, 0.75),
      lookTo: s(-1.18, 0.87, -0.14),
      fov: 30,
      dur: 8,
    });
    g.tell(null);
    await d.shot({ from: s(0.85, 1.45, 0.75), look: BABYW, to: s(0.35, 1.2, 0.2), fov: 26, dur: 6 });
    void d.wait(3).then(() => ui.showCard(true));
    await d.shot({ from: s(-2, 3.2, 20), look: s(0, 4.4, 0), to: s(-5, 10.5, 31), lookTo: s(0, 7.5, 0), fov: 46, dur: 12 });
    ui.showCard(false);
    await d.tween(1, (k) => {
      f.fade.value = k;
    });
  });
  // the same ending whether watched or skipped
  g.tell(null);
  ui.endTalk();
  ui.showCard(false);
  env.set(1, true);
  glow(0.28);
  near.forEach((e: { k?: number }) => {
    e.k = 0.25;
  });
  f.white.value = 0;
  cast.reset(P, mary, joseph, cast.watchman, cast.woman, cast.innkeeper, ...cast.kings, ...cast.inner);
  balthazar.act({ legs: TALL_KNEEL }, 0);
  g.gather();
  cast.direct(false);
  cast.host.g.visible = false;
  for (const a of cast.kings) a.root.visible = true;
  for (const a of cast.inner) a.root.visible = false;
  gifts.kings.visible = true;
  gifts.lamb.visible = !!journal('lamb');
  if (g.lamb) g.lamb.visible = false;
  cast.lookAt = null;
  P.root.visible = true;
  P.carrying = false;
  world.child.shadow.autoUpdate = false;
  world.child.shadow.needsUpdate = true;
  sound.play('carol');

  /** the crook goes down into the straw beside him */
  function layDown(sec: number) {
    at(sec, () => {
      const c = P.letGo(),
        p0 = c.position.clone(),
        r0 = c.quaternion.clone(),
        p1 = stage(-2.35, 1.7, 0.04),
        r1 = new THREE.Quaternion().setFromEuler(new THREE.Euler(Math.PI / 2, 0, 0.4, 'YXZ'));
      P.act({ r: { at: [0.3, -0.3, 0.3], hand: [0.2, -0.8, 0.5], palm: [-1, 0, 0], curl: 30 } }, 0.7);
      void d.tween(0.95, (k) => {
        c.position.lerpVectors(p0, p1, k);
        c.quaternion.slerpQuaternions(r0, r1, k);
      });
    });
  }
  function journal(q: 'lamb' | 'bread') {
    return q === 'lamb' ? j.flags.lamb : j.flags.bread;
  }
}
const BABYW = s(...BABY);

/** Gold, frankincense, myrrh, and possibly a lamb. */
function giveGifts(g: Game) {
  const { props, scene, cast } = g,
    kings = new THREE.Group();
  kings.visible = false;
  scene.add(kings);
  const hands = (i: number) => {
    const k = cast.kings[i];
    k.root.updateMatrixWorld(true);
    const a = k.bonePos('hand_l', new THREE.Vector3()),
      b = k.bonePos('hand_r', new THREE.Vector3());
    return a
      .add(b)
      .multiplyScalar(0.5)
      .add(new THREE.Vector3(Math.sin(k.root.rotation.y), 0, Math.cos(k.root.rotation.y)).multiplyScalar(0.09));
  };
  const put = (n: 'treasure_chest' | 'brass_vase_02' | 'brass_diya_lantern', i: number, sc: number, dy: number) => {
    const o = propObject(props, n);
    o.scale.setScalar(sc);
    kings.add(o);
    // it stays in his hands wherever he goes
    cast.kings[i].live = (k) => {
      o.position.copy(hands(i));
      o.position.y += dy;
      o.rotation.y = k.root.rotation.y + Math.PI;
    };
  };
  put('treasure_chest', 0, 0.3, -0.02);
  put('brass_vase_02', 1, 0.62, -0.1);
  put('brass_diya_lantern', 2, 0.8, -0.05);
  const lamb = propObject(props, 'lamb');
  lamb.position.copy(stage(-0.62, 1.12));
  lamb.rotation.y = 2.5;
  lamb.visible = false;
  scene.add(lamb);
  void colliders;
  return { kings, lamb };
}
