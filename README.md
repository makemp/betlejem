# Betlejem

You are a shepherd. An angel has just turned the night over your field into day. Walk to Bethlehem and find the child.

A short third-person game (five to ten minutes) in three.js and TypeScript, with the look and manners of a mid-2000s European RPG: overgrown hills, heavy bloom, blunt people, a quest log.

```sh
npm install
npm run dev      # http://localhost:5173
npm run build    # static site in dist/, can be hosted anywhere
npm run check    # types
npm run audio    # record lines or sounds that are missing (needs an ElevenLabs key)
```

Needs a browser with WebGL 2. On a computer it is played with keyboard and mouse, on a tablet or phone with two thumbs.

| Key | |
| --- | --- |
| W A S D | walk |
| Shift / C | run / stroll |
| Mouse, wheel | look, zoom |
| E or click | talk, pick up |
| J | journal |
| H | show the keys again |
| Esc or P | pause, settings |
| Hold Space | skip a cutscene |

On a touch screen, the left thumb walks (push past the rim of the stick to run) and the right thumb looks around. Tap a name, or the button at the bottom right, to talk or pick something up. The journal and pause buttons are at the top right, and holding *Hold here to skip* skips a cutscene.

## Ultra

*Settings > Detail > Ultra* is for computers with a strong graphics chip. It was made on, and measured with, an M2 Pro MacBook. The same valley gets a different renderer:

- moonlight casts shadows across the whole valley, and the two nearest flames and the Child cast their own
- light bounces from what it hits, and corners it does not reach stay dark
- mist lies in the hollows, with moonbeams and a glow round every fire
- stones, walls and paving have real depth, and grass grows blade by blade and gives way to the shepherd
- the stream shows its bed and mirrors its banks, and lanterns are lit from inside
- everyone has a finer body: a face of their own, skin with pores and wrinkles, hair and beards made of locks, eyes that follow what they look at, teeth, clothes of finer cloth with hems and embroidery, and angels have wings of real feathers
- in conversations and cutscenes the camera has a lens that keeps the face sharp and lets the rest melt

It aims for 60 pictures a second. If the computer cannot keep up, fewer pixels are worked out and more are filled in from the pictures before. Choosing Ultra again starts over at full detail. The first time, it loads about 50 MB more, mostly people. The other settings do not load any of it.

## Tablets and phones

They get the same story in a lighter build of the same world: a second set of models and pictures, less grass, simpler light, no ambient occlusion, and a sound mix with far less to work out, because sound that is late crackles. It aims for 30 pictures a second on a mid-range tablet from 2019. If the device cannot keep up, the game lowers its own sharpness first, then the grass and the shadows. *Settings > Detail* sets where it starts.

The choice is automatic and the address can overrule it:

| | |
| --- | --- |
| `?light`, `?full` | which world |
| `?touch`, `?keys` | which controls |

To try it on a tablet in the same Wi-Fi, run `npm run dev -- --host` and open the *Network* address it prints.

## Where things are

