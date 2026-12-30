import * as THREE from 'three';
import type { Gfx } from '../core/gfx.ts';
import type { Ultra } from '../core/ultra/index.ts';
import { LIGHT, TOUCH, stayAwake, takeScreen } from '../core/device.ts';
import { Env, U } from '../core/env.ts';
import type { World } from '../world/world.ts';
import type { Cast } from '../actors/cast.ts';
import type { Actor } from '../actors/actor.ts';
import type { Props } from '../world/props.ts';
import { propObject } from '../world/props.ts';
import { stage } from '../actors/cast.ts';
import type { Sound, Spot, Voice } from '../audio/audio.ts';
import { clipId, reader } from '../audio/clip.ts';
import { Ui, type Settings } from '../ui/ui.ts';
import { Pad } from '../ui/pad.ts';
import { Input } from './input.ts';
import { Controller } from './controller.ts';
import { Director } from './director.ts';
import { Journal } from './journal.ts';
import { BARKS, NAMES, TALKS, UI, VERSES, type QuestId, type Verse, type Who } from './text.ts';
import { intro } from './intro.ts';
import { finale } from './finale.ts';
import {
  CAMP,
  GATE,
  MANGER,
  SQUARE,
  addBox,
  clamp,
  colliders,
  collide,
  ground,
  lerp,
  smooth,
  streamZ,
  walkHeight,
} from '../world/layout.ts';

type State = 'title' | 'scene' | 'play' | 'talk' | 'menu';
type Folk = Exclude<Who, 'you' | 'mary' | 'joseph'>;
interface Thing {
  id: string;
  name: string;
  verb: string;
  at: () => THREE.Vector3;
  r: number;
  act: () => void;
  off?: boolean;
}
/** the place of Ultra among the choices of detail */
const ULTRA = 3;
const LAMB_X = -16.6,
  STANDING: Folk[] = ['watchman', 'woman', 'innkeeper'],
  FLOCKS: [string, number, number][] = [
    ['flock1', 12, 147],
    ['flock2', -9, 140],
    ['flock3', MANGER[0] - 4.4, MANGER[1] + 5.2],
  ];

export class Game {
  state: State = 'title';
  t = 0;
  over = false;
  readonly input: Input;
  readonly director: Director;
  readonly control: Controller;
  readonly journal = new Journal();
  lamb: THREE.Object3D | null = null;
  private things: Thing[] = [];
  private barrier = addBox(GATE[0], GATE[1] + 1.6, 1.7, 0.5, 0, 2, 'gate');
  private barked = new Set<string>();
  private advance: (() => void) | null = null;
  private talkTo: Actor | null = null;
  private skipK = 0;
  private focus: Thing | null = null;
  private focusAt = { x: 0, y: 0 };
  private slow = 0;
  private before: State = 'play';
  private camFocus = new THREE.Vector3();
  private helpT = 0;
  private walker: { a: Actor; to: THREE.Vector3; ry: number } | null = null;
  private paused = false;
  private pad: Pad | null = null;

  constructor(
    readonly gfx: Gfx,
    readonly scene: THREE.Scene,
    readonly cam: THREE.PerspectiveCamera,
    readonly env: Env,
    readonly world: World,
    readonly cast: Cast,
    readonly props: Props,
    readonly sound: Sound,
    readonly ui: Ui,
    readonly settings: Settings,
  ) {
    this.input = new Input(gfx.r.domElement);
    this.director = new Director(cam);
    // the shadows of the stable are redrawn on every cut instead of every frame
    if (LIGHT) this.director.onCut = () => (world.child.shadow.needsUpdate = true);
    this.control = new Controller(cast.player, this.input, cam);
    this.input.onKey = (k) => this.key(k);
    this.input.onClick = () => this.click();
    this.input.onUnlock = () => {
      if (this.state === 'play') this.pause();
    };
    if (TOUCH) this.thumbs();
    if (LIGHT) gfx.r.shadowMap.autoUpdate = false; // update() says when
    cast.player.onStep = (run) => sound.step(this.control.surface(), run);
    const z = streamZ(LAMB_X) + 5.2;
    this.lamb = propObject(props, 'lamb', LAMB_X, z);
    this.lamb.rotation.y = 1.1;
    this.lamb.scale.setScalar(1.1);
    this.lamb.userData.rides = true;
    scene.add(this.lamb);
    for (const id of Object.keys(TALKS) as Folk[])
      this.things.push({
        id,
        name: NAMES[id],
        verb: UI.talk,
        at: () => cast[id].headWorld(new THREE.Vector3()).add(new THREE.Vector3(0, 0.34, 0)),
        r: 3.1,
        act: () => void this.talk(id),
      });
    this.things.push({
      id: 'lamb',
      name: UI.lamb,
      verb: UI.pick,
      at: () => this.lamb!.position.clone().add(new THREE.Vector3(0, 0.8, 0)),
      r: 2.6,
      act: () => this.takeLamb(),
    });
    this.applySettings();
  }

