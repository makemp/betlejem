// What the game is running on. Tablets and phones get thumbs instead of keys, and the same world built from lighter parts.
// The address can overrule it: ?light or ?full for the world, ?touch or ?keys for the controls.
const q = new URLSearchParams(location.search),
  thumbs = navigator.maxTouchPoints > 0 && matchMedia('(pointer: coarse)').matches,
  handheld = thumbs || /Android|iPhone|iPad/.test(navigator.userAgent);
export const TOUCH = q.has('touch') || (thumbs && !q.has('keys'));
export const LIGHT = q.has('light') || (handheld && !q.has('full'));

/** Must be called from a tap. Each part is a courtesy: whatever the browser refuses, the game goes on without. */
export async function takeScreen() {
  void stayAwake();
  try {
    if (!document.fullscreenElement) await document.documentElement.requestFullscreen({ navigationUI: 'hide' });
    await (screen.orientation as ScreenOrientation & { lock?(o: string): Promise<void> }).lock?.('landscape');
  } catch {
    /* it plays in a window too */
  }
}
/** Nobody touches the glass during a cutscene, so ask the screen not to go dark. Lost whenever the page is hidden. */
export async function stayAwake() {
  try {
    await navigator.wakeLock?.request('screen');
  } catch {
    /* low battery */
  }
}
