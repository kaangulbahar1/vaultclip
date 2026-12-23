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
