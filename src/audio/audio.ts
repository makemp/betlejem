// Everything you hear. People, places, animals and most of the score are recordings (see tools/audio); the lullaby is
// played live, note by note, by a plucked string, a soft choir and a flute cut from a recording.
// A tablet cannot do all of that in time, and a mix that is late crackles: LIGHT plays the lullaby from a recording of itself,
// has a simpler echo, touches the volumes less often and keeps more sound in hand.
import { LIGHT } from '../core/device.ts';
import { clamp } from '../world/layout.ts';
import { Bank } from './bank.ts';
import { clipId, type Speaker } from './clip.ts';
import { smallRoom } from './room.ts';

export type Surface = 'grass' | 'gravel' | 'stone' | 'straw' | 'water';
/** where a sound is, seen from the listener: metres away, and -1 left to 1 right */
export interface Spot {
  d: number;
  pan: number;
}
export interface Voice {
  /** seconds */
  d: number;
  /** how far the mouth is open right now, 0 to 1 */
  mouth: () => number;
  /** seconds still to come */
  left: () => number;
  stop: () => void;
}
type Mode = 'none' | 'road' | 'glory' | 'host' | 'carol';
const LOUD = 1.25; // everything is mixed quietly; this brings it up to a normal level
const LOOPS = ['night', 'wind', 'stream', 'fire', 'town', 'stable', 'dawn'] as const;
/** `pipe` is the boy's flute, recorded for LIGHT */
type Loop = (typeof LOOPS)[number] | 'pipe';
const PIPE = [0.2, 37.96]; // seconds: it starts over from the first when it reaches the second
/** the recorded pieces: loudness, seconds to fade in, seconds of quiet before one starts over */
const SCORE: Partial<Record<Mode, { v: number; in: number; rest: number; loop?: [number, number] }>> = {
  road: { v: 0.36, in: 2.5, rest: 24 },
  glory: { v: 0.62, in: 0.02, rest: 1e9 },
  host: { v: 0.8, in: 0.25, rest: 1e9 },
  // four rounds of the lullaby after a quiet first one
  ...(LIGHT ? { carol: { v: 1, in: 0.05, rest: 1, loop: [19.2, 96] as [number, number] } } : {}),
};
const mtof = (m: number) => 440 * 2 ** ((m - 69) / 12);
const P: Record<string, number> = { D: 62, E: 64, F: 66, G: 67, A: 69, B: 71, c: 73, d: 74 };
const SPEECH = 0.85,
  ECHO = 0.55,
  WORLD = 0.6;
/** "Lulajże Jezuniu" in eighth notes, D major, 3/4. */
const TUNE: [string, number][][] = [
  'F2 F1 E1 F2|G2 G2 F2|E2 E2 F1 G1|B2 A4|F2 F1 E1 F2|G2 G2 F2|E2 A3 G1|G2 F4',
  'A2 A2 d1 c1|B2 B1 A1 B1 A1|G2 G2 B2|B2 A4|F2 F1 E1 F2|G2 G2 F2|E2 A3 G1|G2 F4',
].map((s) => s.split('|').flatMap((bar) => bar.split(' ').map((n) => [n[0], +n.slice(1)] as [string, number])));
const D = [50, 57, 62, 66],
  G = [43, 55, 59, 67],
  A7 = [45, 57, 61, 67],
  Em = [40, 55, 59, 64],
  A = [45, 57, 61, 64],
  Bm = [47, 54, 62, 66];
const CHORDS = [
  [D, G, A, D, D, G, A7, D],
  [D, G, Em, A, Bm, Em, A7, D],
];

