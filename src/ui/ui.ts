import '@fontsource/grenze/400.css';
import '@fontsource/grenze/400-italic.css';
import '@fontsource/grenze/500.css';
import '@fontsource/grenze/600.css';
import '@fontsource/grenze-gotisch/500.css';
import './style.css';
import { LIGHT, TOUCH } from '../core/device.ts';
import { UI, UI_TOUCH, TURN, CREDITS, type Verse } from '../game/text.ts';
import type { Journal } from '../game/journal.ts';

export interface Settings {
  quality: number;
  volume: number;
  voices: number;
  music: number;
  sensitivity: number;
  invert: boolean;
}
const T = TOUCH ? { ...UI, ...UI_TOUCH } : UI;
export const h = <K extends keyof HTMLElementTagNameMap>(tag: K, cls = '', ...kids: (Node | string)[]) => {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  e.append(...kids);
  return e;
};
export const show = (e: Element, on: boolean) => e.classList.toggle('hide', !on);

export class Ui {
  root = document.getElementById('ui')!;
  load = h('div', 'load');
  title = h('div', 'title hide');
  focus = h('div', 'focus hide');
  notes = h('div', 'notes');
  barkEl = h('div', 'bark hide');
  help = h('div', 'help hide');
  talk = h('div', 'talk hide');
  verseEl = h('div', 'verse hide');
  skipEl = h('div', 'skip hide');
  card = h('div', 'card hide', h('h1', '', T.title));
  credits = h('div', 'credits hide');
  sheet = h('div', 'sheet hide');
  lookHint = h('div', 'look hide', T.clickToLook);
  private barkT = 0;
  private picks: HTMLButtonElement[] = [];
  private sel = 0;
  private onPick: ((i: number) => void) | null = null;
  private focusId = '';
  /** touch only: the name over someone's head was tapped; the skip mark is held */
  onFocus: () => void = () => {};
  onHold: (on: boolean) => void = () => {};

  constructor(
    readonly settings: Settings,
    private onSettings: () => void,
  ) {
    this.load.innerHTML =
      '<svg viewBox="0 0 32 32"><path d="M16 0l1.6 13L32 14.6 17.6 16.200 16 32l-1.600-15.800L0 14.600 14.400 13z"/></svg><span></span>';
    this.help.append(...T.controls.flatMap(([k, v]) => [h('span', 'key', k), h('span', '', v)]));
    this.credits.append(...CREDITS.map(([k, v]) => h('div', '', h('b', '', k), v)));
    this.skipEl.append(T.skip, h('i'));
    if (TOUCH) {
      document.documentElement.classList.add('touch');
      this.focus.onclick = () => this.onFocus();
      this.skipEl.onpointerdown = () => this.onHold(true);
      for (const e of ['pointerup', 'pointercancel']) addEventListener(e, () => this.onHold(false));
      addEventListener('contextmenu', (e) => e.preventDefault()); // a thumb at rest is not a right click
    }
    this.root.append(
      this.lookHint,
      this.focus,
      this.notes,
      this.barkEl,
      this.help,
      this.talk,
      this.verseEl,
      this.skipEl,
      this.card,
      this.credits,
      this.title,
      this.sheet,
      this.load,
    );
  }
  progress(k: number) {
    const l = T.loading;
    this.load.querySelector('span')!.textContent = l[Math.min(l.length - 1, Math.floor(k * l.length))];
    (this.load.querySelector('path') as SVGPathElement).style.transform = `scale(${0.18 + 0.82 * k})`;
  }
  loaded() {
    show(this.load, false);
  }
  fail(err: unknown) {
    this.load.className = 'load err';
    this.load.replaceChildren(h('b', '', T.failed), h('span', '', T.failedWhy));
    console.error(err);
  }

  showTitle(onBegin: () => void) {
    const begin = h('button', '', T.begin),
      set = h('button', '', T.settings);
    begin.onclick = () => {
      show(this.title, false);
      begin.blur();
      onBegin();
    };
    set.onclick = () => this.settingsPanel(() => set.focus());
    this.title.replaceChildren(
      h('h1', '', T.title),
      h('p', '', T.subtitle),
      h('div', 'menu', begin, set),
      h('div', 'foot', T.headphones),
      ...(TOUCH ? [h('div', 'turn', TURN)] : []),
    );
    show(this.title, true);
    begin.focus({ preventScroll: true });
  }

