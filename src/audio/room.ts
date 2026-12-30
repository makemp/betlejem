// The answer of the walls, for LIGHT. A convolution with 3.4 seconds of echo is most of the work in the full mix and too much
// for a tablet. Here two short smears feed six delays, three to each side, that repeat the sound a little duller and
// quieter each time.
// Every loop is on its own and is heard at one point only, its delay. Loops that share nodes are worked out in an order that
// browsers do not fix, and then the echo is louder or quieter from one start to the next.
const RINGS = [0.0437, 0.0503, 0.0571, 0.0631, 0.0719, 0.0797], // seconds; no two share a beat
  LASTS = 4.5, // seconds until it has died away
  LEVEL = 0.2; // as loud as the convolution

export function smallRoom(c: BaseAudioContext): [AudioNode, AudioNode] {
  const gain = (v: number) => {
      const g = c.createGain();
      g.gain.value = v;
      return g;
    },
    delay = (s: number) => {
      const d = c.createDelay(0.2);
      d.delayTime.automationRate = 'k-rate';
      d.delayTime.value = s;
      return d;
    },
    first = gain(1),
    SMEAR = 0.6;
  first.channelCount = 1;
  first.channelCountMode = 'explicit';
  let x: AudioNode = first;
  for (const s of [0.0113, 0.0171]) {
    const d = delay(s),
      y = gain(1);
    x.connect(d).connect(gain(SMEAR)).connect(d);
    d.connect(gain(1 - SMEAR ** 2)).connect(y);
    x.connect(gain(-SMEAR)).connect(y);
    x = y;
  }
  const out = c.createChannelMerger(2),
    sides = [gain(LEVEL), gain(LEVEL)];
  sides.forEach((s, i) => s.connect(out, 0, i));
  RINGS.forEach((s, i) => {
    const d = delay(s),
      lp = c.createBiquadFilter();
    lp.frequency.automationRate = lp.Q.automationRate = lp.gain.automationRate = lp.detune.automationRate = 'k-rate';
    lp.frequency.value = 6000;
    lp.Q.value = -3.02; // no hump: every turn has to be quieter than the last
    x.connect(d);
    d.connect(lp).connect(gain(10 ** ((-3 * s) / LASTS))).connect(d);
    d.connect(sides[i % 2]);
  });
  return [first, out];
}