export class Sound {
  ctx: AudioContext;
  master: GainNode;
  readonly bank = new Bank();
  private wet: GainNode;
  /** the world around you; it steps back while somebody speaks */
  private dry: GainNode;
  private music: GainNode;
  private duck: GainNode;
  /** instruments played live, and how much the room answers them */
  private live: GainNode;
  private echo: GainNode;
  private speech: GainNode;
  private vol = { all: 0.8, voices: 1, music: 1 };
  private loops: Partial<Record<Loop, { s: AudioBufferSourceNode; g: GainNode; p: StereoPannerNode | null; v: number; pan: number; at: number; on: boolean }>> = {};
  private timer = 0;
  private next: Record<string, number> = {};
  private mode: Mode = 'none';
  private piece: { mode: Mode; g: GainNode; src: AudioBufferSourceNode | null } | null = null;
  private again = 0;
  private roadK = 1;
  private beat = 0;
  private at = 0;
  private flute = 0;
  private fluteAt = 0;
  private fluteI = 0;
  private fluteSec = 0;
  private fluteTake: AudioBuffer | null = null;
  private speaking: Voice | null = null;
  private lastStep = 0;
  /** hold the boy's flute while he talks */
  hush = false;

  start() {
    if (this.ctx) {
      void this.ctx.resume();
      return;
    }
    const c = (this.ctx = new AudioContext({ latencyHint: LIGHT ? 0.08 : 'interactive' })),
      gain = (v: number) => {
        const g = c.createGain();
        g.gain.value = v;
        return g;
      },
      comp = c.createDynamicsCompressor(),
      lim = c.createDynamicsCompressor();
    comp.threshold.value = -12;
    comp.ratio.value = 3;
    comp.release.value = 0.3;
    lim.threshold.value = -4;
    lim.knee.value = 2;
    lim.ratio.value = 20;
    lim.attack.value = 0.002;
    lim.release.value = 0.12;
    this.master = gain(this.vol.all * LOUD);
    this.master.connect(comp).connect(lim).connect(c.destination);
    this.wet = gain(1.5);
    const [into, out] = LIGHT ? smallRoom(c) : this.bigRoom();
    this.wet.connect(into);
    out.connect(this.master);
    this.dry = gain(WORLD);
    this.dry.connect(this.master);
    this.speech = gain(this.vol.voices * SPEECH);
    this.speech.connect(this.master);
    this.music = gain(this.vol.music);
    this.duck = gain(1);
    this.music.connect(this.duck).connect(this.master);
    this.live = gain(0.7);
    this.live.connect(this.music);
    this.echo = gain(ECHO * this.vol.music);
    this.live.connect(this.echo).connect(this.wet);
    for (const id of LOOPS) void this.startLoop(id);
    if (LIGHT) void this.startLoop('pipe');
    for (const id of Object.keys(this.bank.index.sfx)) if (!(LOOPS as readonly string[]).includes(id)) void this.load(id);
    if (!LIGHT)
      this.bank.get(c, 'music', 'flute').then(
        (b) => (this.fluteTake = b),
        () => {},
      );
    this.timer = window.setInterval(() => this.schedule(), 60);
  }
  private bigRoom(): [AudioNode, AudioNode] {
    const c = this.ctx,
      ir = c.createBuffer(2, c.sampleRate * 3.4, c.sampleRate);
    for (let ch = 0; ch < 2; ch++) {
      const d = ir.getChannelData(ch);
      let lp = 0;
      for (let i = 0; i < d.length; i++) {
        const t = i / d.length,
          k = 0.55 * (1 - t) + 0.06;
        lp += k * (Math.random() * 2 - 1 - lp);
        d[i] = lp * (1 - t) ** 2.6 * Math.min(1, i / 500);
      }
    }
    const conv = c.createConvolver();
    conv.buffer = ir;
    return [conv, conv];
  }
  mix(all: number, voices: number, music: number) {
    this.vol = { all, voices, music };
    if (!this.ctx) return;
    this.ramp(this.master.gain, all * LOUD, 0.1);
    this.ramp(this.speech.gain, voices * SPEECH, 0.1);
    this.ramp(this.music.gain, music, 0.1);
    this.ramp(this.echo.gain, music * ECHO * (this.speaking ? 0.45 : 1), 0.1);
  }
  private top = -1e9;
  /** The sound clock, running evenly. LIGHT works its sound out in larger helpings and `currentTime` jumps from one to the
      next: footsteps would start unevenly and lips would jerk. So it is the computer's clock, set by the latest of those jumps. */
  private clock() {
    const c = this.ctx,
      now = performance.now() / 1000,
      gap = c.currentTime - now;
    if (!LIGHT) return c.currentTime;
    // the two may drift apart a little; a large step back means the sound was paused
    this.top = gap < this.top - 0.25 ? gap : Math.max(gap, this.top - 2e-6);
    return now + this.top;
  }
  /** the moment that is coming out of the speaker right now */
  private heard() {
    return this.clock() - (this.ctx.outputLatency || 0) - (LIGHT ? this.ctx.baseLatency : 0);
  }
  /** seconds from asking for a sound to hearing it, where that is long enough to matter */
  get late() {
    return LIGHT && this.ctx ? Math.min(0.3, this.ctx.baseLatency + (this.ctx.outputLatency || 0)) : 0;
  }
  private strain = { at: 0, n: 0, bad: 0 };
  /** The last resort: if the sound still comes too late to the speaker, which is a crackle, go without the echo. */
  private relieve() {
    const c = this.ctx as AudioContext & { playbackStats?: { underrunEvents: number } },
      s = this.strain,
      n = c.playbackStats?.underrunEvents;
    if (n === undefined || c.currentTime < s.at) return;
    // the first seconds, with everything still being unpacked, do not count
    s.bad = s.at && n - s.n > 2 ? s.bad + 1 : 0;
    s.n = n;
    s.at = c.currentTime + 4;
    if (s.bad < 2) return;
    s.at = 1e9;
    this.ramp(this.wet.gain, 0, 0.1);
    window.setTimeout(() => this.wet.disconnect(), 800);
  }
  suspend(on: boolean) {
    if (this.ctx) void (on ? this.ctx.suspend() : this.ctx.resume());
  }
  private ramp(p: AudioParam, v: number, tc: number) {
    p.setTargetAtTime(v, this.ctx.currentTime, tc);
  }

