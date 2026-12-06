export interface PassagePosition {
  chapter: number;
  verse: number;
}

export interface PassagePart {
  chapter: number;
  start: number | null;
  end: number | null;
}

export function parsePassage(text: string): PassagePart[] {
  if (!text.trim()) throw new Error('Enter a passage reference.');
  const parts: PassagePart[] = [];
  for (const token of text.split(';')) {
    const match = /^\s*([1-9]\d*)(?::([1-9]\d*)(?:\s*-\s*([1-9]\d*))?)?\s*$/.exec(token);
    if (!match) throw new Error('Use chapter, chapter:verse, or chapter:first-last, separated by semicolons.');
    const chapter = Number(match[1]);
    const start = match[2] ? Number(match[2]) : null;
    const end = match[3] ? Number(match[3]) : start;
    if (![chapter, ...(start === null ? [] : [start, end!])].every(Number.isSafeInteger)) {
      throw new Error('Chapter and verse numbers are too large.');
    }
    if (start !== null && end! < start) throw new Error('Verse ranges must be in ascending order.');
    const previous = parts.at(-1);
    if (previous && (chapter < previous.chapter || (chapter === previous.chapter &&
      (previous.end === null || start === null || start <= previous.end)))) {
      throw new Error('Passages must be in ascending order and must not overlap.');
    }
    parts.push({ chapter, start, end });
  }
  return parts;
}

export function passageIncludes(parts: PassagePart[], position: PassagePosition): boolean {
  return parts.some(part => part.chapter === position.chapter &&
    (part.start === null || (position.verse >= part.start && position.verse <= part.end!)));
}

export function validatePassage(text: string, available: PassagePosition[]): string {
  try {
    const parts = parsePassage(text);
    for (const part of parts) {
      const verses = available.filter(item => item.chapter === part.chapter);
      if (!verses.length) return `Chapter ${part.chapter} is not available in this book.`;
      if (part.start !== null && (!verses.some(item => item.verse === part.start)
        || !verses.some(item => item.verse === part.end))) {
        return `The endpoints of ${part.chapter}:${part.start}-${part.end} must exist in this book.`;
      }
    }
    return '';
  } catch (error) {
    return error instanceof Error ? error.message : String(error);
  }
}
