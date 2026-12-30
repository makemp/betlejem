import { QUESTS, type QuestId, type Flags } from './text.ts';
export interface Entry {
  id: QuestId;
  keys: string[];
  done: boolean;
}
/** Quest state: which journal lines have been written and which stories are finished. */
export class Journal {
  readonly list: Entry[] = [];
  readonly flags: Flags = {};
  xp = 0;
  add(id: QuestId, key: string) {
    let e = this.list.find((q) => q.id === id);
    if (!e) this.list.push((e = { id, keys: [], done: false }));
    if (e.keys.includes(key)) return false;
    e.keys.push(key);
    return true;
  }
  finish(id: QuestId) {
    const e = this.list.find((q) => q.id === id);
    if (!e || e.done) return false;
    return (e.done = true);
  }
  text(e: Entry) {
    const t = QUESTS[e.id].entries as Record<string, string>;
    return e.keys.map((k) => t[k]);
  }
  title(e: Entry) {
    return QUESTS[e.id].title;
  }
}
