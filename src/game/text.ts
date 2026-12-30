// Every word the player reads. Translate this file and the game is translated.
export type Who = 'you' | 'elder' | 'boy' | 'watchman' | 'woman' | 'grandmother' | 'innkeeper' | 'mary' | 'joseph';

export const NAMES: Record<Who, string> = {
  you: 'You',
  elder: 'Old Tobiah',
  boy: 'Asher',
  watchman: 'Gate watch',
  woman: 'Rivka',
  grandmother: 'Old Serach',
  innkeeper: 'Innkeeper',
  mary: 'Mary',
  joseph: 'Joseph',
};

export const UI = {
  title: 'Betlejem',
  subtitle: 'A shepherd’s road to the manger',
  begin: 'Begin the night',
  resume: 'Back to the road',
  restart: 'Start the night again',
  settings: 'Settings',
  back: 'Done',
  loading: ['Lighting the lamps', 'Counting the sheep', 'Laying the straw', 'Hanging the star'],
  headphones: 'Best with headphones, in a dark room.',
  paused: 'Paused',
  quality: 'Detail',
  qualities: ['Low', 'Medium', 'High', 'Ultra'],
  preparing: 'Preparing…',
  volume: 'Volume',
  voices: 'Voices',
  music: 'Music',
  sensitivity: 'Mouse speed',
  invert: 'Invert look',
  talk: 'Talk',
  pick: 'Pick up',
  skip: 'Hold Space to skip',
  next: 'Space',
  journal: 'Journal',
  journalEmpty: 'Nothing written yet.',
  done: 'Done',
  close: 'J to close',
  newEntry: 'New journal entry',
  questDone: 'Journal entry completed',
  xp: (n: number) => `Experience +${n}`,
  got: (what: string) => `Received: ${what}`,
  controls: [
    ['W A S D', 'Walk'],
    ['Shift', 'Run'],
    ['Mouse', 'Look'],
    ['E', 'Talk, pick up'],
    ['J', 'Journal'],
    ['Esc', 'Pause'],
  ] as [string, string][],
  clickToLook: 'Click to look around',
  lamb: 'Tali',
  bread: 'Warm bread',
  failed: 'The road is closed',
  failedWhy: 'This page needs WebGL 2 and a browser with hardware graphics switched on.',
};

/** what changes when there is a touch screen instead of a keyboard */
export const UI_TOUCH: Partial<typeof UI> = {
  sensitivity: 'Look speed',
  skip: 'Hold here to skip',
  next: 'Tap',
  close: 'Tap to close',
  controls: [
    ['Left thumb', 'Walk. Push further to run'],
    ['Right thumb', 'Look around'],
    ['Tap a name', 'Talk, pick up'],
  ],
};
export const TURN = 'Turn the screen on its side';

export type Line = [Who, string];
export const QUESTS = {
  sign: {
    title: 'The sign',
    entries: {
      start:
        'An angel came to us in the field. A child is born tonight in Bethlehem. I will know him by this: he is wrapped in swaddling clothes and lying in a manger.',
      road: 'Tobiah says to keep to the track: down to the stream, over the bridge, up through the terraces to the gate. If I lose the way, the star will do.',
      gate: 'The watch let me through. He thinks they will know more at the well.',
      well: 'Rivka saw them come in this evening: a couple from Nazareth, she on a donkey. The last door they tried was the inn, on the east side of the square.',
      cry: 'Serach heard a baby cry, once, from past the last houses, where the rock opens.',
      inn: 'There was no room at the inn, so he gave them the stable. Past the last house, where the rock opens. The star is right over it.',
      found: 'I found him. It was all just as we were told.',
    },
  },
  lamb: {
    title: 'One is missing',
    entries: {
      start:
        'Tali ran when the light came, down towards the stream. If I pass her I should bring her along. Nobody ought to be lost tonight.',
      found:
        'Found her by the fallen tree upstream of the bridge, wet and unrepentant. It is too far to take her back. She can come with me.',
      gift: 'I gave her to the child. She lay down in the straw next to him as if that had been her plan all along.',
    },
  },
  bread: {
    title: 'Warm bread',
    entries: {
      start: 'Serach gave me bread for the mother, still warm from the oven.',
      gift: 'Joseph broke it in three and handed the first piece to me.',
    },
  },
} as const;
export type QuestId = keyof typeof QUESTS;

