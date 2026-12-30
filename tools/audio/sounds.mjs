// Sound effects and music, described in words.
// Say what should be heard, never what should not: “no crying” gets you crying.
// sec: length. loop: seamless bed. wide: stereo. cut: how many separate hits to find in the take. level: loudness target. low: rumble cut-off in Hz.

export const SFX = {
  // ---- places
  night: { sec: 20, loop: true, wide: true, level: -27, strict: 0.6, prompt: 'Crickets chirping steadily in a dry meadow on a warm night, soft light breeze, field recording' },
  wind: { sec: 18, loop: true, wide: true, level: -27, low: 60, strict: 0.4, prompt: 'Wind blowing gently across an open hill, steady soft gusts, field recording' },
  stream: { sec: 18, loop: true, wide: true, level: -24, prompt: 'Small shallow stream running over stones, close, gentle clear trickling water, no birds, no other sounds.' },
  fire: { sec: 18, loop: true, wide: true, level: -24, strict: 0.4, prompt: 'Crackling campfire, wood popping and snapping in the flames, close field recording' },
  town: { sec: 20, loop: true, wide: true, level: -28, strict: 0.4, prompt: 'Quiet old village street at night, a dog barking far away, a few crickets, a wooden shutter creaks, field recording' },
  stable: { sec: 20, loop: true, wide: true, level: -28, strict: 0.4, prompt: 'Horses in a quiet barn at night, slow calm breathing and soft snorts, hay rustling, wooden creaks, field recording' },
  dawn: { sec: 22, loop: true, wide: true, level: -25, strict: 0.4, prompt: 'Dawn chorus, songbirds singing in the countryside at sunrise, birds chirping near and far, field recording' },
  // ---- animals
  sheep1: { sec: 1.6, level: -20, low: 120, prompt: 'One adult sheep bleats once, outdoors, natural, medium distance, nothing else.' },
  sheep2: { sec: 1.8, level: -20, low: 120, prompt: 'A ewe gives one long low baa, outdoors at night, natural recording, nothing else.' },
  sheep3: { sec: 1.4, level: -20, low: 120, prompt: 'A single short sleepy sheep bleat, outdoors, natural, nothing else.' },
  lamb1: { sec: 1.4, level: -20, low: 200, prompt: 'A tiny newborn lamb bleats once, high and thin, close, natural, nothing else.' },
  lamb2: { sec: 1.6, level: -20, low: 200, prompt: 'A little lamb calling for its mother, one high trembling bleat, close, nothing else.' },
  ox: { sec: 2.4, level: -22, strict: 0.6, prompt: 'A cow moos once, soft and low, in a barn' },
  camel: { sec: 2.6, level: -21, prompt: 'A resting camel makes one low grumbling groan, close, outdoors, nothing else.' },
  cry: { sec: 1.8, level: -23, low: 150, prompt: 'A newborn baby cries once, small and soft, then quiet' },
  owl: { sec: 2.6, level: -26, low: 100, prompt: 'A small owl hoots twice in the distance on a quiet night, nothing else.' },
  dog: { sec: 2.4, level: -28, low: 100, prompt: 'A dog barks two times far away in a sleeping town at night, distant echo, nothing else.' },
  rooster: { sec: 3, level: -25, low: 150, prompt: 'One rooster crows at dawn in the distance over a quiet village, nothing else.' },
  // ---- feet: one take of several steps, cut apart automatically
  step_grass: { sec: 7, cut: 8, level: -24, prompt: 'Slow separate footsteps of one person in leather sandals walking through dry grass, close-up foley, evenly spaced with silence between steps, no background sound.' },
  step_gravel: { sec: 7, cut: 8, level: -24, prompt: 'Slow separate footsteps of one person in leather sandals on a gravel path, close-up foley, evenly spaced with silence between steps, no background sound.' },
  step_stone: { sec: 7, cut: 8, level: -24, prompt: 'Slow separate footsteps of one person in soft leather sandals on stone paving, close-up foley, evenly spaced with silence between steps, dry, no background sound.' },
  step_straw: { sec: 7, cut: 8, level: -24, strict: 0.4, prompt: 'Footsteps walking slowly on straw in a barn, one step at a time' },
  step_water: { sec: 7, cut: 8, level: -24, prompt: 'Slow separate footsteps of one person wading through shallow water, close-up foley, evenly spaced small splashes, no background sound.' },
  // ---- moments
  glory: { sec: 6, wide: true, level: -18, strict: 0.6, prompt: 'Magical shimmering chimes blooming into a warm choir swell, angelic, soft and radiant, long gentle tail' },
  wings: { sec: 4, wide: true, level: -20, strict: 0.4, prompt: 'A large bird flapping its feathered wings slowly as it takes off and flies away' },
  kneel: { sec: 1.6, level: -25, prompt: 'A man in a heavy woollen robe kneels down on straw: cloth rustle and a soft knee on straw, close foley, nothing else.' },
  chest: { sec: 2, level: -24, strict: 0.6, prompt: 'A handful of coins clinking in a small wooden box' },
  pickup: { sec: 1, level: -24, prompt: 'Someone gently picks up a cloth-wrapped loaf of bread, soft fabric rustle, close foley, nothing else.' },
  page: { sec: 1, level: -24, low: 100, prompt: 'One sheet of old parchment turned over, close foley, crisp and soft, nothing else.' },
};

