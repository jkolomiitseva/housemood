/*
  Effort guess: when you type a chore title, we guess how big it is, so the
  points are filled in for you (you can always tap a different size).
  "Deep clean bathroom" -> Big (3), "Vacuum" -> Medium (2), "Trash" -> Quick (1).
  Checks the big words first, so "clean the fridge" counts as Big.
  null = no idea, keep whatever is picked.
*/
const BIG = ['deep clean', 'bathroom', 'toilet', 'shower', 'bathtub', 'oven', 'fridge', 'mop', 'garage', 'windows', 'carpet', 'move'];
const MEDIUM = ['vacuum', 'laundry', 'grocer', 'kitchen', 'sweep', 'dust', 'cook', 'sheets', 'mow', 'dishes', 'clean'];
const QUICK = ['trash', 'garbage', 'recycl', 'plant', 'water', 'mail', 'wipe', 'dishwasher', 'light', 'feed', 'compost'];

export function guessPoints(title: string): 1 | 2 | 3 | null {
  const t = title.toLowerCase();
  if (BIG.some((w) => t.includes(w))) return 3;
  if (QUICK.some((w) => t.includes(w))) return 1; // before MEDIUM, so "empty dishwasher" is Quick
  if (MEDIUM.some((w) => t.includes(w))) return 2;
  return null;
}
