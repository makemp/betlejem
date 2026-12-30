// Keyboard and mouse. Pointer lock when the browser allows it, drag-to-look when it does not.
// On a touch screen src/ui/pad.ts takes the place of the mouse and fills in `stick`.
import { TOUCH } from '../core/device.ts';
export class Input {
  readonly held = new Set<string>();
  dx = 0;
  dy = 0;
  wheel = 0;
  sensitivity = 1;
  invert = false;
  wantLock = false;
  onKey: (code: string) => void = () => {};
  onClick: () => void = () => {};
  onUnlock: () => void = () => {};
  /** a thumb stick: how far it leans, and whether it is pushed past its rim */
  readonly stick = { x: 0, y: 0, run: false };
  /** a finger is turning the view */
  looking = false;
  private drag = false;
  private lockedAt = 0;

  constructor(private el: HTMLElement) {
    addEventListener('keydown', (e) => {
      if (
        ['Space', 'ArrowUp', 'ArrowDown', 'Tab'].includes(e.code) &&
        !(e.target instanceof HTMLButtonElement || e.target instanceof HTMLInputElement)
      )
        e.preventDefault();
      if (!e.repeat && !e.metaKey && !e.ctrlKey) {
        this.held.add(e.code);
        this.onKey(e.code);
      }
    });
    addEventListener('keyup', (e) => this.held.delete(e.code));
    addEventListener('blur', () => this.held.clear());
    if (TOUCH) return;
    el.addEventListener('pointerdown', (e) => {
      if (e.button) return;
      if (this.wantLock && !this.locked) {
        this.lock();
        this.drag = true;
      } else this.onClick();
    });
    addEventListener('pointerup', () => {
      this.drag = false;
    });
    addEventListener('pointermove', (e) => {
      if (this.locked || this.drag) {
        this.dx += Math.max(-160, Math.min(160, e.movementX));
        this.dy += Math.max(-160, Math.min(160, e.movementY));
      }
    });
    addEventListener(
      'wheel',
      (e) => {
        this.wheel += Math.sign(e.deltaY);
      },
      { passive: true },
    );
    document.addEventListener('pointerlockchange', () => {
      if (this.locked) this.lockedAt = performance.now();
      else if (this.wantLock && performance.now() - this.lockedAt > 150) this.onUnlock();
    });
  }
  get locked() {
    return document.pointerLockElement === this.el;
  }
  /** Browsers may refuse (too soon after Esc, embedded frames); dragging still works then. */
  lock() {
    if (TOUCH) return;
    this.wantLock = true;
    try {
      void Promise.resolve(this.el.requestPointerLock()).catch(() => {});
    } catch {
      /* drag to look */
    }
  }
  release() {
    this.wantLock = false;
    if (this.locked) document.exitPointerLock();
  }
  axis() {
    if (this.stick.x || this.stick.y) return this.stick;
    const h = (...k: string[]) => (k.some((c) => this.held.has(c)) ? 1 : 0);
    return { x: h('KeyD', 'ArrowRight') - h('KeyA', 'ArrowLeft'), y: h('KeyW', 'ArrowUp') - h('KeyS', 'ArrowDown') };
  }
  look() {
    const s = 0.0022 * this.sensitivity,
      r = { x: this.dx * s, y: this.dy * s * (this.invert ? -1 : 1), wheel: this.wheel };
    this.dx = this.dy = this.wheel = 0;
    return r;
  }
}
