export interface Keywords {
  /** Listings mentioning any of these are promoted, ranked by how many they mention. */
  include: string[];
  /** Listings mentioning any of these are hidden. */
  exclude: string[];
}

export const DEFAULT_KEYWORDS: Keywords = {
  include: ['loft', 'vaulted', 'concrete', 'ceiling', 'duplex'],
  exclude: ['hardwood', 'guest suite', 'guesthouse'],
};

/** Split user input on commas and newlines; trims, lowercases and dedupes. */
export function parseKeywordList(text: string): string[] {
  const out: string[] = [];
  for (const part of text.split(/[,\n]/)) {
    const word = part.trim().replace(/\s+/g, ' ').toLowerCase();
    if (word && !out.includes(word)) out.push(word);
  }
  return out;
}

const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/**
 * Returns a function listing which keywords appear in a text. Matching is
 * case-insensitive and anchored at the start of a word but open at the end,
 * so "loft" matches "Loft" and "lofts" but not "aloft", and "ceiling" matches
 * "ceilings". Spaces in a keyword also match hyphens ("guest suite" matches
 * "guest-suite").
 */
export function keywordMatcher(keywords: readonly string[]): (text: string) => string[] {
  const patterns = keywords.map((keyword) => ({
    keyword,
    re: new RegExp(`(?<![\\p{L}\\p{N}])${keyword.split(' ').map(escape).join('[\\s-]+')}`, 'iu'),
  }));
  return (text) => patterns.filter(({ re }) => re.test(text)).map(({ keyword }) => keyword);
}