  setFocus(id: string, name = '', verb = '', x = 0, y = 0) {
    if (id !== this.focusId) {
      this.focusId = id;
      show(this.focus, !!id);
      if (id) this.focus.replaceChildren(h('b', '', name), h('span', '', h('span', 'key', 'E'), verb));
    }
    if (id) this.focus.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px) translate(-50%, -100%)`;
  }
  note(text: string, minor = false) {
    const e = h('div', minor ? 'minor' : '', text);
    this.notes.append(e);
    while (this.notes.childElementCount > 5) this.notes.firstElementChild!.remove();
    setTimeout(() => e.remove(), 3600);
  }
  bark(text: string, sec = 4.2) {
    if (!text) {
      show(this.barkEl, false);
      return;
    }
    this.barkEl.textContent = text;
    show(this.barkEl, true);
    clearTimeout(this.barkT);
    this.barkT = window.setTimeout(() => show(this.barkEl, false), sec * 1000);
  }
  hud(on: boolean) {
    this.notes.classList.toggle('hide', !on);
    if (!on) {
      show(this.barkEl, false);
      this.setFocus('');
      show(this.help, false);
    }
  }
  showLookHint(on: boolean) {
    show(this.lookHint, on);
  }
  showHelp(on: boolean) {
    show(this.help, on);
  }

  // ---- talk
  say(name: string, text: string) {
    const s = h('div', 'say', h('b', '', name), h('p', '', text), h('i', '', h('span', 'key', T.next)));
    this.talk.replaceChildren(s);
    this.onPick = null;
    show(this.talk, true);
  }
  choose(list: string[]) {
    return new Promise<number>((done) => {
      this.picks = list.map((t, i) => {
        const b = h('button', '', t);
        b.onclick = () => this.onPick?.(i);
        b.onpointerenter = () => this.select(i);
        b.tabIndex = -1;
        return b;
      });
      this.talk.replaceChildren(h('div', 'picks', ...this.picks));
      show(this.talk, true);
      this.select(0);
      this.onPick = (i) => {
        this.onPick = null;
        done(i);
      };
    });
  }
  private select(i: number) {
    this.sel = (i + this.picks.length) % this.picks.length;
    this.picks.forEach((b, k) => b.classList.toggle('on', k === this.sel));
  }
  get choosing() {
    return !!this.onPick;
  }
  choiceKey(code: string) {
    if (!this.onPick) return false;
    if (code === 'ArrowDown' || code === 'KeyS') this.select(this.sel + 1);
    else if (code === 'ArrowUp' || code === 'KeyW') this.select(this.sel - 1);
    else if (['Enter', 'Space', 'KeyE'].includes(code)) this.onPick(this.sel);
    else if (/^Digit[1-9]$/.test(code) && +code[5] <= this.picks.length) this.onPick(+code[5] - 1);
    else return false;
    return true;
  }
  endTalk() {
    show(this.talk, false);
    this.onPick = null;
  }

  // ---- cutscenes
  verse(v: Verse | null) {
    if (v) this.verseEl.replaceChildren(h('p', '', v.text), ...(v.ref ? [h('cite', '', v.ref)] : []));
    show(this.verseEl, !!v);
  }
  skipHint(on: boolean, k = 0) {
    show(this.skipEl, on);
    this.skipEl.style.setProperty('--k', String(k));
  }
  showCard(on: boolean) {
    show(this.card, on);
  }
  showCredits(on: boolean) {
    show(this.credits, on);
  }

  // ---- panels
  get open() {
    return !this.sheet.classList.contains('hide');
  }
  close() {
    show(this.sheet, false);
  }
  journal(j: Journal, onClose: () => void) {
    const items = [...j.list]
      .reverse()
      .flatMap((e) => [
        h('h3', '', j.title(e), ...(e.done ? [h('em', '', T.done)] : [])),
        ...j.text(e).map((t) => h('p', '', t)),
      ]);
    this.sheet.replaceChildren(
      h(
        'div',
        'paper',
        h('h2', '', T.journal),
        ...(items.length ? items : [h('p', '', T.journalEmpty)]),
        h('div', 'foot', j.xp ? `${T.xp(j.xp)}. ${T.close}` : T.close),
      ),
    );
    this.sheet.onclick = TOUCH ? onClose : null;
    show(this.sheet, true);
  }
  pause(onResume: () => void, onRestart: () => void) {
    this.sheet.onclick = null;
    const r = h('button', '', T.resume),
      s = h('button', '', T.settings),
      x = h('button', '', T.restart);
    r.onclick = onResume;
    x.onclick = onRestart;
    s.onclick = () => this.settingsPanel(() => this.pause(onResume, onRestart));
    const keys = h('div', 'set');
    keys.append(...T.controls.flatMap(([k, v]) => [h('span', '', h('span', 'key', k)), h('span', '', v)]));
    this.sheet.replaceChildren(h('div', 'panel', h('h2', '', T.paused), h('div', 'menu', r, s, x), keys));
    show(this.sheet, true);
    r.focus({ preventScroll: true });
  }
  /** something takes a few seconds */
  busy(on: boolean) {
    this.root.dataset.busy = T.preparing;
    this.root.classList.toggle('busy', on);
  }
  settingsPanel(onDone: () => void) {
    this.sheet.onclick = null;
    const s = this.settings,
      g = h('div', 'set'),
      slider = (label: string, key: 'volume' | 'voices' | 'music' | 'sensitivity', max: number) => {
        const i = h('input');
        i.type = 'range';
        i.min = '0';
        i.max = String(max);
        i.step = '.05';
        i.value = String(s[key]);
        i.setAttribute('aria-label', label);
        i.oninput = () => {
          s[key] = +i.value;
          this.onSettings();
        };
        g.append(h('span', '', label), i);
      };
    const opts = (label: string, names: string[], get: () => number, set: (n: number) => void) => {
      const o = h('div', 'opts'),
        draw = () => [...o.children].forEach((b, i) => b.setAttribute('aria-pressed', String(i === get())));
      o.append(
        ...names.map((n, i) => {
          const b = h('button', '', n);
          b.onclick = () => {
            set(i);
            this.onSettings();
            draw();
          };
          return b;
        }),
      );
      draw();
      g.append(h('span', '', label), o);
    };
    opts(
      T.quality,
      LIGHT ? T.qualities.slice(0, 3) : T.qualities, // Ultra is for computers
      () => s.quality,
      (n) => {
        s.quality = n;
      },
    );
    slider(T.volume, 'volume', 1);
    slider(T.voices, 'voices', 1);
    slider(T.music, 'music', 1);
    slider(T.sensitivity, 'sensitivity', 2.5);
    opts(
      T.invert,
      ['Off', 'On'],
      () => +s.invert,
      (n) => {
        s.invert = !!n;
      },
    );
    const back = h('button', '', T.back);
    back.onclick = () => {
      this.close();
      onDone();
    };
    this.sheet.replaceChildren(h('div', 'panel', h('h2', '', T.settings), g, h('div', 'menu', back)));
    show(this.sheet, true);
  }
}
