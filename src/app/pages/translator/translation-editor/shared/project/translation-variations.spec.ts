import { addVariationSuggestion, composeVariationPieces, suggestionSource } from './translation-variations';

describe('variation suggestions', () => {
  it('allows multiple values per source but avoids duplicate pairs', () => {
    const book = { chapters: [], variations: { v: { name: 'V' } } };
    expect(suggestionSource('12-word-with-hyphen')).toBe('word-with-hyphen');
    expect(addVariationSuggestion(book, 'v', 'word', 'one')).toBeTrue();
    expect(addVariationSuggestion(book, 'v', 'word', 'two')).toBeTrue();
    expect(addVariationSuggestion(book, 'v', 'word', 'one')).toBeFalse();
    expect(addVariationSuggestion(book, 'v', '', 'value')).toBeFalse();
  });
});

describe('variation piece composition', () => {
  const selected = [{ id: 'numbers', mode: 'overwrite' as const }];

  it('joins numbers by trimming ASCII whitespace across empty and separator pieces', () => {
    const pieces = [
      { text: '1 \t', variations: {} },
      { text: 'and', variations: { numbers: { trim: true as const } } },
      { text: '\r\n', variations: {} },
      { text: '', variations: {} },
      { text: ' 6 ', variations: {} },
      { text: 'and', variations: { numbers: { trim: true as const } } },
      { text: '\v\f2', variations: {} },
      { text: ' years', variations: {} }
    ];
    expect(composeVariationPieces(pieces, selected).map(piece => piece.text).join('')).toBe('162 years');
    expect(pieces[0].text).toBe('1 \t');
  });

  it('keeps separators for Empty and preserves literal whitespace values', () => {
    const pieces = [
      { text: 'A', variations: {} }, { text: ' ', variations: {} },
      { text: 'old', variations: { numbers: { empty: true as const } } },
      { text: ' ', variations: {} }, { text: 'B', variations: {} }
    ];
    expect(composeVariationPieces(pieces, selected).map(piece => piece.text).join('')).toBe('A  B');
    const literal = [{ text: 'old', variations: { numbers: { value: ' ' } } }];
    expect(composeVariationPieces(literal, selected)[0].text).toBe(' ');
  });

  it('does not trim non-ASCII word separators and honors last overwrite', () => {
    const pieces = [
      { text: 'A\u00a0', variations: {} },
      { text: 'old', variations: { numbers: { trim: true as const }, later: { value: 'X' } } },
      { text: '\u00a0B', variations: {} }
    ];
    expect(composeVariationPieces(pieces, selected).map(piece => piece.text).join('')).toBe('A\u00a0\u00a0B');
    expect(composeVariationPieces(pieces, [...selected, { id: 'later', mode: 'overwrite' }])
      .map(piece => piece.text).join('')).toBe('A\u00a0X\u00a0B');
    expect(composeVariationPieces(pieces, [{ id: 'numbers', mode: 'merge' }])
      .map(piece => piece.text).join('')).toBe('A\u00a0old\u00a0B');
  });
});
