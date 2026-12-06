import { parsePassage, passageIncludes, validatePassage } from './passage-reference';

describe('passage references', () => {
  const positions = [
    { chapter: 2, verse: 1 }, { chapter: 2, verse: 2 }, { chapter: 2, verse: 8 },
    { chapter: 3, verse: 1 }, { chapter: 3, verse: 7 }
  ];

  it('parses ordered chapters, verses and ranges', () => {
    const parts = parsePassage('2:1-2; 2:8; 3:1; 3:7');
    expect(positions.filter(position => passageIncludes(parts, position))).toEqual(positions);
    expect(passageIncludes(parsePassage('2; 3:7'), positions[1])).toBeTrue();
    expect(validatePassage('2:1; 2:8; 3:1; 3:7', positions)).toBe('');
  });

  it('rejects invalid, unordered, overlapping, and unavailable references', () => {
    for (const text of ['', '2:0', '2:1;', '2:2-1', '3:1; 2:1', '2:1-2; 2:2', '2; 2:1',
      '2:1; 2', '2:99', '4', '99999999999999999999:1', '2:1 | 3:1', '2:1; GEN 3:1']) {
      expect(validatePassage(text, positions)).withContext(text).not.toBe('');
    }
  });
});
