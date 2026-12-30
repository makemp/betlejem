// Names a recorded line after its speaker and its words, so changing the text simply falls back to subtitles until it is recorded again.
export type Speaker = string;
export function clipId(who: Speaker, text: string) {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 0x01000193) >>> 0;
  return `${who}-${h.toString(36)}`;
}
/** Scripture in quotation marks is the angel speaking; the rest is read by the narrator. */
export const reader = (text: string): 'angel' | 'narrator' => (text.startsWith('“') ? 'angel' : 'narrator');
