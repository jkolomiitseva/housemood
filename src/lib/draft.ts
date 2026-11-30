/*
  The half-typed message in the chat box stays there if you leave the chat
  or close the app (like WhatsApp). Saved on this phone only.
*/
const KEY = 'housemood.chatDraft';

export function loadDraft(): string {
  try {
    return localStorage.getItem(KEY) ?? '';
  } catch {
    return '';
  }
}

export function saveDraft(text: string) {
  try {
    if (text.trim()) localStorage.setItem(KEY, text);
    else localStorage.removeItem(KEY);
  } catch {}
}
