/*
  Shopping smarts, worked out from the purchases history.
  - whoseTurn(): who should buy an item next. It's the roommate who has
    bought it the FEWEST times; on a tie, whoever bought it longest ago (or
    never) goes first. So if Julia bought milk twice, she won't be up again
    until everyone else has caught up. Only people still in the house count.
  - usuals(): the things this house buys most, for one-tap re-adding.
*/
export type Purchase = { item_name: string; bought_by: string | null; bought_at: string };

// "  Milk " -> "milk", so the same thing always matches
export const itemKey = (name: string) => name.trim().toLowerCase();

export function whoseTurn(itemName: string, purchases: Purchase[], memberIds: string[]) {
  // 1. this item's history, newest first, only current roommates
  const history = purchases
    .filter(
      (p) => p.item_name === itemKey(itemName) && p.bought_by && memberIds.includes(p.bought_by),
    )
    .sort((a, b) => (a.bought_at < b.bought_at ? 1 : -1));

  // nobody bought it yet, or you live alone: no turns to show
  if (history.length === 0 || memberIds.length < 2) return null;

  // 2. count each roommate's buys and remember their most recent one
  const count = (id: string) => history.filter((p) => p.bought_by === id).length;
  const lastTime = (id: string) => history.find((p) => p.bought_by === id)?.bought_at ?? '';

  // 3. fewest buys wins; on a tie, whoever bought longest ago ('' = never = first)
  const turn = [...memberIds].sort(
    (a, b) => count(a) - count(b) || lastTime(a).localeCompare(lastTime(b)),
  )[0];

  // 4. plus who bought it last, and when ("Meow bought it 8d ago")
  return { turn, lastBuyer: history[0].bought_by!, lastAt: history[0].bought_at };
}

// 5. most-bought first, skipping what's already on the list, e.g. ["Milk", "Eggs"]
export function usuals(purchases: Purchase[], skip: string[], max = 8) {
  const counts = new Map<string, number>();
  for (const p of purchases) counts.set(p.item_name, (counts.get(p.item_name) ?? 0) + 1);
  const skipKeys = skip.map(itemKey);
  return [...counts.entries()]
    .filter(([name]) => !skipKeys.includes(name))
    .sort((a, b) => b[1] - a[1])
    .slice(0, max)
    .map(([name]) => name.charAt(0).toUpperCase() + name.slice(1));
}