export interface Choice {
  id: string;
  say: string;
  lines: Line[];
  when?: (f: Flags) => boolean;
  end?: boolean;
  keep?: boolean;
  then?: string;
}
export interface Talk {
  first: Line[];
  again: Line[];
  after: Line[];
  choices: Choice[];
}
export type Flags = Record<string, boolean | undefined>;

/** `then` names an effect in game.ts. Choices disappear once used unless `keep`. `after` is said once the night is over. */
export const TALKS: Record<Exclude<Who, 'you' | 'mary' | 'joseph'>, Talk> = {
  elder: {
    first: [
      ['elder', 'Still standing there? I thought I was the only one whose knees had gone.'],
      ['you', 'You saw it too, then.'],
      ['elder', 'Forty winters in these hills. I’ve seen wolves, floods and tax collectors. Never that.'],
    ],
    again: [
      ['elder', 'You again. That star won’t wait all night.'],
      ['elder', '…Well. Maybe this one will.'],
    ],
    after: [
      ['elder', 'I saw the light from here. Go on, then. Tell me.'],
      ['you', 'He was asleep. He’s very small.'],
      ['elder', '…Good. That’s the part I wanted.'],
    ],
    choices: [
      {
        id: 'where',
        say: 'Where do we even look?',
        lines: [
          ['elder', 'The city of David, he said. That’s Bethlehem, and it’s full to the rafters with the census.'],
          ['elder', 'Keep to the track. Down to the stream, over the bridge, up through the terraces to the gate.'],
          ['elder', 'And if you lose the track, look up. That one wasn’t there last night.'],
        ],
        then: 'road',
      },
      {
        id: 'coming',
        say: 'Are you coming?',
        lines: [
          ['elder', 'Somebody has to sit with the flock. You’ve the legs for it. I’ve the excuse.'],
          ['elder', 'But come back and tell me. All of it. Don’t leave out the small parts.'],
        ],
      },
      {
        id: 'flock',
        say: 'Is the flock all here?',
        lines: [
          ['elder', 'All but one. Tali. More nerve than sense, that lamb.'],
          [
            'elder',
            'She bolted for the stream when the light came. If you hear her, bring her along. Nobody ought to be lost tonight.',
          ],
        ],
        then: 'lambStart',
        when: (f) => !f.lamb,
      },
      {
        id: 'bye',
        say: 'I’m off.',
        lines: [['elder', 'Walk well. And wipe your feet before you go in.']],
        end: true,
        keep: true,
      },
    ],
  },
  boy: {
    first: [['boy', 'My hands won’t stop shaking. I’ve played the same tune nine times.']],
    again: [['boy', 'Ten times now.']],
    after: [
      ['boy', 'You found him! Did you tell him about the tune?'],
      ['you', 'I think he already knew it.'],
    ],
    choices: [
      {
        id: 'tune',
        say: 'What tune is that?',
        lines: [['boy', 'I don’t know. It was in my head when the light went. It sounds like something you’d sing to a baby.']],
      },
      {
        id: 'scared',
        say: 'Were you scared?',
        lines: [
          ['boy', 'No.'],
          ['boy', '…Yes. But he said not to be. That helped a bit.'],
        ],
      },
      { id: 'bye', say: 'Keep playing.', lines: [['boy', 'I wasn’t going to stop.']], end: true, keep: true },
    ],
  },
  watchman: {
    first: [
      ['watchman', 'Halt. Gate’s shut to anything with hooves, fleas or a crook.'],
      ['watchman', 'You’ve got at least two of those.'],
    ],
    again: [['watchman', 'Still here? So am I. One of us is paid for it.']],
    after: [
      ['watchman', 'I left my post. Walked down there and stood at the back.'],
      ['watchman', 'Nobody shouted at me. It’s a strange night.'],
    ],
    choices: [
      {
        id: 'child',
        say: 'I’m looking for a child. Born tonight.',
        when: (f) => !f.gate,
        lines: [
          ['watchman', 'There’s a hundred families in there asleep on their own luggage. Half of them brought a child.'],
          ['you', 'This one’s lying in a manger. An angel told us. There were a great many of them, after that.'],
          ['watchman', '…I saw a light over your hills. I told the captain it was a grass fire.'],
          ['watchman', 'He believed me. I didn’t.'],
          ['watchman', 'Go through. Ask at the well. And walk softly.'],
        ],
        then: 'gate',
        end: true,
      },
      {
        id: 'star',
        say: 'How long have you been standing under that star?',
        when: (f) => !f.gate,
        lines: [
          ['watchman', 'Since dusk. I’ve been trying not to look at it.'],
          ['you', 'It’s stopped over your town.'],
          ['watchman', 'I know where it’s stopped.'],
          ['watchman', 'Go through, shepherd. Ask at the well. If anyone wants to know, you walked past while I was looking up.'],
        ],
        then: 'gate',
        end: true,
      },
      {
        id: 'sell',
        say: 'I’ve sheep to sell in the morning.',
        when: (f) => !f.gate,
        lines: [['watchman', 'Then I’ll see you in the morning.']],
      },
      {
        id: 'bye',
        say: 'Good watch to you.',
        lines: [['watchman', 'Go on, before I remember what I’m paid for.']],
        end: true,
        keep: true,
        when: (f) => !!f.gate,
      },
      { id: 'leave', say: 'Never mind.', lines: [], end: true, keep: true, when: (f) => !f.gate },
    ],
  },
  woman: {
    first: [['woman', 'If you’re after a bed, so is everyone. If you’re after water, there’s plenty.']],
    again: [['woman', 'Found them yet?']],
    after: [['woman', 'I took them water. She thanked me as if I’d carried the whole well.']],
    choices: [
      {
        id: 'couple',
        say: 'Did a couple come through? A woman near her time?',
        lines: [
          [
            'woman',
            'This evening. From Nazareth, by the way he spoke. She was on a donkey and he was doing the worrying for both of them.',
          ],
          ['woman', 'They tried every door on this square. The inn was the last. Over there, with the lamp.'],
        ],
        then: 'well',
      },
      {
        id: 'star',
        say: 'What do you make of the star?',
        lines: [
          ['woman', 'I came for water an hour ago.'],
          ['woman', 'My bucket’s still down there.'],
        ],
      },
      {
        id: 'bye',
        say: 'Good night.',
        lines: [['woman', 'I don’t think it is night any more. Not really.']],
        end: true,
        keep: true,
      },
    ],
  },
  grandmother: {
    first: [['grandmother', 'You smell of sheep. Good. Stand here a moment. Nobody else does.']],
    again: [['grandmother', 'Go on, go on. Bread doesn’t stay warm out of politeness.']],
    after: [
      ['grandmother', 'A boy. I said so to the cat.'],
      ['grandmother', 'Was she well? The mother?'],
      ['you', 'Tired. Happy.'],
      ['grandmother', 'That’s how it’s done.'],
    ],
    choices: [
      {
        id: 'late',
        say: 'You’re up late.',
        lines: [
          ['grandmother', 'I’ve caught half the babies in this street. You learn to hear it coming.'],
          ['grandmother', 'Tonight the whole town is holding its breath and only the old women have noticed.'],
        ],
      },
      {
        id: 'cry',
        say: 'Did you hear a baby?',
        lines: [
          ['grandmother', 'Once. From past the last houses, where the rock opens. One cry, and then quiet.'],
          ['grandmother', 'Here. Bread, still warm. Nobody ever thinks of the mother.'],
        ],
        then: 'bread',
      },
      { id: 'bye', say: 'I’d better go.', lines: [['grandmother', 'You had.']], end: true, keep: true },
    ],
  },
  innkeeper: {
    first: [['innkeeper', 'No. Whatever it is, no. I’ve a tax clerk asleep in my bread oven.']],
    again: [['innkeeper', 'Still no room. I counted again.']],
    after: [
      ['innkeeper', 'I had one room with a good bed and I gave it to a man who counts olives.'],
      ['innkeeper', 'And they had my stable. Think of that. My stable.'],
    ],
    choices: [
      {
        id: 'couple',
        say: 'Did you turn away a couple from Nazareth?',
        lines: [
          ['innkeeper', 'I didn’t turn them away. I told them the truth. There was no room.'],
          ['you', 'And then?'],
          ['innkeeper', 'And then I saw her face. So I gave them the stable. It’s dry, there’s straw, the ox keeps it warm.'],
          ['innkeeper', 'Past the last house, where the rock opens. You can’t miss it. Not with that thing hanging over it.'],
        ],
        then: 'inn',
      },
      {
        id: 'who',
        say: 'Do you know who they are?',
        lines: [
          ['innkeeper', 'He’s a carpenter. He mended my door hinge on the way out.'],
          ['innkeeper', 'I’d just told him no. Who does that?'],
        ],
      },
      { id: 'bye', say: 'I’ll let you sleep.', lines: [['innkeeper', 'Sleep. Ha.']], end: true, keep: true },
    ],
  },
};