| | |
| --- | --- |
| `src/game/text.ts` | Every word the player reads. Translate this one file to translate the game, then record it again. |
| `src/game/intro.ts`, `finale.ts` | The two cutscenes, written as plain `async` scripts for `director.ts`. |
| `src/game/game.ts` | State, quests, conversations, the frame loop. |
| `src/world/layout.ts` | The path, the height of the land, collision. Move a point in `KEYS` and the road moves. |
| `src/world/town.ts`, `props.ts` | Bethlehem, the stable, the camp, and everything placed by hand. |
| `src/core/env.ts` | Sky, star, fog and light. One number, `dawn` (0 to 1), drives all of it. |
| `src/core/gfx.ts` | HDR, ambient occlusion, bloom, colour grade. |
| `src/core/ultra/` | Ultra. `surface.ts` makes every material write down what it is made of, `light.glsl.ts` then lights each pixel once, one string per step, and `index.ts` runs the steps. `budget` there is how many million pixels are worked out. `people.ts` has the colours of everyone's eyes, hair and beard (`LOOKS`), and `feathers.ts` the wings. |
| `src/core/device.ts`, `light.ts` | Who gets the light version, and its cheaper lighting. Search for `LIGHT` to find every other difference. |
| `src/ui/pad.ts` | The stick and buttons for touch screens. |
| `src/actors/` | People, walking, wings. |
| `src/actors/acts.ts` | Gestures (praying hands, pointing, a bow) and everyone's own habits. Add one here and use it in a scene with `cast.elder.act({ arms: PRAYING, spine: BOW }, 1.5)`. |
| `src/actors/pose.ts` | Turns such a gesture into movement: kneeling, reaching, feet that stay where they are. |
| `src/audio/audio.ts` | The mix: voices, places, animals, footsteps, score. The lullaby is played live. |
| `public/assets/audio/` | The recordings, and `index.json` with their lengths and mouth movements. |
| `tools/` | How the models and recordings were made. Not needed to run or build the game. |

In `npm run dev` the running game is on `window.game`, for example `game.control.place(30, -112, Math.PI)` to stand outside the stable, or `game.env.set(1)` for morning.

## Voices, sounds and music

Everything recorded was generated with ElevenLabs. To change something, edit it and run `npm run audio`, which records only what is new:

| | |
| --- | --- |
| What is said | `src/game/text.ts`. A line with no recording is shown as a subtitle with improvised lip movement. |
| Who says it, and how | `tools/audio/voices.mjs`. One voice per person, and stage directions for single lines. |
| Effects and music | `tools/audio/sounds.mjs`. Each one is a sentence describing the sound. |

```sh
npm run audio -- --list            # what would be recorded, for free
npm run audio -- mary --redo       # new takes of every line Mary has
```

The key is read from `ELEVENLABS_KEY` in `.env`, only by this script. It is ignored by git and never reaches the built game. Untouched takes are kept in `.audio-cache/`, so a change of loudness or trimming costs nothing.

## Rebuilding the models

The finished models are in `public/assets`. To change a character, edit `tools/cast.py` and run `blender -b -P tools/build_char.py -- NAME OUTDIR` with `BETLEJEM_SRC` pointing at a folder holding the MakeHuman and Poly Haven sources. It needs Python with numpy, and Blender 4 for the cloth simulation.

The people of Ultra are made from the same `tools/cast.py`, with what sets each face apart in `tools/ultra/faces.py`, hair in `hair.py` and skin in `skins.py`. They also need MakeHuman's packs [skins01](https://static.makehumancommunity.org/assets/assetpacks/skins01.html) and [skins02](https://static.makehumancommunity.org/assets/assetpacks/skins02.html), and Python with scipy, OpenCV, numba and Pillow. The top of `make.sh` says where to put them:

```sh
cd tools/ultra && npm install
./make.sh mary          # clothes, body, hair and skin; without a name, everyone
./make.sh -k mary       # the same without draping her clothes again
```

The light set in `public/assets/light` is made from the finished models and textures. Make it again after changing any of them:

```sh
cd tools/light && npm install && npm run build      # everything, about five seconds
node make.mjs chars mary                            # or just one
```

On a computer the lullaby and the boy's flute are played live, note by note. The light version plays back a recording of that, made by the game's own mixer. Make it again after changing the tune, the instruments or the echo in `src/audio/audio.ts` (needs Chrome and ffmpeg):

```sh
cd tools/light && npm install && npm run songs
```

## Publishing with GitLab Pages

`.gitlab-ci.yml` builds the game and publishes `dist` on every push to the default branch (GitLab 17.9 or newer). It works at the root of a domain and in a subfolder. The address is shown under **Deploy > Pages**. If the project is private, only its members can open the site until you change **Settings > General > Visibility > Pages** to *Everyone*.

Credits and licences are in [CREDITS.md](CREDITS.md).
