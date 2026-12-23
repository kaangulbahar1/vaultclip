import type { LibraryItem } from './types';

// One search for the window and the phone.

const SITE_WORDS: Record<LibraryItem['platform'], string> = {
  twitter: 'x twitter',
  instagram: 'instagram',
  tiktok: 'tiktok',
  youtube: 'youtube',
  reddit: 'reddit',
  other: ''
};

/** Upper and lower case, dotted and dotless i and accents all count as the same letter. */
export function fold(text: string): string {
  return text.toLocaleLowerCase('tr').replace(/ı/g, 'i').normalize('NFD').replace(/\p{M}/gu, '');
}

// Folding a long transcript on every key press is slow; an item that changes is a new object.
const folded = new WeakMap<LibraryItem, string>();

function textOf(item: LibraryItem): string {
  let text = folded.get(item);
  if (text === undefined) {
    text = fold(`${item.title} ${item.creatorHandle} ${item.creatorName} ${item.collection} ${SITE_WORDS[item.platform]} ${item.tags.join(' ')} ${item.transcript ?? ''}`);
    folded.set(item, text);
  }
  return text;
}

/** Every word of the query, in any order, in titles, creators, tags and spoken text. */
export function matches(item: LibraryItem, query: string): boolean {
  const words = fold(query).split(/\s+/).filter(Boolean).slice(0, 8);
  return words.length === 0 || words.every((w) => textOf(item).includes(w));
}

/** How many letters `fold` leaves of one character. Everything below U+0300 (Latin with accents) keeps one. */
const foldedLength = (char: string): number => (char.codePointAt(0)! < 0x300 ? 1 : fold(char).length);

/**
 * The piece of the spoken text that answers the search, as [before, match, after], so a result can show why
 * it is there. Null when the words were found in the title or the creator instead.
 */
export function spokenMatch(item: LibraryItem, query: string, before = 18, after = 60): [string, string, string] | null {
  const text = item.transcript;
  if (!text) return null;
  const phrase = fold(query).trim().replace(/\s+/g, ' ');
  if (!phrase) return null;
  const all = fold(text);
  const wanted = [phrase, ...phrase.split(' ')].find((w) => all.includes(w));
  if (!wanted) return null;
  const at = all.indexOf(wanted);
  let index = 0;
  let seen = 0;
  const advance = (until: number) => {
    while (seen < until && index < text.length) {
      const char = String.fromCodePoint(text.codePointAt(index)!);
      seen += foldedLength(char);
      index += char.length;
    }
    return index;
  };
  const from = advance(at);
  const to = advance(at + wanted.length);
  // Cut at spaces, so the piece starts and ends with whole words.
  const start = from <= before ? 0 : text.indexOf(' ', from - before) + 1;
  const safeStart = start === 0 && from > before ? from : Math.min(start, from);
  const last = to + after >= text.length ? text.length : text.lastIndexOf(' ', to + after);
  const end = Math.max(to, last);
  return [`${safeStart > 0 ? '…' : ''}${text.slice(safeStart, from)}`, text.slice(from, to), `${text.slice(to, end)}${end < text.length ? '…' : ''}`];
}
