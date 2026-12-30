// What people do with themselves: gestures, habits and the things they are caught up in.
import type { Actor, Habit } from './actor.ts';
import type { Arm, Pair, Pose, Spine, V3 } from './pose.ts';

// ---- hands. x is away from the middle, y up, z forward, seen from the chest
/** an open hand, held out while explaining */
export const OFFER: Arm = { at: [0.27, -0.13, 0.34], hand: [0.35, 0.12, 1], palm: [-0.25, 1, -0.1], curl: 16 };
export const SPREAD: Arm = { at: [0.42, -0.1, 0.27], hand: [0.8, 0.15, 0.7], palm: [0, 1, 0.25], curl: 12 };
export const HEART: Arm = { at: [0.035, 0.06, 0.225], pole: [0.8, -1, 0.1], hand: [-0.91, 0.42, 0.03], palm: [0, 0, -1], curl: 9, close: 1 };
/** both, crossed on the breast */
export const CROSSED: Pair = {
  l: { at: [-0.015, 0.05, 0.24], pole: [0.8, -1, 0.1], hand: [-0.62, 0.78, 0.04], palm: [0, 0, -1], curl: 9, close: 1 },
  r: { at: [-0.015, 0.05, 0.21], pole: [0.8, -1, 0.1], hand: [-0.62, 0.78, 0.04], palm: [0, 0, -1], curl: 9, close: 1 },
};
/** against a light that is too strong */
export const SHIELD: Arm = { at: [0.05, 0.37, 0.33], pole: [1, -0.3, 0.2], hand: [-0.85, 0.5, 0.1], palm: [0, 0.15, 1], curl: 18, close: 0.35 };
export const WARD: Arm = { at: [0.2, 0.2, 0.42], pole: [1, -0.6, 0], hand: [0, 1, 0.15], palm: [0, 0, 1], curl: 14, close: 0.3 };
/** the left hand round the right */
export const FOLDED: Pair = {
  l: { at: [0.07, -0.023, 0.284], pole: [0.8, -1, 0], hand: [-0.55, 0.6, 0.5], palm: [-0.8, 0, -0.6], curl: 50, close: 1 },
  r: { at: [0.045, -0.03, 0.25], pole: [0.8, -1, 0], hand: [-0.5, 0.6, 0.6], palm: [-0.85, 0, -0.5], curl: 74, close: 1 },
};
/** the same, drawn up to the heart */
export const TREASURED: Pair = {
  l: { ...FOLDED.l, at: [0.066, 0.05, 0.262] },
  r: { ...FOLDED.r, at: [0.044, 0.043, 0.23] },
};
export const PRAYING: Arm = { at: [0.022, 0.03, 0.29], pole: [0.8, -1, 0.1], hand: [-0.04, 0.9, 0.42], palm: [-1, 0, 0], curl: 5, close: 1 };
export const HAIL: Arm = { up: [0.75, 0.62, 0.3], low: [0.32, 1, 0.25], hand: [0.15, 1, 0.12], palm: [-0.35, 0.1, 1], curl: 10 };
export const RECEIVE: Arm = { at: [0.27, 0.1, 0.42], pole: [0.9, -1, 0], hand: [0.25, 0.62, 0.8], palm: [-0.3, 0.75, -0.45], curl: 14 };
export const HANG: Arm = { up: [0.42, -1, 0.03], low: [0.24, -1, 0.26], hand: [0.12, -1, 0.24], palm: [-1, 0, -0.1], curl: 24 };
export const ON_KNEE: Arm = { at: [0.17, -0.38, 0.33], pole: [1, -0.5, 0], hand: [-0.1, -0.5, 1], palm: [-0.1, -1, -0.3], curl: 26 };
export const HIP: Arm = { at: [0.2, -0.2, 0.2], pole: [1, -0.1, -0.7], hand: [-0.75, -0.55, 0.25], palm: [-0.5, 0.2, -1], curl: 34 };
export const CHIN: Arm = { at: [0.03, 0.12, 0.2], pole: [0.7, -1, 0.3], hand: [-0.3, 0.95, 0.05], palm: [-0.3, 0.1, -1], curl: 46 };
export const COVER: Arm = { at: [0.09, 0.42, 0.13], pole: [1, 0.1, 0.6], hand: [-0.6, 0.55, -0.55], palm: [-0.3, -0.7, -0.6], curl: 20 };
/** round something small and asleep that is not there */
export const CRADLE_L: Arm = { at: [-0.02, -0.1, 0.33], pole: [1, -0.8, 0], hand: [-0.9, 0.1, 0.35], palm: [0, 0.95, -0.3], curl: 24 };
export const CRADLE_R: Arm = { at: [0.06, -0.03, 0.36], pole: [1, -0.8, 0], hand: [-0.85, 0.3, 0.2], palm: [0, 0.55, -0.8], curl: 24 };
/** at something: the direction as seen from the chest */
export const pointing = (d: V3): Arm => ({ up: [d[0], d[1] - 0.18, d[2]], low: d, hand: d, palm: [0, -1, 0.1], curl: 58, point: true });
export const giving = (y: number, z: number): Arm => ({ at: [0.12, y, z], pole: [0.7, -1, 0], hand: [-0.2, 0.15, 1], palm: [-0.55, 0.8, 0], curl: 22 });