  private thumbs() {
    const { input, ui } = this,
      act = () => {
        if (this.state === 'play') this.focus?.act();
      };
    this.pad = new Pad(this.gfx.r.domElement, input, (x, y) => {
      if (this.state !== 'play') this.click();
      // on the road only a tap on someone counts, not one that was meant for the stick or the view
      else if (this.focus && Math.hypot(x - this.focusAt.x, y - this.focusAt.y - innerHeight * 0.07) < innerHeight * 0.17) act();
    });
    ui.root.prepend(this.pad.el);
    ui.onFocus = act;
    ui.onHold = (on) => void (on ? input.held.add('Space') : input.held.delete('Space'));
    // another app, or the lock button: stop the clock and the choir
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) {
        if (this.state === 'play') this.pause();
        else this.sound.suspend(true);
      } else {
        void stayAwake();
        if (!this.paused) this.sound.suspend(false);
      }
    });
  }

  applySettings() {
    const s = this.settings,
      dpr = Math.min(devicePixelRatio, 2);
    this.sound.mix(s.volume, s.voices, s.music);
    this.input.sensitivity = s.sensitivity;
    this.input.invert = s.invert;
    if (this.changing) return this.changing; // looks at the settings again when it is done
    if ((s.quality === ULTRA && !LIGHT) !== !!this.gfx.ultra) return (this.changing = this.change());
    if (this.gfx.ultra) {
      this.ultraSize();
      this.world.grass.mat.userData.far.value = 62;
      return;
    }
    const q = Math.min(s.quality, 2),
      sc = Math.min(dpr, (LIGHT ? [0.6, 0.75, 1.1] : [0.8, 1.15, 1.6])[q]);
    // a light machine has found the sharpness it can bear; only a new choice of detail may undo that
    if (Math.abs(sc - this.gfx.scale) > 0.01 && !(LIGHT && this.chosen === s.quality)) {
      this.gfx.scale = sc;
      this.gfx.resize();
    }
    if (this.chosen !== s.quality) this.spare = false;
    this.chosen = s.quality;
    const far = (LIGHT ? [18, 26, 36] : [36, 50, 62])[q];
    const u = this.world.grass.mat.userData.far;
    if (u) u.value = this.spare ? Math.min(far, 15) : far;
  }

  // ---- Ultra
  /** set while the picture is being changed over; done when it resolves */
  changing: Promise<void> | null = null;
  private made: Ultra | null = null;
  /** Goes to Ultra or comes back from it. Everything is ready before the first picture, so nothing hitches afterwards. */
  private async change() {
    const { gfx, scene, cam, env, world, ui } = this,
      on = this.settings.quality === ULTRA;
    ui.busy(true);
    // let the note appear; and `changing` has to be set before this can be over
    await new Promise((r) => setTimeout(r, 40));
    try {
      if (on) {
        this.made ??= await (await import('../core/ultra/index.ts')).Ultra.create(gfx, scene, env, world);
        this.made.budget = 1.55;
        this.made.on();
        gfx.ultra = this.made;
        this.ultraSize();
        gfx.r.setRenderTarget(this.made.target());
      } else {
        gfx.ultra!.off();
        gfx.ultra = null;
        this.chosen = -1;
      }
      await gfx.r.compileAsync(scene, cam);
      gfx.r.setRenderTarget(null);
    } catch (e) {
      console.error('Ultra is not possible here', e);
      if (gfx.ultra) this.made!.off();
      gfx.ultra = null;
      this.chosen = -1;
      this.settings.quality = 2;
    }
    this.changing = null;
    this.slow = 0;
    this.nextAdapt = this.t + 4;
    this.applySettings();
    this.warm();
    ui.busy(false);
  }
  private ultraSize() {
    const { gfx } = this,
      out = Math.min(devicePixelRatio, 1.5);
    gfx.scale = out;
    gfx.resize();
  }

  title() {
    this.state = 'title';
    this.control.place(4.5, 148.9, Math.PI + 0.25);
    this.ui.showTitle(() => void this.begin());
  }
  async begin() {
    this.sound.start();
    this.input.lock();
    if (TOUCH) void takeScreen();
    this.state = 'scene';
    await intro(this);
    this.control.place(4.5, 148.9, Math.PI + 0.1);
    this.control.pitch = 0.02;
    await this.settle();
    this.write('sign', 'start');
    this.helpT = 14;
    this.ui.showHelp(true);
    this.later(2.5, () => {
      if (this.state === 'play') this.mutter('start');
    });
  }
  private timers: { at: number; f: () => void }[] = [];
  private later(s: number, f: () => void) {
    this.timers.push({ at: this.t + s, f });
  }
  private async settle() {
    const f = this.gfx.final.uniforms;
    f.fade.value = 1;
    this.director.clear();
    this.state = 'play';
    await this.ramp(1.2, (k) => {
      f.fade.value = 1 - k;
      f.bars.value = 1 - k;
    });
  }
  private ramps: { t: number; d: number; f: (k: number) => void; done: () => void }[] = [];
  private ramp(d: number, f: (k: number) => void) {
    return new Promise<void>((done) => this.ramps.push({ t: 0, d, f, done }));
  }

  // ---- journal
  write(id: QuestId, key: string, quiet = false) {
    if (!this.journal.add(id, key) || quiet) return;
    this.ui.note(UI.newEntry);
    this.sound.chime('entry');
  }
  finish(id: QuestId, xp: number) {
    if (!this.journal.finish(id)) return;
    this.ui.note(UI.questDone);
    this.xp(xp);
    this.sound.chime('done');
  }
  xp(n: number) {
    this.journal.xp += n;
    this.ui.note(UI.xp(n), true);
  }

  // ---- talking
  speak(who: Who, text: string, scene = false) {
    const a = who === 'you' ? this.cast.player : this.cast[who];
    if (scene && this.director.skipping) return Promise.resolve();
    this.ui.say(NAMES[who], text);
    const v = this.voice(who, text, a, scene ? 0.2 : 0.05),
      dur = v ? v.d + 0.45 : 1.3 + text.length * 0.052;
    return new Promise<void>((done) => {
      const end = () => {
          if (this.advance !== end) return;
          this.advance = null;
          a.talking = 0;
          v?.stop();
          done();
        },
        // the recording may have started late; never talk over its last words
        check = () => {
          const more = v?.left() ?? 0;
          if (this.advance === end && more > 0.05) this.later(more + 0.4, check);
          else end();
        };
      this.advance = end;
      this.later(dur, check);
    });
  }
  /** Says it aloud if it has been recorded, and moves the speaker's face either way. */
  private voice(who: Who | 'angel' | 'narrator', text: string, a: Actor | null, room: number): Voice | null {
    const v = this.sound.say(who, text, room),
      until = v ? v.d : 0.5 + text.length * 0.052;
    if (this.speaker) this.speaker.talking = 0;
    this.speaker = a;
    this.line = v;
    if (a) {
      a.mouth = v ? v.mouth : null;
      a.talking = 1;
      this.later(until, () => {
        if (this.speaker === a && a.mouth === (v ? v.mouth : null)) a.talking = 0;
      });
    }
    return v;
  }
  private speaker: Actor | null = null;
  private line: Voice | null = null;
  /** Scripture on the screen, read aloud. `seconds` is what a shot needs to hold it. */
  tell(v: Verse | null, a: Actor | null = null) {
    if (v && this.director.skipping) return;
    this.ui.verse(v);
    if (!v) this.line?.stop();
    else this.voice(reader(v.text), v.text, a, a ? 0.55 : 0.12);
  }
  seconds(v: Verse, least: number, before = 0) {
    return Math.max(least, before + this.sound.length(reader(v.text), v.text) + 0.9);
  }
  /** what will be heard first, so it can be fetched first */
  opening() {
    return [
      ...(['field', 'glory', 'fear', 'born', 'sign'] as const).map((k) => ['voice', clipId(reader(VERSES[k].text), VERSES[k].text)] as ['voice', string]),
      ...(['road', 'glory', 'host', 'flute', 'pipe'] as const).map((k) => ['music', k] as ['music', string]),
    ];
  }
  /** the shepherd, to himself */
  private mutter(id: keyof typeof BARKS, sec = 4.2) {
    const v = this.voice('you', BARKS[id], this.cast.player, 0.05);
    this.ui.bark(BARKS[id], Math.max(sec, (v?.d ?? 0) + 0.8));
  }
  private frame(speaker: Actor, listener: Actor, side: THREE.Vector3) {
    const S = speaker.headWorld(new THREE.Vector3()),
      L = listener.headWorld(new THREE.Vector3()),
      dir = S.clone().sub(L).setY(0).normalize(),
      low = S.y - L.y < -0.3,
      c = L.clone()
        .addScaledVector(dir, low ? 0.22 : -0.8)
        // further out past somebody with a spear, which would stand right in the picture
        .addScaledVector(side, low ? 0.5 : listener.pole ? 1.0 : 0.62)
        .add(new THREE.Vector3(0, low ? -0.16 : 0.1, 0));
    c.y = Math.max(c.y, ground(c.x, c.z) + 0.4);
    const look = S.clone()
        .addScaledVector(side, -0.1)
        .add(new THREE.Vector3(0, -0.09, 0)),
      to = c.clone().lerp(look, 0.06);
    void this.director.shot({ from: c.toArray(), look: look.toArray(), to: to.toArray(), fov: 33, dur: 9, ease: 'out' });
    const k = this.world.key;
    k.position
      .copy(S)
      .addScaledVector(dir, -0.62)
      .addScaledVector(side, 0.72)
      .add(new THREE.Vector3(0, 0.3, 0));
    k.color.setRGB(1, 0.86, 0.7);
    k.distance = 1.9;
    k.intensity = Math.hypot(S.x - CAMP[0], S.z - CAMP[1]) < 5 ? 0.12 : lerp(0.62, 0.15, this.env.dawn);
  }
  async talk(id: Folk) {
    const a = this.cast[id],
      P = this.cast.player,
      T = TALKS[id],
      fl = this.journal.flags,
      f = this.gfx.final.uniforms;
    if (this.state !== 'play') return;
    this.state = 'talk';
    this.ui.bark('', 0);
    this.ui.showCredits(false);
    this.ui.setFocus('');
    this.ui.showHelp(false);
    this.input.release();
    this.talkTo = a;
    this.sound.hush = id === 'boy';
    // stand face to face
    const c = this.control,
      A = a.root.position,
      v = new THREE.Vector3(c.pos.x - A.x, 0, c.pos.z - A.z);
    if (v.lengthSq() < 0.01) v.set(0, 0, 1);
    v.normalize();
    const q = { x: A.x + v.x * 1.65, z: A.z + v.z * 1.65 };
    collide(q, 0.3);
    const x0 = c.pos.x,
      z0 = c.pos.z,
      h0 = P.heading,
      h1 = Math.atan2(A.x - q.x, A.z - q.z),
      r0 = a.root.rotation.y,
      r1 = Math.atan2(q.x - A.x, q.z - A.z),
      turn = (p: number, n: number, k: number) => p + Math.atan2(Math.sin(n - p), Math.cos(n - p)) * k;
    void this.ramp(0.45, (k) => {
      c.pos.set(lerp(x0, q.x, k), 0, lerp(z0, q.z, k));
      P.heading = turn(h0, h1, k);
      if (STANDING.includes(id)) a.root.rotation.y = turn(r0, r1, k);
      f.bars.value = k * 0.62;
    });
    await this.pauseFor(0.3);
    const dir = new THREE.Vector3(A.x - q.x, 0, A.z - q.z).normalize(),
      side = new THREE.Vector3(dir.z, 0, -dir.x);
    /* never on the crook's side */ const say = async (who: Who, text: string) => {
      a.attend(who === 'you');
      this.frame(who === 'you' ? P : a, who === 'you' ? a : P, side);
      await this.speak(who, text);
    };
    const key = 'met_' + id;
    for (const [w, t] of this.over ? T.after : fl[key] ? T.again : T.first) await say(w, t);
    fl[key] = true;
    if (!this.over)
      for (;;) {
        const open = T.choices.filter((o) => (o.keep || !fl[id + o.id]) && (!o.when || o.when(fl)));
        this.frame(a, P, side);
        const o = open[await this.ui.choose(open.map((x) => x.say))];
        await say('you', o.say);
        for (const [w, t] of o.lines) await say(w, t);
        fl[id + o.id] = true;
        if (o.then) this.effect(o.then);
        if (o.end) break;
      }
    else fl['told_' + id] = true;
    a.attend(false);
    this.ui.endTalk();
    this.world.key.intensity = 0;
    this.world.key.distance = 14;
    this.director.clear();
    this.talkTo = null;
    this.sound.hush = false;
    c.yaw = P.heading + Math.PI - 0.25;
    c.pitch = 0.1;
    this.state = 'play';
    this.input.lock();
    void this.ramp(0.4, (k) => {
      f.bars.value = 0.62 * (1 - k);
    });
    if (id === 'woman' && !this.over) {
      const r = a.root.rotation.y;
      void this.ramp(1.5, (k) => {
        a.root.rotation.y = turn(r, 2.4, k);
      });
    }
  }
  private pauseFor(s: number) {
    return new Promise<void>((d) => this.later(s, d));
  }
  private effect(e: string) {
    const fl = this.journal.flags;
    if (e === 'road') {
      this.write('sign', 'road');
    } else if (e === 'lambStart') this.write('lamb', 'start');
    else if (e === 'well') {
      this.write('sign', 'well');
      this.xp(25);
    } else if (e === 'inn') {
      this.write('sign', 'inn');
      this.xp(50);
    } else if (e === 'bread') {
      fl.bread = true;
      this.write('sign', 'cry');
      this.write('bread', 'start', true);
      this.ui.note(UI.got(UI.bread));
      this.sound.play1('pickup', { v: 0.9 });
      this.sound.chime('item');
      this.xp(25);
    } else if (e === 'gate') {
      fl.gate = true;
      this.write('sign', 'gate');
      this.xp(50);
      this.barrier.off = true;
      const a = this.cast.watchman;
      this.walker = { a, to: new THREE.Vector3(GATE[0] - 2.55, 0, GATE[1] + 2.35), ry: 0.5 };
    }
  }
  private takeLamb() {
    const fl = this.journal.flags;
    fl.lamb = true;
    this.things.find((x) => x.id === 'lamb')!.off = true;
    this.cast.player.carrying = true;
    this.ui.note(UI.got(UI.lamb));
    this.write('lamb', 'start', true);
    this.write('lamb', 'found');
    this.xp(75);
    this.sound.play1('pickup', { v: 0.9 });
    this.sound.play1('lamb1', { v: 0.8, wait: 0.25 });
    this.later(1.5, () => {
      if (this.state === 'play') this.mutter('lamb');
    });
  }

  /** the town comes down to see */
  gather() {
    const put = (id: Folk, x: number, z: number, ry: number) => {
      const a = this.cast[id],
        p = stage(x, z);
      a.at(p.x, p.z, ry);
      const c = colliders.find((k: { tag?: string }) => k.tag === id);
      if (c) {
        c.x = p.x;
        c.z = p.z;
      }
    };
    this.walker = null;
    put('watchman', -4.4, 8.6, Math.PI - 0.5);
    put('woman', 2.5, 7.6, Math.PI + 0.3);
    put('innkeeper', 4.4, 6.9, Math.PI + 0.65);
  }
  private async arrive() {
    this.state = 'scene';
    this.ui.hud(false);
    this.ui.setFocus('');
    this.input.release();
    await finale(this);
    this.over = true;
    const fl = this.journal.flags;
    const p = stage(-0.4, 12.6);
    this.control.place(p.x, p.z, 0);
    this.control.pitch = 0.05;
    this.ui.hud(true);
    await this.settle();
    this.write('sign', 'found');
    this.finish('sign', 250);
    if (fl.lamb) {
      this.write('lamb', 'gift', true);
      this.finish('lamb', 100);
    }
    if (fl.bread) {
      this.write('bread', 'gift', true);
      this.finish('bread', 50);
    }
    this.input.lock();
    this.later(5, () => this.ui.showCredits(this.state === 'play'));
    this.later(22, () => {
      this.ui.showCredits(false);
      if (this.state === 'play') this.mutter('dawn', 6);
    });
  }

  // ---- input
  private key(k: string) {
    if (this.paused) {
      if (k === 'Escape') this.unpause();
      return;
    }
    if (this.state === 'talk') {
      if (this.ui.choiceKey(k)) return;
      if (['Space', 'Enter', 'KeyE'].includes(k)) this.advance?.();
      return;
    }
    if (this.state === 'scene') {
      if (['KeyE', 'Enter'].includes(k)) this.advance?.();
      return;
    }
    if (this.state === 'menu') {
      if (k === 'KeyJ' || k === 'Escape') {
        this.ui.close();
        this.state = 'play';
        this.input.lock();
      }
      return;
    }
    if (this.state !== 'play') return;
    if (k === 'KeyE') this.focus?.act();
    else if (k === 'KeyJ') {
      this.state = 'menu';
      this.input.release();
      this.ui.journal(this.journal, () => this.key('KeyJ'));
      this.sound.play1('page', { v: 0.9 });
    } else if (k === 'Escape' || k === 'KeyP') this.pause();
    else if (k === 'KeyH') this.ui.showHelp((this.helpT = this.helpT > 0 ? 0 : 1e9) > 0);
  }
  private click() {
    if (this.state === 'talk' || this.state === 'scene') this.advance?.();
    else if (this.state === 'menu') {
      this.ui.close();
      this.state = 'play';
      this.input.lock();
    } else if (this.state === 'play') this.focus?.act();
  }
  private pause() {
    if (this.paused || this.state === 'title') return;
    this.before = this.state;
    this.paused = true;
    this.pad?.update(false, '');
    this.input.release();
    this.sound.suspend(true);
    this.ui.pause(
      () => this.unpause(),
      () => location.reload(),
    );
  }
  private unpause() {
    this.paused = false;
    this.ui.close();
    this.sound.suspend(false);
    this.state = this.before;
    if (this.state === 'play') this.input.lock();
  }

  // ---- every frame
  private bark(id: keyof typeof BARKS, on: boolean, sec?: number) {
    if (!on || this.barked.has(id) || (this.line?.left() ?? 0) > 0) return; // let him finish the last thought
    this.barked.add(id);
    this.mutter(id, sec);
  }
  private road(p: THREE.Vector3) {
    if (!this.over) {
      const L = this.lamb!.position,
        fl = this.journal.flags;
      this.bark('stream', !fl.lamb && Math.hypot(p.x - L.x, p.z - L.z) < 21);
      this.bark('bridge', p.z < 71 && p.z > 60);
      this.bark('gate', p.z < 14 && p.z > 0);
      this.bark('street', p.z < -20 && p.z > -30);
      this.bark('past', p.z < -86);
      if (p.z < -92 && !this.barked.has('cry')) {
        this.barked.add('cry');
        this.later(4.5, () => this.sound.play1('cry', { v: 0.4, room: 0.5 }));
      }
      this.bark('camels', p.z < -103);
      if (!fl.gate && Math.hypot(p.x - GATE[0], p.z - GATE[1] - 2.4) < 1.6) this.bark('gateBlocked', true);
      if (p.z < MANGER[1] + 6.1 && p.z > MANGER[1] - 4 && Math.abs(p.x - MANGER[0]) < 3.5) void this.arrive();
    }
    if (this.control.blockedEdge && !this.barked.has('edge')) {
      this.bark('edge', true);
      this.later(12, () => this.barked.delete('edge'));
    }
  }
  private seek(p: THREE.Vector3) {
    let best: Thing | null = null,
      bd = 1e9;
    const dir = this.cam.getWorldDirection(new THREE.Vector3()).setY(0).normalize();
    for (const o of this.things) {
      if (o.off || (o.id === 'lamb' && this.over)) continue;
      const a = o.at(),
        dx = a.x - p.x,
        dz = a.z - p.z,
        d = Math.hypot(dx, dz);
      if (d > o.r) continue;
      const s = d - ((dx * dir.x + dz * dir.z) / Math.max(d, 0.1)) * 1.5;
      if (s < bd && (dx * dir.x + dz * dir.z) / Math.max(d, 0.1) > -0.35) {
        bd = s;
        best = o;
      }
    }
    this.focus = best;
    if (best) {
      const v = best.at().project(this.cam);
      this.focusAt.x = clamp(v.x * 0.5 + 0.5, 0.06, 0.94) * innerWidth;
      this.focusAt.y = clamp(0.5 - v.y * 0.5, 0.09, 0.8) * innerHeight;
      this.ui.setFocus(best.id, best.name, best.verb, this.focusAt.x, this.focusAt.y);
    } else this.ui.setFocus('');
  }

  update(real: number) {
    if (this.changing) return;
    if (this.paused) {
      this.gfx.render(this.scene, this.cam, this.t);
      return;
    }
    const dt = Math.min(real, 0.05),
      t = (this.t += dt),
      { cast, control: c, cam, ui, gfx, world, env, sound } = this,
      P = cast.player;
    U.uTime.value = t;
    for (const r of this.ramps.splice(0)) {
      r.t += dt;
      const k = Math.min(1, r.t / r.d);
      r.f(k * k * (3 - 2 * k));
      if (k < 1) this.ramps.push(r);
      else r.done();
    }
    for (const k of this.timers.splice(0))
      if (t >= k.at) k.f();
      else this.timers.push(k);
    c.enabled = this.state === 'play';
    const moving = this.state === 'play' || this.state === 'talk';
    if (moving) c.update(dt);
    else this.input.look();
    if (moving) this.road(P.root.position);
    const look =
      this.state === 'talk'
        ? this.talkTo!.headWorld(new THREE.Vector3())
        : (cast.lookAt ?? (this.focus && this.state === 'play' ? this.focus.at() : null));
    P.animate(dt, P.gaze ?? look);
    cast.update(dt, this.state === 'title' ? null : (cast.lookAt ?? P.headWorld(new THREE.Vector3())), cam.position);
    cast.host.update(dt, t);
    if (this.walker) {
      const w = this.walker,
        p = w.a.root.position,
        dx = w.to.x - p.x,
        dz = w.to.z - p.z,
        d = Math.hypot(dx, dz);
      const turn = (to: number, k: number) => {
        const r = w.a.root.rotation;
        r.y += Math.atan2(Math.sin(to - r.y), Math.cos(to - r.y)) * k;
      };
      if (d > 0.06) {
        const s = Math.min(d, 1.15 * dt);
        p.x += (dx / d) * s;
        p.z += (dz / d) * s;
        p.y = walkHeight(p.x, p.z);
        turn(Math.atan2(dx, dz), 1 - Math.exp(-dt * 6));
        w.a.stride(t * 5.6, Math.min(1, d * 3));
      } else {
        w.a.stride(0, 0);
        turn(w.ry, 1 - Math.exp(-dt * 4));
        if (Math.abs(Math.sin((w.ry - w.a.root.rotation.y) / 2)) < 0.02) this.walker = null;
      }
      const k = colliders.find((q: { tag?: string }) => q.tag === 'watchman');
      if (k) {
        k.x = p.x;
        k.z = p.z;
      }
    }
    if (P.carrying && this.lamb) {
      P.root.updateMatrixWorld(true);
      const l = this.lamb,
        h = P.bonePos('hand_l', new THREE.Vector3()),
        s = P.bonePos('spine_03', new THREE.Vector3());
      l.position.lerpVectors(h, s, 0.28);
      l.position.y -= 0.26;
      l.rotation.set(0.12, P.heading + 1.15, 0.08, 'YXZ');
      l.position.x += Math.sin(P.heading) * 0.16;
      l.position.z += Math.cos(P.heading) * 0.16;
    } else if (this.lamb?.visible && this.state !== 'scene')
      this.lamb.position.y = walkHeight(this.lamb.position.x, this.lamb.position.z);

    if (this.state === 'title') {
      const a = t * 0.012;
      cam.fov = 44;
      cam.updateProjectionMatrix();
      const gy = ground(CAMP[0], CAMP[1]);
      cam.position.set(-3.6 + Math.sin(a) * 1.4, gy + 1.55 + Math.sin(t * 0.2) * 0.05, CAMP[1] + 7.4 + Math.cos(a));
      cam.lookAt(3.0 + Math.sin(a * 2) * 0.3, gy + 2.15, CAMP[1] - 4);
    } else {
      this.director.update(dt, t);
      if (this.state === 'play' || this.state === 'menu') c.camera(dt, t);
    }
    if (this.state === 'play') {
      this.seek(P.root.position);
      if (this.helpT > 0 && (this.helpT -= dt) <= 0) ui.showHelp(false);
    } else {
      this.focus = null;
      ui.setFocus('');
    }
    if (this.state === 'scene' && this.director.active) {
      const on = this.input.held.has('Space');
      this.skipK = clamp(this.skipK + dt * (on ? 1.15 : -2.5));
      ui.skipHint(true, this.skipK);
      if (this.skipK >= 1) {
        this.skipK = 0;
        this.tell(null);
        this.director.skip();
        this.advance?.();
      }
    } else {
      this.skipK = 0;
      ui.skipHint(false);
    }

    this.pad?.update(this.state === 'play', this.focus?.verb ?? '');
    this.unlocked = !TOUCH && this.state === 'play' && !this.input.locked ? this.unlocked + dt : 0;
    ui.showLookHint(this.unlocked > 1.2);

    // light, air, sound
    U.uPlayer.value.copy(P.root.position);
    const f = this.camFocus;
    cam.getWorldDirection(f);
    if (this.state === 'scene' || this.state === 'title') f.multiplyScalar(15).add(cam.position);
    else f.multiplyScalar(13).setY(0).add(P.root.position);
    f.y = ground(f.x, f.z);
    env.update(cam, f);
    gfx.final.uniforms.dawn.value = env.dawn;
    world.update(dt, t, this.state === 'play' || this.state === 'talk' ? P.root.position : f, cam);
    world.fx.beamK.value = 0.55 * (1 - env.dawn * 0.8);
    const L = cam.position,
      e = cam.matrixWorld.elements,
      spot = (x: number, z: number): Spot => {
        const dx = x - L.x,
          dz = z - L.z,
          d = Math.hypot(dx, dz);
        return { d, pan: ((dx * e[0] + dz * e[2]) / Math.max(d, 2.5)) * 0.8 };
      },
      indoors = smooth(9, 4, Math.hypot(L.x - MANGER[0], L.z - MANGER[1]));
    const fd = cast.boy.root.position;
    P.early = sound.late;
    sound.ambient(dt, t, {
      fire: spot(CAMP[0], CAMP[1]),
      water: spot(L.x, streamZ(L.x)),
      flute: this.state === 'title' ? { d: 99, pan: 0 } : spot(fd.x, fd.z),
      town: Math.hypot(L.x - SQUARE[0], L.z - SQUARE[1]),
      dawn: env.dawn,
      indoors,
      hushed: smooth(-84, -112, L.z) * (1 - env.dawn),
    });
    if (this.state !== 'title') {
      const calm = this.state === 'talk' || this.state === 'scene' ? 0.5 : 1;
      for (const [key, x, z] of FLOCKS) sound.animal(dt, key, ['sheep1', 'sheep2', 'sheep3'], spot(x, z), 26, 7, 18, 0.7 * calm);
      const l = this.lamb!;
      // she can be heard before she can be seen
      if (l.visible && !P.carrying) sound.animal(dt, 'lamb', ['lamb1', 'lamb2'], spot(l.position.x, l.position.z), 42, 3.5, 7, 0.9 * calm);
      sound.animal(dt, 'ox', ['ox'], spot(MANGER[0] - 2, MANGER[1] - 2), 14, 16, 34, 0.4 * calm);
      sound.animal(dt, 'camel', ['camel'], spot(MANGER[0] + 11, MANGER[1] + 9.3), 22, 11, 26, 0.6 * calm);
    }
    if (gfx.ultra) this.lens();
    if (LIGHT) gfx.r.shadowMap.needsUpdate = !(this.odd = this.spare && !this.odd);
    gfx.render(this.scene, cam, t);
    this.adapt(real);
  }
  /** Ultra has a real lens: sharp on whoever is filmed, the more so the closer they are. On the road everything is sharp. */
  private lens() {
    const l = this.gfx.ultra!.lens,
      scene = this.state === 'scene' || this.state === 'talk';
    if (this.state === 'title') Object.assign(l, { focus: 8.5, strength: 0.2 });
    else if (scene && this.director.filming) {
      l.focus = this.sharp();
      l.strength = Math.min(1.1, (this.state === 'talk' ? 2.1 : 1.9) / l.focus);
    } else l.strength = 0;
  }
  /** how far the lens is set: at the face nearest the middle of the picture, or else at whatever the camera looks at */
  private sharp() {
    const { cam, cast, director } = this,
      aim = Math.max(0.5, director.target.distanceTo(cam.position)),
      dir = cam.getWorldDirection(this.v1);
    let best = 0.32,
      at = aim;
    for (const a of cast.all) {
      if (!a.root.visible) continue;
      const h = a.headWorld(this.v2).sub(cam.position),
        d = h.length(),
        off = Math.acos(Math.min(1, h.dot(dir) / d)) / ((cam.fov * Math.PI) / 180);
      // somebody far behind or right in front of the lens is not who the scene is about
      if (d < aim * 0.45 || d > aim * 1.9) continue;
      const s = off * 0.6 + Math.abs(Math.log(d / aim)) * 0.35;
      if (off < 0.55 && s < best) {
        best = s;
        at = d;
      }
    }
    return at;
  }
  private v1 = new THREE.Vector3();
  private v2 = new THREE.Vector3();
  /** give up resolution before giving up smoothness */
  private adapt(real: number) {
    if (document.hidden || real > 0.25) return;
    this.slow = lerp(this.slow, real * 1000, 0.03);
    if (this.gfx.ultra) {
      // sixty a second or a little less detail; the screen's own sharpness stays
      const u = this.gfx.ultra;
      if (this.slow > 18 && u.budget > 0.75 && this.t > this.nextAdapt) {
        this.nextAdapt = this.t + 4;
        u.budget *= 0.8;
        this.slow = 14;
      }
      return;
    }
    // a light machine is asked for thirty pictures a second, not sixty
    const [limit, least] = LIGHT ? [36, 0.5] : [23, 0.6];
    if (this.slow > limit && this.gfx.scale > least + 0.02 && this.t > this.nextAdapt) {
      this.nextAdapt = this.t + 4;
      this.gfx.scale = Math.max(least, this.gfx.scale * 0.86);
      this.gfx.resize();
      this.slow = limit - 7;
    } else if (LIGHT && !this.spare && this.slow > limit && this.t > this.nextAdapt) {
      // the picture cannot get any coarser: shorten the grass, and draw shadows every other time
      this.spare = true;
      this.applySettings();
    }
  }
  private nextAdapt = 6;
  private spare = false;
  private chosen = -1;
  private odd = false;
  private unlocked = 0;

  /** Draw everything once behind the loading screen, so nothing hitches when it first appears. */
  warm() {
    const { cast, cam, scene, gfx, world, env } = this,
      hidden = [...cast.all.map((a) => a.root), cast.host.g].filter((o) => !o.visible);
    hidden.forEach((o) => {
      o.visible = true;
    });
    cast.host.items = [{ x: MANGER[0], y: 20, z: MANGER[1], ry: 0 }];
    cast.host.update(0, 0);
    for (const [x, z, tx, tz] of [
      [MANGER[0], MANGER[1] + 13, MANGER[0], MANGER[1]],
      [SQUARE[0], SQUARE[1] + 10, SQUARE[0], SQUARE[1]],
      [CAMP[0] + 4, CAMP[1] + 8, CAMP[0], CAMP[1]],
    ]) {
      cam.position.set(x, ground(x, z) + 2, z);
      cam.lookAt(tx, ground(tx, tz) + 1.4, tz);
      cam.updateMatrixWorld();
      const f = new THREE.Vector3(tx, ground(tx, tz), tz);
      cast.update(0.01, null, cam.position);
      env.update(cam, f);
      world.update(0.01, 0, f, cam);
      gfx.r.shadowMap.needsUpdate = true;
      gfx.render(scene, cam, 0);
    }
    hidden.forEach((o) => {
      o.visible = false;
    });
  }
}