/** Luke 2:14, sung. */
const GLORIA = 'Glory to God in the highest,\nand on earth peace,\ngood will toward men.';
export const MUSIC = {
  road: {
    sec: 120,
    level: -21,
    prompt:
      'Instrumental score for a lonely night walk through ancient Judean hills in an old European fantasy role-playing game. D major leaning on open fifths, modal and calm, 60 BPM, free and spacious. Start with just a low warm string drone, then a plucked lyre and oud answer each other with a few notes and long rests, then a breathy ney flute sings one long hopeful phrase, then low cellos join very softly. No drums, no modern synthesizers, no big climax, lots of silence, intimate stone-hall reverb. End as it began, back to only the drone.',
  },
  glory: {
    sec: 44,
    level: -19,
    prompt:
      'Instrumental and wordless choir, D major, 60 BPM: an angel appears to shepherds. The first second is a sudden soft bloom of high strings, harp glissando and a wordless women’s choir singing a glowing “ah”. After six seconds it settles into quiet luminous sustained strings and distant choir, very still, leaving room for a speaking voice. In the last ten seconds it slowly swells upward with expectation and holds an unresolved chord. Orchestral, reverent, cathedral reverb, no drums, no lyrics.',
  },
  host: {
    sec: 28,
    level: -17,
    plan: [
      {
        text: '[Chorus]\n' + GLORIA,
        duration_ms: 28000,
        positive_styles: ['majestic mixed choir singing in slow block chords, one syllable at a time', 'every word clearly enunciated in English', 'sacred Christmas anthem', 'orchestra with strings, harp and warm brass underneath, choir far in front', 'D major', '60 BPM', 'choir enters on the first beat', 'cathedral reverb', 'radiant and joyful', 'great production quality'],
        negative_styles: ['pop', 'drum kit', 'melisma', 'overlapping counterpoint', 'long instrumental intro'],
      },
    ],
  },
  /** One instrument playing single notes. The game cuts them apart and plays the real carol with them, note for note:
   *  asked to sing “Lulajże, Jezuniu”, the model gets the words right and the tune wrong. */
  flute: {
    sec: 34,
    notes: true,
    level: -18,
    prompt:
      'Solo wooden shepherd flute exercise, nothing else: a very slow ascending D major scale from D4 up to D6, one single note at a time, never two notes together, each note held and steady for two full seconds before the next one begins, a short silence between notes. 30 BPM, close microphone, dry room. Only flute.',
  },
};