// ---- backs
export const UPRIGHT: Spine = { bend: -10, head: [-6, 0, 0] };
export const BOW: Spine = { bend: 26, neck: 12, head: [14, 0, 0] };
export const DEEP_BOW: Spine = { bend: 52, neck: 16, head: [14, 0, 0] };

const say = (...p: Pose[]) => p,
  habit = (pose: Pose, hold: number, dur?: number): Habit => ({ pose, hold, dur });

/** Everyone's own small ways, given to them once when the story begins. */
export function manners(name: string): { habits: Habit[]; words: Pose[]; live?: Actor['live'] } {
  switch (name) {
    case 'elder':
      return {
        // an old man at a fire: palms to the flames, a rub, a look over the flock
        habits: [
          habit({ arms: { at: [0.13, -0.02, 0.47], pole: [1, -0.6, 0], hand: [0.05, 0.35, 1], palm: [0, -0.35, 1], curl: 10 }, spine: { bend: 8 } }, 5, 1.6),
          habit({ arms: { at: [0.045, -0.08, 0.32], pole: [1, -0.6, 0], hand: [-0.25, 0.25, 1], palm: [-1, 0, 0], curl: 14 } }, 3.4),
          habit({ l: CHIN, r: ON_KNEE, spine: { bend: -3, twist: -8 } }, 4, 1.4),
          habit({ arms: ON_KNEE, spine: { bend: -9, twist: 16, head: [-4, 18, 0] } }, 3.2, 1.7),
        ],
        words: say(
          { r: OFFER, l: ON_KNEE, spine: { bend: 2, twist: 4 } },
          { arms: { ...OFFER, at: [0.2, -0.16, 0.34] }, spine: { bend: -4 } },
          { l: { ...OFFER, at: [0.3, -0.02, 0.36] }, r: ON_KNEE, spine: { bend: 4, twist: -6 } },
          { r: { ...HEART }, l: ON_KNEE, spine: { bend: 6, head: [4, 0, 4] } },
        ),
        live: (a, t) => {
          const k = Math.sin(t * 5.2) * 0.05;
          if (a.busyHands) {
            a.add('hand_l', k, 0, 0);
            a.add('hand_r', -k, 0, 0);
          }
        },
      };
    case 'boy':
      return {
        habits: [
          habit({ l: ON_KNEE, r: { at: [0.1, -0.2, 0.32], hand: [-0.2, 0.3, 1], palm: [-0.6, 0.6, 0], curl: 50 }, spine: { bend: -4, twist: 14, head: [-10, 14, 0] } }, 3, 1),
          habit({ r: { at: [0.06, 0.34, -0.02], pole: [1, 0.2, 0.3], hand: [-0.5, 0.6, -0.5], palm: [-0.4, -0.3, -0.8], curl: 40 }, l: ON_KNEE, spine: { lean: 5 } }, 2, 0.7),
        ],
        words: say(
          { r: { ...OFFER, at: [0.3, 0, 0.3] }, l: ON_KNEE, spine: { bend: -6 } },
          { arms: SPREAD, spine: { bend: -8, head: [-4, 0, 6] } },
          { l: pointing([0.35, 0.2, 1]), r: ON_KNEE, spine: { bend: 2, twist: -8 } },
          { arms: ON_KNEE, spine: { bend: 8, head: [-4, 0, -6] } },
        ),
      };
    case 'watchman':
      return {
        habits: [
          habit({ spine: { twist: 30, head: [-2, 22, 0] } }, 3, 1.5),
          habit({ spine: { twist: -28, head: [0, -24, 0] } }, 3, 1.5),
          habit({ l: HIP, spine: { bend: -3, lean: -4 } }, 6, 1.1),
          habit({ l: { ...SHIELD, at: [0.03, 0.4, 0.26] }, spine: { bend: 4, head: [-3, 8, 0] } }, 2.6, 0.9),
          habit({ l: CHIN, spine: { bend: 4, head: [6, 0, 0] } }, 3.6, 1.2),
        ],
        words: say(
          { l: { ...WARD, at: [0.24, 0.08, 0.44] }, spine: { bend: 3 } },
          { l: pointing([0.7, 0.05, 0.8]), spine: { twist: 10 } },
          { l: HIP, spine: { bend: -4, lean: -3 } },
          { l: { ...OFFER, curl: 30 }, spine: { bend: 5 } },
        ),
      };
    case 'woman':
      return {
        habits: [
          habit({ r: { at: [0.1, 0.25, 0.13], pole: [1, -0.4, 0.3], hand: [-0.3, 0.9, -0.2], palm: [-0.8, 0, -0.5], curl: 34 }, l: { at: [0.1, -0.16, 0.26], hand: [-0.6, 0.1, 0.7], palm: [-0.6, 0.6, -0.3], curl: 28 }, spine: { lean: 4, head: [0, 0, 8] } }, 2.2, 0.9),
          habit({ arms: { at: [0.13, -0.3, 0.33], hand: [-0.15, -0.4, 1], palm: [-0.4, -0.9, 0], curl: 40 }, spine: { bend: 18, head: [10, 0, 0] } }, 3.4, 1.4),
          habit({ l: HIP, r: HANG, spine: { bend: -5, twist: -22, lean: 5, head: [-6, -20, 0] } }, 4, 1.3),
        ],
        words: say({ r: OFFER, spine: { bend: 2, lean: 3 } }, { arms: OFFER, spine: { bend: 4 } }, { l: pointing([0.55, 0.22, 0.85]), r: HANG, spine: { twist: 8 } }, { r: HEART, l: HANG, spine: { head: [4, 0, 5] } }),
      };
    case 'grandmother':
      return {
        habits: [
          habit({ arms: FOLDED, spine: { bend: 6, head: [8, 0, 0] } }, 5, 1.6),
          habit({ l: ON_KNEE, r: { at: [0.1, 0.2, 0.2], pole: [1, -0.5, 0.2], hand: [-0.3, 0.9, 0], palm: [-0.6, 0, -0.8], curl: 34 }, spine: { bend: -4, lean: 5 } }, 3, 1.4),
          habit({ arms: ON_KNEE, spine: { bend: -7, twist: 18, head: [-6, 16, 0] } }, 4, 1.8),
        ],
        words: say({ r: { ...OFFER, at: [0.2, -0.16, 0.36] }, l: ON_KNEE, spine: { bend: -2 } }, { arms: FOLDED, spine: { bend: 4, head: [4, 0, 5] } }, { l: HEART, r: ON_KNEE, spine: { bend: 2 } }, { l: { ...WARD, at: [0.18, 0.02, 0.4], curl: 26 }, r: ON_KNEE, spine: { bend: 6 } }),
        // she rocks a little
        live: (a, t) => a.add('spine_01', Math.sin(t * 0.9) * 0.035, 0, 0),
      };
    case 'innkeeper':
      return {
        habits: [
          habit({ r: { at: [0.05, 0.46, 0.2], pole: [1, -0.3, 0.2], hand: [-0.95, 0.25, 0.05], palm: [0, -0.2, -1], curl: 20 }, spine: { bend: 4, head: [8, 0, 0] } }, 1.8, 0.9),
          habit({ arms: { at: [0.03, -0.1, 0.27], hand: [-0.9, 0.1, 0.4], palm: [-0.2, 0.2, -1], curl: 30 }, spine: { bend: -5 } }, 5, 1.2),
          habit({ l: HANG, spine: { twist: 24, head: [-3, 24, 0] } }, 3, 1.4),
        ],
        words: say({ arms: SPREAD, spine: { bend: -5, head: [0, 0, 7] } }, { r: OFFER, spine: { bend: 5 } }, { l: pointing([0.62, 0.1, 0.8]), spine: { twist: 14 } }, { arms: { ...WARD, at: [0.24, 0.02, 0.38] }, spine: { bend: -3, head: [0, 0, -6] } }),
      };
    case 'baby':
      // sleeping: he turns his head a little, breathes, and once in a while has a dream
      return {
        habits: [],
        words: [],
        live: (a, t) => {
          const dream = Math.max(0, Math.sin(t * 0.21)) ** 12;
          a.add('head', Math.sin(t * 0.5) * 0.03 - dream * 0.09, Math.sin(t * 0.23) * 0.13 + dream * Math.sin(t * 2.2) * 0.08, Math.sin(t * 0.31) * 0.04);
        },
      };
    case 'shepherd':
      // the right hand has the crook
      return { habits: [], words: say({ l: OFFER }, { l: { ...OFFER, at: [0.32, -0.02, 0.33] }, spine: { bend: 4 } }, { l: HEART }, { l: HANG, spine: { bend: 3 } }) };
    default:
      return { habits: [], words: [] };
  }
}