  // ---- places
  private async startLoop(id: Loop) {
    try {
      const c = this.ctx,
        s = c.createBufferSource(),
        g = c.createGain(),
        // only the brook and the fire are ever to one side
        p = LIGHT && id !== 'stream' && id !== 'fire' ? null : c.createStereoPanner();
      s.buffer = await (id === 'pipe' ? this.bank.get(c, 'music', id) : this.bank.loop(c, id));
      s.loop = true;
      if (id === 'pipe') [s.loopStart, s.loopEnd] = PIPE;
      g.gain.value = 0;
      if (LIGHT) {
        g.gain.automationRate = 'k-rate';
        if (p) p.pan.automationRate = 'k-rate';
      }
      s.connect(g);
      (p ? g.connect(p) : g).connect(this.dry);
      s.start(0, id === 'pipe' ? 0 : Math.random() * s.buffer.duration);
      this.loops[id] = { s, g, p, v: 0, pan: 0, at: 0, on: true };
    } catch {
      /* that place stays quiet */
    }
  }
  private set(id: Loop, v: number, pan = 0) {
    const l = this.loops[id];
    if (!l) return;
    if (LIGHT) {
      const now = this.ctx.currentTime;
      // rest a place that has been silent for a while, wake it when it is needed
      if (l.on !== (v > 0.002 || l.v > 0.002 || now - l.at < 4)) {
        l.on = !l.on;
        if (l.on) l.s.connect(l.g);
        else l.s.disconnect();
      }
      // and leave the volume alone until the change could be heard
      if (Math.abs(v - l.v) > 0.015 + l.v * 0.05 || (v <= 0.002 && l.v > 0.002)) {
        l.v = v;
        l.at = now;
        this.ramp(l.g.gain, v, 0.4);
      }
      if (l.p && Math.abs(pan - l.pan) > 0.04) this.ramp(l.p.pan, (l.pan = pan), 0.2);
      return;
    }
    this.ramp(l.g.gain, v, 0.4);
    this.ramp(l.p!.pan, pan, 0.2);
  }
  private every(k: string, lo: number, hi: number, dt: number) {
    this.next[k] = (this.next[k] ?? lo * Math.random()) - dt;
    if (this.next[k] > 0) return false;
    this.next[k] = lo + Math.random() * (hi - lo);
    return true;
  }
  /** dawn, indoors and hushed run from 0 to 1; town is metres to the square */
  ambient(
    dt: number,
    t: number,
    s: { fire: Spot; water: Spot; flute: Spot; town: number; dawn: number; indoors: number; hushed: number },
  ) {
    if (!this.ctx || this.ctx.state !== 'running') return;
    this.clock();
    if (LIGHT) this.relieve();
    const k = 1 - s.hushed,
      out = 1 - s.indoors * 0.75,
      gust = 0.55 + 0.45 * Math.sin(t * 0.23) * Math.sin(t * 0.11 + 1),
      town = clamp(1.25 - s.town / 46);
    this.set('night', 0.5 * (1 - s.dawn) * out * (0.35 + 0.65 * k) * (1 - town * 0.7));
    this.set('wind', (0.2 + 0.4 * gust) * out * (0.35 + 0.65 * k));
    this.set('stream', clamp(1 - s.water.d / 26) ** 2 * 0.9, s.water.pan);
    this.set('fire', clamp(1 - s.fire.d / 15) ** 2 * 0.9, s.fire.pan);
    this.set('town', town * 0.8 * (1 - s.dawn) * out);
    this.set('stable', s.indoors * 0.7);
    this.set('dawn', s.dawn * 0.6 * (1 - s.indoors * 0.5));
    if (s.dawn < 0.4 && this.every('owl', 35, 90, dt)) this.play1('owl', { v: 0.5 * out * k, pan: Math.random() * 1.6 - 0.8, room: 0.5 });
    if (town > 0.3 && s.dawn < 0.4 && this.every('dog', 25, 70, dt)) this.play1('dog', { v: 0.6 * town * out, pan: -0.6, room: 0.4 });
    this.flute = clamp(1 - (s.flute.d - 2) / 30) ** 2;
    if (LIGHT) this.set('pipe', this.piping ? this.flute : 0);
    const road = 1 - clamp(this.flute * 2.2) * 0.92;
    if (Math.abs(road - this.roadK) > 0.01) {
      this.roadK = road;
      if (this.piece?.mode === 'road') this.ramp(this.piece.g.gain, SCORE.road!.v * road, 1);
    }
  }
  /** An animal that speaks up now and then, if it is near enough to hear. */
  animal(dt: number, key: string, takes: string[], s: Spot, range: number, lo: number, hi: number, v = 1) {
    if (!this.ctx) return;
    const k = clamp(1 - s.d / range) ** 1.5;
    if (k > 0.03 && this.every(key, lo, hi, dt))
      this.play1(takes[(Math.random() * takes.length) | 0], { v: v * k, pan: s.pan, room: 0.15, rate: 0.94 + Math.random() * 0.12 });
  }

