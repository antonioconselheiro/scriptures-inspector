import { HolyViewerUnderline, underlinePieces } from './holy-viewer-underlines';

describe('Holy Viewer underlines', () => {
  const original: HolyViewerUnderline = {
    kind: 'original', book: 'GEN', chapter: 1, verse: 1, source: 's',
    start: 0, end: 1, label: 'a', associations: ['s:GEN:1:1:0']
  };
  const translation: HolyViewerUnderline = {
    kind: 'translation', book: 'GEN', chapter: 1, verse: 1, source: 's', target: 't',
    start: 1, end: 4, label: 'bcd'
  };

  it('propagates segment associations and applies independent exact translation ranges', () => {
    const pieces = [
      { text: 'abc', associations: ['s:GEN:1:1:0'] },
      { text: 'def', associations: [] }
    ];
    const context = { book: 'GEN', chapter: 1, verse: 1, source: 's', target: 't', translation: true };
    expect(underlinePieces(pieces, [original, translation], context).map(piece => [piece.text, piece.underlined]))
      .toEqual([['a', true], ['bc', true], ['d', true], ['ef', false]]);
    expect(underlinePieces(pieces, [translation], { ...context, target: 'other' }).every(piece => !piece.underlined)).toBeTrue();
    expect(underlinePieces(pieces, [translation], { ...context, translation: false }).every(piece => !piece.underlined)).toBeTrue();
    expect(underlinePieces(pieces, [original], { ...context, book: 'EXO' }).every(piece => !piece.underlined)).toBeTrue();
  });
});