/** Thoughts on the road. */
export const BARKS = {
  start: 'Bethlehem is under that star. Follow the track.',
  stream: 'That bleating. I know that voice.',
  bridge: 'The star hasn’t moved. It’s waiting.',
  lamb: 'There you are. Come on, small one.',
  gate: 'The gate. And somebody standing in it.',
  gateBlocked: 'He isn’t going to move unless I talk to him.',
  street: 'So many sleeping, and nobody knows.',
  past: 'It’s quiet here. Even the wind has stopped.',
  camels: 'Camels. Somebody has come a very long way.',
  edge: 'Nothing out there but hills. The star is the other way.',
  dawn: 'Morning. I promised Tobiah I’d tell him everything.',
};

export interface Verse {
  text: string;
  ref?: string;
}
export const VERSES = {
  field: {
    text: 'And there were in the same country shepherds abiding in the field, keeping watch over their flock by night.',
    ref: 'Luke 2:8',
  },
  glory: {
    text: 'And, lo, the angel of the Lord came upon them, and the glory of the Lord shone round about them.',
    ref: 'Luke 2:9',
  },
  fear: { text: '“Fear not: for, behold, I bring you good tidings of great joy, which shall be to all people.”' },
  born: { text: '“For unto you is born this day in the city of David a Saviour, which is Christ the Lord.”' },
  sign: { text: '“And this shall be a sign unto you; Ye shall find the babe wrapped in swaddling clothes, lying in a manger.”' },
  host: { text: '“Glory to God in the highest, and on earth peace, good will toward men.”', ref: 'Luke 2:14' },
  haste: { text: 'And they came with haste, and found Mary, and Joseph, and the babe lying in a manger.', ref: 'Luke 2:16' },
  gifts: {
    text: 'And when they had opened their treasures, they presented unto him gifts; gold, and frankincense, and myrrh.',
    ref: 'Matthew 2:11',
  },
  heart: { text: 'But Mary kept all these things, and pondered them in her heart.', ref: 'Luke 2:19' },
} satisfies Record<string, Verse>;