  // ---- single sounds
  private ready = new Map<string, AudioBuffer>();
  private async load(id: string) {
    try {
      this.ready.set(id, await this.bank.get(this.ctx, 'sfx', id));
    } catch {
      /* it stays quiet */
    }
  }
  /** Plays an effect once, now or not at all: a late footstep is worse than none. */
  play1(id: string, o: { v?: number; pan?: number; room?: number; rate?: number; from?: number; len?: number; wait?: number } = {}) {
    const b = this.ready.get(id),
      c = this.ctx;
    if (!b || !c) return;
    const t = this.clock() + (o.wait ?? 0),
      s = c.createBufferSource(),
      g = c.createGain(),
      p = c.createStereoPanner(),
      rate = o.rate ?? 1,
      len = (o.len ?? b.duration - (o.from ?? 0)) / rate;
    s.buffer = b;
    s.playbackRate.value = rate;
    g.gain.setValueAtTime(o.v ?? 1, t);
    g.gain.setValueAtTime(o.v ?? 1, t + Math.max(0, len - 0.04));
    g.gain.linearRampToValueAtTime(0, t + len);
    p.pan.value = clamp(o.pan ?? 0, -1, 1);
    s.connect(g).connect(p).connect(this.dry);
    if (o.room) {
      const w = c.createGain();
      w.gain.value = o.room;
      p.connect(w).connect(this.wet);
    }
    s.start(t, o.from ?? 0, len * rate);
  }
  step(on: Surface, run = 0) {
    const at = this.bank.index.sfx['step_' + on]?.at;
    if (!at?.length) return;
    this.lastStep = (this.lastStep + 1 + ((Math.random() * (at.length - 1)) | 0)) % at.length;
    const [from, len] = at[this.lastStep];
    this.play1('step_' + on, { from, len, v: (on === 'water' ? 0.6 : 0.7) + run * 0.35, rate: 0.94 + Math.random() * 0.12, room: on === 'stone' ? 0.1 : 0 });
  }
  chime(kind: 'entry' | 'done' | 'item') {
    if (!this.ctx) return;
    const n = { entry: [62, 69], done: [62, 66, 69, 74], item: [69, 74] }[kind];
    n.forEach((m, i) => this.pluck(m, this.ctx.currentTime + 0.02 + i * 0.11, 0.3));
    if (kind === 'entry') this.play1('page', { v: 0.8 });
  }

