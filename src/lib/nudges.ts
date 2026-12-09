/*
  Nudges: kind, pre-written reminders for an overdue chore, so nobody has
  to be the bad guy. One is picked at random and posted in the chat as you.
*/
const LINES = [
  'Hey {name}! {chore} is waiting whenever you get a sec 🙂',
  'Friendly reminder, {name}: {chore} is still on the list 🧡',
  '{name}, no rush, but {chore} could use some love today ✨',
  'Psst {name}, {chore} is up when you have a moment 🙌',
];

export function nudgeLine(name: string, chore: string) {
  const line = LINES[Math.floor(Math.random() * LINES.length)];
  return line.replace('{name}', name).replace('{chore}', chore);
}
