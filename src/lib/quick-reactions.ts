/*
  Quick reactions: the 6 emojis in the bar when you long-press a message.
  Everyone starts with the same 6, and you can swap any of them for your
  own favorites (in the + emoji keyboard → Edit). Saved on this phone.
*/
export const DEFAULT_REACTIONS = ['❤️', '😂', '👍', '😮', '😢', '🙏'];
const KEY = 'housemood.quickReactions';

// 1. my 6 (or the defaults if I never changed them, or something's off)
export function loadQuickReactions(): string[] {
  try {
    const saved = JSON.parse(localStorage.getItem(KEY) ?? 'null');
    if (Array.isArray(saved) && saved.length === DEFAULT_REACTIONS.length) return saved;
  } catch {}
  return DEFAULT_REACTIONS;
}

// 2. save a new set
export function saveQuickReactions(list: string[]) {
  try {
    localStorage.setItem(KEY, JSON.stringify(list));
  } catch {}
}