  // ---- people
  /** How long a line was spoken for, or 0 if it has not been recorded. */
  length(who: Speaker, text: string) {
    return this.bank.index.voice[clipId(who, text)]?.d ?? 0;
  }
  /** One voice at a time: a new line cuts off the last. `room` is how much the walls answer. */
  say(who: Speaker, text: string, room = 0.05): Voice | null {
    this.speaking?.stop();
    const c = this.ctx,
      id = clipId(who, text),
      info = this.bank.index.voice[id];
    if (!c || !info) return null;
    let src: AudioBufferSourceNode | null = null,
      t0 = 0,
      over = false;
    const g = c.createGain(),
      w = c.createGain(),
      asked = c.currentTime;
    w.gain.value = room;
    g.connect(this.speech);
    g.connect(w).connect(this.wet);
    const end = () => {
        over = true;
        if (this.speaking !== v) return;
        this.speaking = null;
        this.quieten(false);
      },
      v: Voice = {
        d: info.d,
        mouth: () => {
          const f = (this.heard() - t0) * 30,
            i = Math.floor(f);
          if (!src || over || i < 0) return 0;
          const a = +(info.m[i] ?? 0),
            b = +(info.m[i + 1] ?? 0);
          return (a + (b - a) * (f - i)) / 9;
        },
        // a line that has not arrived within three seconds is given up
        left: () => (over || c.state !== 'running' ? 0 : src ? t0 + info.d - c.currentTime : c.currentTime - asked > 3 ? 0 : info.d),
        stop: () => {
          if (over) return;
          g.gain.setTargetAtTime(0, c.currentTime, 0.03);
          src?.stop(c.currentTime + 0.2);
          end();
        },
      };
    this.speaking = v;
    this.quieten(true);
    this.bank.get(c, 'voice', id).then((b) => {
      if (over) return;
      src = c.createBufferSource();
      src.buffer = b;
      src.connect(g);
      src.onended = end;
      t0 = c.currentTime;
      src.start();
    }, end);
    return v;
  }
  private quieten(on: boolean) {
    this.ramp(this.dry.gain, WORLD * (on ? 0.6 : 1), on ? 0.12 : 0.5);
    this.ramp(this.duck.gain, on ? 0.45 : 1, on ? 0.15 : 0.7);
    this.ramp(this.echo.gain, ECHO * this.vol.music * (on ? 0.45 : 1), on ? 0.15 : 0.7);
  }

