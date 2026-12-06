export interface HolyViewerUnderline {
  kind: 'original' | 'translation';
  book: string;
  chapter: number;
  verse: number;
  source: string;
  target?: string;
  start: number;
  end: number;
  label: string;
  associations?: string[];
}

export interface UnderlineContext {
  book: string;
  chapter: number;
  verse: number;
  source: string;
  target?: string;
  translation: boolean;
}

export function underlinePieces<T extends { text: string; associations?: string[] }>(
  pieces: T[], highlights: HolyViewerUnderline[], context: UnderlineContext
): Array<T & { underlined: boolean }> {
  const original = new Set(highlights.filter(item => item.kind === 'original' && item.book === context.book)
    .flatMap(item => item.associations ?? []));
  const ranges = context.translation ? highlights.filter(item =>
    item.kind === 'translation' && item.book === context.book && item.chapter === context.chapter
    && item.verse === context.verse && item.source === context.source && item.target === context.target
  ) : [];
  let offset = 0;
  return pieces.flatMap(piece => {
    const start = offset;
    offset += piece.text.length;
    const associated = piece.associations?.some(id => original.has(id)) ?? false;
    const boundaries = new Set([0, piece.text.length]);
    for (const range of ranges) {
      if (range.start < offset && range.end > start) {
        boundaries.add(Math.max(0, range.start - start));
        boundaries.add(Math.min(piece.text.length, range.end - start));
      }
    }
    const indexes = [...boundaries].sort((a, b) => a - b);
    if (!piece.text.length) return [{ ...piece, underlined: false }];
    return indexes.slice(0, -1).map((index, i) => ({
      ...piece,
      text: piece.text.slice(index, indexes[i + 1]),
      underlined: associated || ranges.some(range => range.start < start + indexes[i + 1] && range.end > start + index)
    }));
  });
}

export function isHolyViewerUnderline(value: unknown): value is HolyViewerUnderline {
  if (!value || typeof value !== 'object') return false;
  const item = value as Record<string, unknown>;
  return (item['kind'] === 'original' || item['kind'] === 'translation')
    && typeof item['book'] === 'string' && typeof item['source'] === 'string'
    && Number.isSafeInteger(item['chapter']) && Number(item['chapter']) > 0
    && Number.isSafeInteger(item['verse']) && Number(item['verse']) > 0
    && Number.isSafeInteger(item['start']) && Number(item['start']) >= 0
    && Number.isSafeInteger(item['end']) && Number(item['end']) > Number(item['start'])
    && typeof item['label'] === 'string'
    && (item['kind'] === 'translation'
      ? typeof item['target'] === 'string'
      : Array.isArray(item['associations']) && item['associations'].length > 0
        && item['associations'].every((id: unknown) => typeof id === 'string'));
}
