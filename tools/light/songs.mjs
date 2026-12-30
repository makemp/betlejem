// Records what the full game plays live, the lullaby in the stable and the boy's flute, for the light version to play back.
// The game's own mixer does the playing, in an offline context, echo included.
//   cd tools/light && npm install && npm run songs         needs Chrome (or CHROME=/path/to/it) and ffmpeg
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import puppeteer from 'puppeteer-core';
import { createServer } from 'vite';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..'),
  out = path.join(root, 'public/assets/light/audio'),
  cache = fs.mkdtempSync(path.join(os.tmpdir(), 'betlejem-songs-')),
  server = await createServer({ root, configFile: false, cacheDir: cache, logLevel: 'error', server: { port: 5307 } });
await server.listen();
const browser = await puppeteer.launch({
  executablePath: process.env.CHROME ?? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  headless: true,
});
try {
  const page = await browser.newPage(), base = server.resolvedUrls.local[0];
  await page.setRequestInterception(true);
  page.on('request', (r) => (r.url().includes('/blank') ? r.respond({ contentType: 'text/html', body: '<body></body>' }) : r.continue()));
  await page.goto(`${base}blank?full&keys`);
  fs.mkdirSync(out, { recursive: true });
  // one round of the lullaby is 8 bars of 2.4 seconds; the flute's two verses take 17.28 seconds each, with a breath after
  for (const [name, length, loop, rate] of [['carol', 96, 19.2, '128k'], ['pipe', 2 * (17.28 + 1.6), 0, '96k']]) {
    const pcm = await page.evaluate(async (name, length, loop) => {
      const { Sound } = await import('/src/audio/audio.ts'),
        R = 48000, LEAD = name === 'carol' ? 0.15 : 0.3, // the mixer's own head start
        // the flute is taken on its second time round, when the echo of the end is already in the beginning
        skip = name === 'pipe' ? length : 0,
        lead = name === 'pipe' ? 0.2 : 0, // and with a little of what came before, so that both ends of the loop are inside the file
        c = new OfflineAudioContext(2, Math.ceil((LEAD + skip + length + 1) * R), R), Real = window.AudioContext, s = new Sound();
      Object.defineProperty(c, 'state', { value: 'running' });
      window.AudioContext = function () { return c; };
      await s.bank.open();
      s.startLoop = s.load = async () => {}; // no wind, no fire
      s.start();
      window.AudioContext = Real;
      clearInterval(s.timer);
      while (!s.fluteTake) await new Promise((r) => setTimeout(r, 50));
      // take it before the master volume; the flute will come back through the quieter world channel
      s.master.disconnect();
      s.master.gain.value = name === 'carol' ? 1 : 1 / s.dry.gain.value;
      s.master.connect(c.destination);
      if (name === 'carol') s.play('carol'); else s.flute = 1;
      if (name === 'carol') s.fluteAt = 1e9;
      s.at = LEAD; if (name === 'pipe') s.fluteAt = LEAD;
      s.schedule();
      for (let t = 0.1; t < skip + length + LEAD + 0.9; t += 0.1) c.suspend((Math.round((t * R) / 128) * 128) / R).then(() => { s.schedule(); c.resume(); });
      const b = await c.startRendering(), from = Math.round((LEAD + skip - lead) * R), n = Math.round((lead + length) * R), tail = Math.round(0.2 * R), F = Math.round(0.5 * R), L = Math.round(loop * R),
        x = new Float32Array((n + tail) * 2);
      let peak = 0;
      for (let ch = 0; ch < 2; ch++) {
        const d = b.getChannelData(ch).subarray(from);
        for (let i = 0; i < n + tail; i++) {
          let v = d[i]; // it plays on a little past the point it jumps back from
          // melt the end into what comes just before the point it jumps back to
          if (loop && i >= n) v = d[L + i - n];
          else if (loop && i >= n - F) { const k = (((i - (n - F)) / F) * Math.PI) / 2; v = v * Math.cos(k) ** 2 + d[L - (n - i)] * Math.sin(k) ** 2; }
          peak = Math.max(peak, Math.abs(v));
          x[i * 2 + ch] = v;
        }
      }
      const u = new Uint8Array(x.buffer);
      let t = '';
      for (let i = 0; i < u.length; i += 32768) t += String.fromCharCode(...u.subarray(i, i + 32768));
      return { data: btoa(t), peak };
    }, name, length, loop);
    const file = path.join(out, `${name}.mp3`),
      r = spawnSync('ffmpeg', ['-y', '-v', 'error', '-f', 'f32le', '-ar', '48000', '-ac', '2', '-i', '-', '-c:a', 'libmp3lame', '-b:a', rate, file], { input: Buffer.from(pcm.data, 'base64'), stdio: ['pipe', 'inherit', 'inherit'] });
    if (r.status) throw new Error('ffmpeg failed');
    console.log(name.padEnd(6), `${length.toFixed(1)} s, loudest ${pcm.peak.toFixed(2)}, ${Math.round(fs.statSync(file).size / 1024)} KB`);
    if (pcm.peak > 1) console.warn('  too loud: it will clip');
  }
} finally {
  await browser.close();
  await server.close();
  fs.rmSync(cache, { recursive: true, force: true });
}