  // ---- instruments
  private pl = new Map<number, AudioBuffer>();
  private pluck(m: number, t: number, v: number) {
    let b = this.pl.get(m);
    const c = this.ctx;
    if (!b) {
      const f = mtof(m),
        N = Math.round(c.sampleRate / f),
        L = Math.floor(c.sampleRate * 3.2);
      b = c.createBuffer(1, L, c.sampleRate);
      const d = b.getChannelData(0),
        r = new Float32Array(N);
      let l = 0;
      for (let i = 0; i < N; i++) {
        l += 0.5 * (Math.random() * 2 - 1 - l);
        r[i] = l;
      }
      for (let i = 0, j = 0; i < L; i++) {
        d[i] = r[j];
        const k = (j + 1) % N;
        r[j] = 0.4985 * (r[j] + r[k]);
        j = k;
      }
      let mx = 0;
      for (const x of d) mx = Math.max(mx, Math.abs(x));
      for (let i = 0; i < L; i++) d[i] /= mx;
      this.pl.set(m, b);
    }
    const s = c.createBufferSource(),
      g = c.createGain(),
      p = c.createStereoPanner();
    s.buffer = b;
    g.gain.setValueAtTime(v, t);
    g.gain.setTargetAtTime(0, t + 2, 0.4);
    p.pan.value = (m - 62) / 40;
    s.connect(g).connect(p).connect(this.live);
    s.start(t);
  }
  /** The nearest recorded note that lasts long enough, bent to the pitch asked for. */
  private pipe(m: number, t: number, d: number, v: number, out: AudioNode = this.live) {
    const b = this.fluteTake,
      notes = this.bank.index.music.flute?.notes;
    if (!b || !notes) return;
    let best = notes[0],
      cost = 1e9;
    for (const n of notes) {
      const up = m - n[2],
        k = Math.abs(up) + Math.max(0, d - n[1] / 2 ** (up / 12)) * 40;
      if (k < cost) {
        cost = k;
        best = n;
      }
    }
    const c = this.ctx,
      rate = 2 ** ((m - best[2]) / 12),
      len = Math.min(d, best[1] / rate),
      s = c.createBufferSource(),
      g = c.createGain();
    s.buffer = b;
    s.playbackRate.value = rate;
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(v, t + 0.05);
    g.gain.setValueAtTime(v, t + len * 0.85);
    g.gain.linearRampToValueAtTime(0, t + len + 0.05);
    s.connect(g).connect(out);
    s.start(t, best[0], (len + 0.06) * rate);
  }
  private choir(notes: number[], t: number, d: number, v: number) {
    v *= 3.7;
    const c = this.ctx,
      g = c.createGain(),
      pre = c.createGain();
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(v, t + 0.55);
    g.gain.setValueAtTime(v, t + d * 0.85);
    g.gain.linearRampToValueAtTime(0, t + d + 0.9);
    for (const [f, q, a] of [
      [620, 5, 1],
      [1080, 7, 0.55],
      [2650, 9, 0.16],
      [3300, 9, 0.08],
    ]) {
      const b = c.createBiquadFilter(),
        bg = c.createGain();
      b.type = 'bandpass';
      b.frequency.value = f;
      b.Q.value = q;
      bg.gain.value = a;
      pre.connect(b).connect(bg).connect(g);
    }
    const lp = c.createBiquadFilter();
    lp.frequency.value = 420;
    const lg = c.createGain();
    lg.gain.value = 0.3;
    pre.connect(lp).connect(lg).connect(g);
    for (const m of notes)
      for (const dt of [-7, 0, 8]) {
        const o = c.createOscillator();
        o.type = 'sawtooth';
        o.frequency.value = mtof(m);
        o.detune.value = dt + (Math.random() - 0.5) * 5;
        const l = c.createOscillator(),
          lgn = c.createGain();
        l.frequency.value = 4.6 + Math.random();
        lgn.gain.value = 9;
        l.connect(lgn).connect(o.detune);
        const og = c.createGain();
        og.gain.value = 0.17;
        o.connect(og).connect(pre);
        o.start(t);
        l.start(t);
        o.stop(t + d + 1);
        l.stop(t + d + 1);
      }
    g.connect(this.live);
  }