export const FINALE = {
  welcome: [
    ['joseph', 'Come in out of the cold. You’ve walked a long way.'],
    ['you', 'We were told there would be a sign.'],
    ['mary', 'He’s asleep. You can come closer.'],
  ] as Line[],
  lamb: [
    ['you', 'I’ve nothing to give. Only her. She’s warm.'],
    ['mary', 'Then he’ll be warm.'],
  ] as Line[],
  bread: [
    ['you', 'And bread. An old woman up the road thought of you.'],
    ['joseph', 'Bless her. Nobody’s thought of supper.'],
  ] as Line[],
  empty: [
    ['you', 'I’ve come with nothing. Only what I saw.'],
    ['mary', 'You came. Tell him what you saw.'],
  ] as Line[],
};

export const CREDITS: [string, string][] = [
  ['Words', 'The Gospels of Luke and Matthew, King James Version'],
  ['Lullaby', '“Lulajże Jezuniu”, Polish carol, 17th–18th c.'],
  ['Voices, sounds and score', 'Generated with ElevenLabs'],
  ['People', 'Modelled with MakeHuman (CC0)'],
  ['Land and stone', 'Poly Haven (CC0)'],
  ['Movement', 'Mixamo clips from the three.js examples'],
  ['Camel', 'omarme37 (CC BY)'],
  ['Donkey', 'Talha Riaz (CC BY)'],
  ['Ox', 'GSCreations (CC BY)'],
  ['Sheep', 'hendrikReyneke (CC BY)'],
  ['Lamb', 'msuzannreed (CC BY)'],
];
