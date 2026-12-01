import { PatternsSerialized } from '@domain/patterns-serialized-model';
import { normalizeDistinctPatterns } from './normalize-distinct-patterns';

describe('normalizeDistinctPatterns', () => {
  it('migrates legacy segment and word rules without confusing reserved context names', () => {
    const patterns: PatternsSerialized = JSON.parse(JSON.stringify({
      distinct: { word: { suffix: 'd' }, segment: { prefix: 's' }, careful: { suffix: 'ful' } },
      wordDistinct: { 'לָהֶ֜ם': { suffix: 'ם' } },
      prefix: [], suffix: [], lexeme: []
    }));
    normalizeDistinctPatterns(patterns);
    expect(patterns.distinct).toEqual({
      segment: { word: { suffix: 'd' }, segment: { prefix: 's' }, careful: { suffix: 'ful' } },
      word: { 'לָהֶ֜ם': { suffix: 'ם' } }
    });
    expect('wordDistinct' in patterns).toBeFalse();
    const serialized = JSON.stringify(patterns);
    normalizeDistinctPatterns(patterns);
    expect(JSON.stringify(patterns)).toBe(serialized);
  });

  it('merges grouped and legacy rules without discarding either scope', () => {
    const patterns: PatternsSerialized = JSON.parse(JSON.stringify({
      distinct: { word: { abc: { prefix: 'a' } }, segment: { abc: { suffix: 'c' } } },
      wordDistinct: { abc: { suffix: 'c' } },
      prefix: [], suffix: [], lexeme: []
    }));
    normalizeDistinctPatterns(patterns);
    expect(patterns.distinct).toEqual({
      word: { abc: { prefix: 'a', suffix: 'c' } },
      segment: { abc: { suffix: 'c' } }
    });
  });

  it('rejects conflicts and invalid data without modifying the original', () => {
    const patterns: PatternsSerialized = JSON.parse(JSON.stringify({
      distinct: { word: { abc: { prefix: 'a' } } },
      wordDistinct: { abc: { prefix: 'ab' } },
      prefix: [], suffix: [], lexeme: []
    }));
    const original = JSON.stringify(patterns);
    expect(() => normalizeDistinctPatterns(patterns)).toThrowError(/Conflicting distinct patterns/);
    expect(JSON.stringify(patterns)).toBe(original);
    const invalid: PatternsSerialized = JSON.parse('{"distinct":{"word":{"abc":{"suffix":42}}},"prefix":[],"suffix":[],"lexeme":[]}');
    expect(() => normalizeDistinctPatterns(invalid)).toThrowError(/Invalid distinct pattern/);
  });
});
