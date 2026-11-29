/*
  Smart text: finds the tappable bits in a chat message, like iMessage does.
  - links: "www.ikea.com", "https://..."
  - addresses: "123 Main St", "45 Oak Ave, Apt 2, Denver, CO 80202"
  - phone numbers: "(303) 555-0142", "+1 303 555 0142"
  - dates and times: "Friday at 6", "Dec 4", "tomorrow 7pm", "at 5:30"
  Returns the message cut into pieces: plain text, and the tappable ones.
  If two finds overlap, the one earlier in the list above wins.
*/
import * as chrono from 'chrono-node';

export type Piece =
  | { type: 'text'; text: string }
  | { type: 'link'; text: string; url: string }
  | { type: 'address'; text: string }
  | { type: 'phone'; text: string; digits: string }
  | { type: 'date'; text: string; start: Date; hasTime: boolean };

type Found = Exclude<Piece, { type: 'text' }> & { at: number; end: number; rank: number };

const LINK = /(?:https?:\/\/|www\.)[^\s]*[^\s.,!?:;)'"]/gi;
// street types, any capitalization ("St", "st", "ST"), but the state has to
// be in capitals ("CO"), so the "Fr" in "Friday" doesn't count as a state
const anyCase = (words: string) =>
  words
    .split('|')
    .flatMap((w) => [w, w.toLowerCase(), w.toUpperCase()])
    .join('|');
const STREET = anyCase(
  'St|Street|Ave|Avenue|Rd|Road|Blvd|Boulevard|Dr|Drive|Ln|Lane|Way|Ct|Court|Pl|Place|Pkwy|Parkway|Ter|Terrace|Cir|Circle|Hwy|Highway|Sq|Square',
);
const UNIT = anyCase('Apt|Unit|Suite');
const ADDRESS = new RegExp(
  // number + 1-4 words + street type
  `\\b\\d{1,6}\\s+(?:[A-Za-z0-9][\\w'.-]*\\s+){1,4}(?:${STREET})\\b\\.?` +
    // optional apartment, then ", City", ", CO", "80202"
    `(?:,?\\s*(?:${UNIT}|#)\\.?\\s*\\w+\\b)?(?:,\\s*[A-Z][a-zA-Z]+(?:\\s[A-Z][a-zA-Z]+)*)?(?:,?\\s+[A-Z]{2}\\b)?(?:\\s+\\d{5}\\b)?`,
  'g',
);
const PHONE = /(?:\+?1[\s.-]?)?(?:\(\d{3}\)|\d{3})[\s.-]?\d{3}[\s.-]?\d{4}\b/g;
// words that are too common on their own to underline every time
const TOO_VAGUE = /^(now|today|tonight|tomorrow|yesterday|later|this (morning|evening|week))$/i;
const COUNTDOWN = /^(in|within)\s|\bago\b/i; // "in 5 min", "2 hours ago": not a plan

// "at 6" with no am/pm: between 1 and 7 people almost always mean evening
function likelyTime(s: chrono.ParsedComponents) {
  const d = s.date();
  const h = s.get('hour') ?? 0;
  if (s.isCertain('hour') && !s.isCertain('meridiem') && h >= 1 && h <= 7) d.setHours(h + 12);
  return d;
}

function all(re: RegExp, text: string) {
  return [...text.matchAll(re)].map((m) => ({ text: m[0], at: m.index ?? 0 }));
}

export function smartPieces(body: string, now = new Date()): Piece[] {
  // 1. find everything
  const found: Found[] = [
    ...all(LINK, body).map((m) => ({
      ...m,
      type: 'link' as const,
      url: m.text.startsWith('http') ? m.text : `https://${m.text}`,
      end: m.at + m.text.length,
      rank: 0,
    })),
    ...all(ADDRESS, body).map((m) => ({
      ...m,
      type: 'address' as const,
      end: m.at + m.text.length,
      rank: 1,
    })),
    ...all(PHONE, body).map((m) => ({
      ...m,
      type: 'phone' as const,
      digits: m.text.replace(/[^\d+]/g, ''),
      end: m.at + m.text.length,
      rank: 2,
    })),
    ...chrono
      .parse(body, now, { forwardDate: true })
      .filter((r) => {
        if (TOO_VAGUE.test(r.text.trim()) || COUNTDOWN.test(r.text.trim())) return false;
        const s = r.start;
        // a time, a weekday, or a real day + month ("Dec 4") counts
        return (
          s.isCertain('hour') ||
          s.isCertain('weekday') ||
          (s.isCertain('day') && s.isCertain('month'))
        );
      })
      .map((r) => ({
        type: 'date' as const,
        text: r.text,
        at: r.index,
        end: r.index + r.text.length,
        start: likelyTime(r.start),
        hasTime: r.start.isCertain('hour'),
        rank: 3,
      })),
  ];

  // 2. keep the ones that don't overlap (earlier in the text first, then by rank)
  found.sort((a, b) => a.at - b.at || a.rank - b.rank);
  const kept: Found[] = [];
  for (const f of found) {
    const clash = kept.find((k) => f.at < k.end && k.at < f.end);
    if (!clash) kept.push(f);
    else if (f.rank < clash.rank) kept.splice(kept.indexOf(clash), 1, f);
  }
  kept.sort((a, b) => a.at - b.at);

  // 3. cut the message into pieces
  const pieces: Piece[] = [];
  let pos = 0;
  for (const { at, end, rank: _rank, ...piece } of kept) {
    if (at > pos) pieces.push({ type: 'text', text: body.slice(pos, at) });
    pieces.push(piece as Piece);
    pos = end;
  }
  if (pos < body.length) pieces.push({ type: 'text', text: body.slice(pos) });
  return pieces;
}