  // ---- score
  play(mode: Mode) {
    if (this.mode === mode) return;
    this.mode = mode;
    this.beat = 0;
    this.again = 0;
    if (!this.ctx) return;
    this.at = this.ctx.currentTime + 0.15;
    this.endPiece(mode === 'none' ? 1 : 0.8);
    if (SCORE[mode]) void this.startPiece(mode);
  }
  private endPiece(tc: number) {
    const p = this.piece;
    this.piece = null;
    if (!p) return;
    p.g.gain.cancelScheduledValues(this.ctx.currentTime);
    this.ramp(p.g.gain, 0, tc);
    p.src?.stop(this.ctx.currentTime + tc * 7);
  }
  private async startPiece(mode: Mode) {
    const c = this.ctx,
      o = SCORE[mode]!,
      p: Sound['piece'] = { mode, g: c.createGain(), src: null };
    this.piece = p;
    p.g.gain.value = 0;
    p.g.connect(this.music);
    try {
      const b = await this.bank.get(c, 'music', mode);
      if (this.piece !== p) return;
      p.src = c.createBufferSource();
      p.src.buffer = b;
      if (o.loop) {
        p.src.loop = true;
        [p.src.loopStart, p.src.loopEnd] = o.loop;
      }
      p.src.connect(p.g);
      p.src.onended = () => {
        if (this.piece !== p) return;
        this.piece = null;
        this.again = c.currentTime + o.rest;
      };
      p.src.start();
      this.ramp(p.g.gain, o.v * (mode === 'road' ? this.roadK : 1), o.in / 3);
    } catch {
      this.again = c.currentTime + 20;
      if (this.piece === p) this.piece = null;
    }
  }
  /** the boy only plays when there is no story to listen to */
  private get piping() {
    return !this.hush && (this.mode === 'road' || this.mode === 'none');
  }
  private schedule() {
    const c = this.ctx;
    if (c.state !== 'running') return;
    const now = c.currentTime,
      ahead = now + 0.25;
    if (this.at < now - 1) this.at = now + 0.1;
    if (this.fluteAt < now - 1) this.fluteAt = now + 0.3;
    // the boy by the fire
    while (!LIGHT && this.fluteAt < ahead) {
      const s = TUNE[this.fluteSec % 2],
        [n, l] = s[this.fluteI],
        d = l * 0.36;
      if (this.flute > 0.01 && this.piping) {
        const g = c.createGain(),
          w = c.createGain();
        g.connect(this.dry);
        w.gain.value = 0.5;
        g.connect(w).connect(this.wet);
        this.pipe(P[n], this.fluteAt, d * 0.96, 0.4 * this.flute, g);
      }
      this.fluteAt += d;
      if (++this.fluteI >= s.length) {
        this.fluteI = 0;
        this.fluteSec++;
        this.fluteAt += 1.6;
      }
    }
    if (SCORE[this.mode] && !this.piece && this.again && now > this.again) {
      this.again = 0;
      void this.startPiece(this.mode);
    }
    if (this.mode !== 'carol' || LIGHT) return;
    const e = 0.4; // seconds per eighth
    while (this.at < ahead) {
      const b = this.beat++,
        bar = Math.floor(b / 6),
        q = b % 6,
        sec = Math.floor(bar / 8),
        ch = CHORDS[sec % 2][bar % 8],
        t = this.at;
      this.at += e;
      if (q === 0) {
        this.choir(sec < 1 ? [ch[1], ch[2]] : ch, t, e * 5.2, sec < 1 ? 0.02 : 0.04);
        this.pluck(ch[0], t, 0.19);
      } else this.pluck(ch[1 + (q % 3)] + (q > 3 ? 12 : 0), t + Math.random() * 0.012, 0.12);
      if (q === 0 && bar % 8 === 0) {
        let x = t;
        for (const [n, l] of TUNE[sec % 2]) {
          this.pluck(P[n] + 12, x, 0.16);
          if (sec % 4 >= 1) this.pipe(P[n], x, l * e * 0.96, 0.34);
          x += l * e;
        }
      }
    }
  }
  dispose() {
    clearInterval(this.timer);
    void this.ctx?.close();
  }
}
