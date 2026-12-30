// The recordings: what exists, how long each one is, and the sound itself once it has arrived.
import { LIGHT } from '../core/device.ts';
import { url } from '../core/materials.ts';

interface Index {
  /** d: seconds; m: how far the mouth is open, 0 to 9, thirty times a second */
  voice: Record<string, { d: number; m: string }>;
  /** at: [start, length] of each separate hit in the take */
  sfx: Record<string, { d: number; at?: [number, number][] }>;
  /** notes: [start, length, pitch] of each single note in the take */
  music: Record<string, { d: number; notes?: [number, number, number][] }>;
}
type Kind = keyof Index;
/** what the full game plays live, recorded from it for LIGHT (tools/light/songs.mjs), and the take that it was played with */
const SONGS = ['carol', 'pipe'],
  TAKE = 'flute';
const FADE = 0.6; // seconds of overlap that hide the seam of a loop

export class Bank {
  index: Index = { voice: {}, sfx: {}, music: {} };
  private files = new Map<string, Promise<ArrayBuffer>>();
  private bufs = new Map<string, Promise<AudioBuffer>>();

  /** Without the list the game still plays, silently, with subtitles. */
  async open() {
    try {
      this.index = (await (await fetch(url('audio/index.json'))).json()) as Index;
    } catch (e) {
      console.warn('No recorded sound', e);
    }
  }
  has(kind: Kind, id: string) {
    if (LIGHT && kind === 'music') return SONGS.includes(id) || (id !== TAKE && id in this.index.music);
    return id in this.index[kind];
  }
  private file(kind: Kind, id: string) {
    const k = `${kind}/${id}`;
    let f = this.files.get(k);
    if (!f) {
      f = fetch(url(LIGHT && SONGS.includes(id) ? `light/audio/${id}.mp3` : `audio/${k}.mp3`)).then((r) => {
        if (!r.ok) throw new Error(`${k}: ${r.status}`);
        return r.arrayBuffer();
      });
      f.catch(() => this.files.delete(k)); // so the next use tries again
      this.files.set(k, f);
    }
    return f;
  }
  /** Fetches everything in the background, a few files at a time, what is needed first coming first. */
  async prefetch(first: [Kind, string][]) {
    const all = [...first, ...(['sfx', 'voice', 'music'] as const).flatMap((k) => [...Object.keys(this.index[k]), ...(k === 'music' ? SONGS : [])].map((id) => [k, id] as [Kind, string]))],
      next = async () => {
        for (let j = all.shift(); j; j = all.shift()) if (this.has(...j)) await this.file(...j).catch(() => {});
      };
    await Promise.all([next(), next(), next(), next()]);
  }
  /** Spoken lines are decoded anew each time; effects and music stay decoded, except on small machines, where the score is 86 MB too many. */
  async get(ctx: BaseAudioContext, kind: Kind, id: string): Promise<AudioBuffer> {
    const k = `${kind}/${id}`;
    if (kind === 'voice' || (LIGHT && kind === 'music')) return ctx.decodeAudioData((await this.file(kind, id)).slice(0));
    let b = this.bufs.get(k);
    if (!b) {
      b = this.file(kind, id).then((f) => {
        this.files.delete(k);
        return ctx.decodeAudioData(f);
      });
      b.catch(() => this.bufs.delete(k));
      this.bufs.set(k, b);
    }
    return b;
  }
  /** A recording whose end melts into its beginning. */
  async loop(ctx: BaseAudioContext, id: string) {
    const a = await this.get(ctx, 'sfx', id),
      r = a.sampleRate,
      skip = Math.round(r * 0.06), // MP3 leaves a little silence at both ends
      n = Math.round(r * FADE),
      len = a.length - skip * 2 - n,
      out = ctx.createBuffer(a.numberOfChannels, len, r);
    for (let c = 0; c < a.numberOfChannels; c++) {
      const s = a.getChannelData(c),
        d = out.getChannelData(c);
      d.set(s.subarray(skip, skip + len));
      for (let i = 0; i < n; i++) {
        const k = ((i / n) * Math.PI) / 2;
        d[i] = s[skip + i] * Math.sin(k) + s[skip + len + i] * Math.cos(k);
      }
    }
    this.bufs.delete(`sfx/${id}`);
    return out;
  }
}
