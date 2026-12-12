import { describe, expect, test } from 'bun:test';
import { keywordMatcher, parseKeywordList } from './keywords';

describe('parseKeywordList', () => {
  test('splits on commas and newlines, trims, lowercases, dedupes', () => {
    expect(parseKeywordList(' Loft, vaulted\nCONCRETE,, loft ,guest   suite ')).toEqual([
      'loft',
      'vaulted',
      'concrete',
      'guest suite',
    ]);
  });
});

describe('keywordMatcher', () => {
  const find = keywordMatcher(['loft', 'ceiling', 'guest suite', 'guesthouse']);

  test('is case-insensitive and allows plural/suffixed forms', () => {
    expect(find('Sunny LOFTS with high ceilings')).toEqual(['loft', 'ceiling']);
  });

  test('anchors at the start of a word', () => {
    expect(find('Stay aloft in the clouds')).toEqual([]);
  });

  test('lets spaces in a keyword match hyphens and runs of whitespace', () => {
    expect(find('a private guest-suite')).toEqual(['guest suite']);
    expect(find('a private guest\n suite')).toEqual(['guest suite']);
    expect(find('a cozy guesthouse')).toEqual(['guesthouse']);
  });

  test('escapes regex characters in keywords', () => {
    expect(keywordMatcher(['a+b (c)'])('try a+b (c) now')).toEqual(['a+b (c)']);
  });

  test('empty keyword list matches nothing', () => {
    expect(keywordMatcher([])('anything')).toEqual([]);
  });
});
