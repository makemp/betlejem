// Thumbs: a stick that appears under the left one, and the rest of the glass turns the view.
import type { Input } from '../game/input.ts';
import { UI } from '../game/text.ts';
import { h, show } from './ui.ts';

const R = 58, // how far the knob travels, in CSS pixels
  LOOK = 2.2; // a finger has less room than a mouse
const icon = (path: string) => `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${path}"/></svg>`;

export class Pad {
  readonly el = h('div', 'pad hide');
  private ring = h('div', 'ring', h('i'));
  private act = h('button', 'act hide');
  private on = false;
  private thumb: { id: number; x: number; y: number } | null = null;
  private eye: { id: number; x: number; y: number } | null = null;

  constructor(
    glass: HTMLElement,
    private input: Input,
    onTap: (x: number, y: number) => void,
  ) {
    const book = h('button', 'round book'),
      stop = h('button', 'round stop');
    book.innerHTML = icon('M4 5.5C6.5 4 9.5 4 12 5.8 14.5 4 17.5 4 20 5.5V19c-2.5-1.4-5.5-1.4-8 .4-2.5-1.8-5.5-1.8-8-.4zM12 5.8v13.6');
    stop.innerHTML = icon('M8.5 5v14M15.5 5v14');
    book.setAttribute('aria-label', UI.journal);
    stop.setAttribute('aria-label', UI.paused);
    book.onclick = () => input.onKey('KeyJ');
    stop.onclick = () => input.onKey('Escape');
    this.act.onclick = () => input.onKey('KeyE');
    this.el.append(this.ring, this.act, book, stop);

    glass.addEventListener('pointerdown', (e) => {
      if (!this.on) return;
      const at = { id: e.pointerId, x: e.clientX, y: e.clientY };
      if (!this.thumb && e.clientX < innerWidth * 0.42 && e.clientY > innerHeight * 0.3) {
        // the stick comes to the thumb, but never so near the edge that it cannot lean outwards
        at.x = Math.max(R + 14, at.x);
        at.y = Math.min(innerHeight - R - 14, at.y);
        this.thumb = at;
        this.lean(e.clientX, e.clientY);
      } else if (!this.eye) {
        this.eye = at;
        input.looking = true;
      }
    });
    addEventListener('pointermove', (e) => {
      if (e.pointerId === this.thumb?.id) this.lean(e.clientX, e.clientY);
      else if (this.eye && e.pointerId === this.eye.id) {
        input.dx += (e.clientX - this.eye.x) * LOOK;
        input.dy += (e.clientY - this.eye.y) * LOOK * 0.8;
        this.eye.x = e.clientX;
        this.eye.y = e.clientY;
      }
    });
    const up = (e: PointerEvent) => {
      if (e.pointerId === this.thumb?.id) this.letGo();
      if (e.pointerId === this.eye?.id) {
        this.eye = null;
        input.looking = false;
      }
    };
    addEventListener('pointerup', up);
    addEventListener('pointercancel', up);
    // a click only follows a short tap that did not wander, so nothing happens at the end of a swipe
    glass.addEventListener('click', (e) => onTap(e.clientX, e.clientY));
  }
  private lean(x: number, y: number) {
    const t = this.thumb!,
      s = this.input.stick,
      far = Math.hypot(x - t.x, y - t.y),
      slack = R * 1.9;
    if (far > slack) {
      // drag the whole stick along, so that turning back works at once
      t.x += (x - t.x) * (1 - slack / far);
      t.y += (y - t.y) * (1 - slack / far);
    }
    const dx = x - t.x,
      dy = y - t.y,
      d = Math.hypot(dx, dy),
      k = d > R ? R / d : 1,
      still = d < R * 0.14;
    s.x = still ? 0 : (dx * k) / R;
    s.y = still ? 0 : (-dy * k) / R;
    s.run = d > R * 1.45;
    this.ring.style.left = `${t.x}px`;
    this.ring.style.top = `${t.y}px`;
    this.ring.style.setProperty('--x', `${dx * k}px`);
    this.ring.style.setProperty('--y', `${dy * k}px`);
    this.ring.className = s.run ? 'ring held run' : 'ring held';
  }
  private letGo() {
    this.thumb = null;
    Object.assign(this.input.stick, { x: 0, y: 0, run: false });
    this.ring.className = 'ring';
    this.ring.removeAttribute('style');
  }
  /** `verb`: what the nearest person or thing offers, if anything */
  update(on: boolean, verb: string) {
    if (on !== this.on) {
      this.on = on;
      show(this.el, on);
      this.letGo();
      this.eye = null;
      this.input.looking = false;
    }
    if (this.act.dataset.verb !== verb) {
      this.act.dataset.verb = verb;
      if (verb) this.act.textContent = verb;
      show(this.act, !!verb);
    }
  }
}
