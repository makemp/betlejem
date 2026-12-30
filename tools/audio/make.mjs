// Records every voice, sound effect and piece of music with ElevenLabs.
//   npm run audio                 make whatever is missing
//   npm run audio voice elder     only these: a kind (voice, sfx, music), a speaker, or the name of a sound
//   npm run audio -- --redo boy   throw the old takes away and record them again (this costs credits again)
//   npm run audio -- --list       show what would be recorded, and record nothing
// Needs ELEVENLABS_KEY in .env, and ffmpeg. Raw takes are kept in .audio-cache, so nothing is ever paid for twice.
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { clipId, reader } from '../../src/audio/clip.ts';
import { BARKS, FINALE, TALKS, VERSES } from '../../src/game/text.ts';
import { DIRECTION, VOICES } from './voices.mjs';
import { MUSIC, SFX } from './sounds.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..'),
  CACHE = path.join(ROOT, '.audio-cache'),
  OUT = path.join(ROOT, 'public/assets/audio'),
  args = process.argv.slice(2),
  redo = args.includes('--redo'),
  list = args.includes('--list'),
  want = args.filter((a) => !a.startsWith('--'));
const key = () => {
  const f = path.join(ROOT, '.env'),
    m = fs.existsSync(f) && fs.readFileSync(f, 'utf8').match(/^\s*(?:export\s+)?ELEVENLABS_KEY\s*=\s*["']?([^"'\s]+)/m),
    k = process.env.ELEVENLABS_KEY || (m && m[1]);
  if (!k) throw new Error('Put ELEVENLABS_KEY=… into .env first.');
  return k;
};
const mkdir = (d) => fs.mkdirSync(d, { recursive: true });

// ---- what there is to record
const jobs = [];
const line = (who, text) => {
  const v = VOICES[who],
    id = clipId(who, text);
  if (jobs.some((j) => j.id === id)) return;
  const bare = text.replace(/[“”]/g, '');
  jobs.push({
    kind: 'voice',
    group: who,
    id,
    text,
    url: `/v1/text-to-speech/${v.id}?output_format=mp3_44100_128`,
    body: {
      text: DIRECTION[text] ?? `[${v.mood}] ${bare}`,
      model_id: 'eleven_v4',
      voice_settings: { stability: v.stability, similarity_boost: 0.75 },
    },
  });
};
for (const t of Object.values(TALKS)) {
  for (const [w, s] of [...t.first, ...t.again, ...t.after]) line(w, s);
  for (const c of t.choices) {
    line('you', c.say);
    for (const [w, s] of c.lines) line(w, s);
  }
}
for (const s of Object.values(BARKS)) line('you', s);
for (const l of Object.values(FINALE)) for (const [w, s] of l) line(w, s);
for (const [k, v] of Object.entries(VERSES)) if (k !== 'host') line(reader(v.text), v.text); // the host sings
const stale = Object.keys(DIRECTION).filter((t) => !jobs.some((j) => j.text === t));
if (stale.length) console.warn('Directions for lines that are no longer in text.ts:\n  ' + stale.join('\n  '));
for (const [id, s] of Object.entries(SFX))
  jobs.push({
    kind: 'sfx',
    group: id,
    id,
    out: s,
    url: '/v1/sound-generation?output_format=mp3_44100_128',
    body: {
      text: s.prompt,
      model_id: 'eleven_text_to_sound_v3',
      duration_seconds: s.sec,
      loop: !!s.loop,
      prompt_influence: s.strict ?? 0.45,
    },
  });
for (const [id, s] of Object.entries(MUSIC))
  jobs.push({
    kind: 'music',
    group: id,
    id,
    out: s,
    url: '/v1/music?output_format=mp3_48000_192',
    body: s.plan
      ? { composition_plan: { chunks: s.plan }, model_id: 'music_v2_5' }
      : { prompt: s.prompt, music_length_ms: s.sec * 1000, model_id: 'music_v2_5', force_instrumental: !s.sung },
  });

// ---- recording
const raw = (j) => path.join(CACHE, j.kind, `${j.id}.mp3`),
  stamp = (j) => createHash('sha1').update(j.url.split('?')[0] + JSON.stringify(j.body)).digest('hex'),
  sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let cost = 0;
async function record(j, K) {
  for (let n = 0; ; n++) {
    const r = await fetch('https://api.elevenlabs.io' + j.url, {
      method: 'POST',
      headers: { 'xi-api-key': K, 'Content-Type': 'application/json' },
      body: JSON.stringify(j.body),
    });
    if (r.ok) {
      cost += +(r.headers.get('character-cost') ?? 0);
      mkdir(path.dirname(raw(j)));
      fs.writeFileSync(raw(j), Buffer.from(await r.arrayBuffer()));
      fs.writeFileSync(raw(j) + '.txt', stamp(j));
      return;
    }
    const why = (await r.text()).slice(0, 400);
    if ((r.status === 409 || r.status === 429 || r.status >= 500) && n < 6) await sleep(1500 * 2 ** n);
    else throw new Error(`${j.id}: ${r.status} ${why}`);
  }
}

// ---- finishing: trim, level, compress, and measure how far the mouth opens
const ff = (...a) => {
  const r = spawnSync('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-y', ...a], { maxBuffer: 1 << 28 });
  if (r.status !== 0) throw new Error('ffmpeg: ' + (r.stderr || r.error));
  return r.stdout;
};
const pcm = (f, rate = 16000) => {
  const b = ff('-i', f, '-ac', '1', '-ar', String(rate), '-f', 'f32le', '-');
  return new Float32Array(b.buffer.slice(b.byteOffset, b.byteOffset + (b.length & ~3)));
};
const quiet = (keep, end, peak = 0) => {
  const t = `start_periods=1:start_threshold=${(peak - 46).toFixed(1)}dB:start_silence=`;
  return `silenceremove=${t}${keep},areverse,silenceremove=${t}${end},areverse`;
};
const peak = (f) => 20 * Math.log10(pcm(f, 44100).reduce((m, v) => Math.max(m, Math.abs(v)), 1e-4));
/** One-pass gain to a target loudness, with a true-peak ceiling; keeps the performance's own dynamics. */
const level = (f, target, chain) => {
  const r = spawnSync('ffmpeg', ['-hide_banner', '-i', f, '-af', (chain ? chain + ',' : '') + 'ebur128=peak=true', '-f', 'null', '-'], { encoding: 'utf8' }),
    t = r.stderr.slice(r.stderr.lastIndexOf('Summary:')),
    I = +(t.match(/I:\s+(-?[\d.]+)/)?.[1] ?? -70),
    pk = +(t.match(/Peak:\s+(-?[\d.]+)/)?.[1] ?? 0);
  return I < -65 ? Math.min(24, -3 - pk) : Math.min(target - I, target > -30 ? 20 : 0, 30);
};
const finish = {
  voice(j, f) {
    const c = `highpass=f=70,${quiet(0.03, 0.12, peak(raw(j)))}`;
    ff('-i', raw(j), '-af', `${c},volume=${level(raw(j), -19, c).toFixed(2)}dB,alimiter=limit=.84:level=false`, '-ac', '1', '-b:a', '80k', f);
    const s = pcm(f),
      w = 16000 / 30,
      e = Array.from({ length: Math.ceil(s.length / w) }, (_, i) => {
        let q = 0;
        const a = s.subarray(Math.floor(i * w), Math.floor((i + 1) * w));
        for (const v of a) q += v * v;
        return Math.sqrt(q / Math.max(a.length, 1));
      }),
      top = [...e].sort((a, b) => a - b)[Math.floor(e.length * 0.95)] || 1;
    return { d: +(s.length / 16000).toFixed(2), m: e.map((v) => Math.min(9, Math.round((v / top) ** 0.7 * 9))).join('') };
  },
  sfx(j, f) {
    const o = j.out,
      c = [`highpass=f=${o.low ?? 30}`, ...(o.loop ? [] : [quiet(0.005, 0.2, peak(raw(j)))])].join(',');
    ff('-i', raw(j), '-af', `${c},volume=${level(raw(j), o.level ?? -20, c).toFixed(2)}dB,alimiter=limit=.84:level=false`, '-ac', o.wide ? '2' : '1', '-b:a', o.wide ? '112k' : '80k', f);
    const s = pcm(f);
    return { d: +(s.length / 16000).toFixed(2), ...(o.cut ? { at: hits(s, o.cut) } : {}) };
  },
  music(j, f) {
    ff('-i', raw(j), '-af', `volume=${level(raw(j), j.out.level ?? -18).toFixed(2)}dB,alimiter=limit=.84:level=false`, '-b:a', '144k', f);
    const s = pcm(f);
    return { d: +(s.length / 16000).toFixed(2), ...(j.out.notes ? { notes: tones(s) } : {}) };
  },
};
/** Finds the separate hits in one recording (footsteps, wingbeats): where each starts and how long it rings. */
function hits(s, n) {
  const w = 160,
    e = Array.from({ length: Math.floor(s.length / w) }, (_, i) => {
      let q = 0;
      for (let k = 0; k < w; k++) q += s[i * w + k] ** 2;
      return Math.sqrt(q / w);
    }),
    sm = e.map((_, i) => (e[i - 1] ?? 0) * 0.25 + e[i] * 0.5 + (e[i + 1] ?? 0) * 0.25),
    rise = sm.map((v, i) => v - Math.min(...sm.slice(Math.max(0, i - 6), i + 1))),
    got = [];
  for (const i of rise.map((_, k) => k).sort((a, b) => rise[b] - rise[a])) {
    if (got.length >= n || rise[i] < Math.max(...sm) * 0.12) break;
    if (got.every((g) => Math.abs(g - i) > 26)) got.push(i);
  }
  got.sort((a, b) => a - b);
  return got.map((g, k) => {
    const from = Math.max(0, g - 4),
      to = Math.min(got[k + 1] ? got[k + 1] - 5 : e.length, from + 60);
    return [+((from * w) / 16000).toFixed(3), +(((to - from) * w) / 16000).toFixed(3)];
  });
}

/** Finds steady single notes: [start, length, pitch as a MIDI number]. */
function tones(s) {
  const hop = 256,
    n = 1024,
    lo = 11,
    hi = 100, // 160 to 1450 Hz
    p = [];
  for (let a = 0; a + n + hi < s.length; a += hop) {
    let run = 0,
      best = 0,
      e = 0;
    const d = [1];
    for (let i = 0; i < n; i++) e += s[a + i] ** 2;
    for (let k = 1; k <= hi; k++) {
      let q = 0;
      for (let i = 0; i < n; i++) q += (s[a + i] - s[a + i + k]) ** 2;
      run += q;
      d[k] = (q * k) / (run || 1);
    }
    for (let k = lo; k < hi && !best; k++) if (d[k] < 0.12 && d[k] <= d[k + 1]) best = k;
    if (!best || e / n < 2e-5) p.push(0);
    else {
      const [x, y, z] = [d[best - 1], d[best], d[best + 1]];
      p.push(69 + 12 * Math.log2(16000 / (best + (x - z) / (2 * (x - 2 * y + z) || 1)) / 440));
    }
  }
  const got = [];
  for (let i = 0; i < p.length; ) {
    let j = i;
    const mid = () => p.slice(i, j + 1).sort((x, y) => x - y)[(j - i) >> 1];
    while (p[i] && j + 1 < p.length && p[j + 1] && Math.abs(p[j + 1] - mid()) < 0.6) j++;
    if (j - i > 25) got.push([+((i * hop) / 16000).toFixed(3), +(((j - i) * hop) / 16000).toFixed(3), +mid().toFixed(2)]);
    i = j + 1;
  }
  return got;
}

// ---- go
const pick = jobs.filter((j) => !want.length || want.includes(j.kind) || want.includes(j.group) || want.includes(j.id)),
  fresh = (j) => fs.existsSync(raw(j)) && !redo && (!fs.existsSync(raw(j) + '.txt') || fs.readFileSync(raw(j) + '.txt', 'utf8') === stamp(j)),
  todo = pick.filter((j) => !fresh(j));
console.log(`${pick.length} wanted, ${todo.length} to record`);
if (list) {
  for (const j of todo) console.log(`${j.kind.padEnd(6)} ${j.id.padEnd(22)} ${j.body.text ?? j.body.prompt ?? '(plan)'}`);
  process.exit();
}
const failed = [];
if (todo.length) {
  const K = key(),
    q = [...todo];
  await Promise.all(
    Array.from({ length: 3 }, async () => {
      while (q.length) {
        const j = q.shift();
        try {
          await record(j, K);
        } catch (e) {
          failed.push(e.message);
        }
      }
    }),
  );
  console.log(`recorded ${todo.length - failed.length}, credits reported by ElevenLabs: ${cost}`);
}
const book = path.join(OUT, 'index.json'),
  index = fs.existsSync(book) ? JSON.parse(fs.readFileSync(book, 'utf8')) : {};
for (const k of ['voice', 'sfx', 'music']) index[k] ??= {};
for (const j of pick) {
  if (!fs.existsSync(raw(j))) continue;
  const f = path.join(OUT, j.kind, `${j.id}.mp3`);
  mkdir(path.dirname(f));
  index[j.kind][j.id] = finish[j.kind](j, f);
}
for (const k of ['voice', 'sfx', 'music']) {
  // forget lines that were rewritten or cut
  for (const id of Object.keys(index[k])) if (!jobs.some((j) => j.kind === k && j.id === id)) delete index[k][id];
  index[k] = Object.fromEntries(Object.entries(index[k]).sort(([a], [b]) => (a < b ? -1 : 1)));
}
mkdir(OUT);
fs.writeFileSync(book, JSON.stringify(index));
if (failed.length) {
  console.error('FAILED\n' + failed.join('\n'));
  process.exitCode = 1;
}
