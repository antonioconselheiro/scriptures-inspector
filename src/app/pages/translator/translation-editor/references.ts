import { Project } from '@domain/project-model';
import { ProjectData } from '@domain/project-data-model';
import { ProjectStructureMetadata } from '@domain/project-structure-metadata-model';
import { SourceBook } from '@domain/source-book-model';

const graphemeSegmenter = new Intl.Segmenter(undefined, { granularity: 'grapheme' });

export interface Reference {
  chapter: number;
  verse: number;
  offset: number;
  text: string;
  before: string;
  match: string;
  after: string;
  destination?: { chapter: number; verse: number };
}

export function findReferences(
  book: SourceBook, term: string, normalize: (text: string) => string
): Reference[] {
  const needle = normalize(term);
  if (!needle) {
    return [];
  }
  const references: Reference[] = [];
  for (const chapter of book.chapters) {
    for (const verse of chapter.verses) {
      const text = normalize(verse.text);
      let offset = text.indexOf(needle);
      if (offset === -1) {
        continue;
      }
      const graphemes = Array.from(graphemeSegmenter.segment(verse.text));
      const normalizedEnds = graphemes.map(grapheme =>
        normalize(verse.text.slice(0, grapheme.index + grapheme.segment.length)).length
      );
      while (offset !== -1) {
        const start = normalizedEnds.findIndex(end => end > offset);
        const end = normalizedEnds.findIndex(value => value >= offset + needle.length);
        if (start < 0 || end < start) {
          throw new Error('Unable to map normalized reference to source text');
        }
        const originalStart = graphemes[start].index;
        const originalEnd = graphemes[end].index + graphemes[end].segment.length;
        references.push({
          chapter: chapter.chapter, verse: verse.verse, offset, text: verse.text,
          before: verse.text.slice(0, originalStart),
          match: verse.text.slice(originalStart, originalEnd),
          after: verse.text.slice(originalEnd)
        });
        offset = text.indexOf(needle, offset + 1);
      }
    }
  }
  return references;
}

export function mapReferenceDestinations(
  references: Reference[], source: string, project: Project, data: ProjectData,
  books: { readonly [source: string]: SourceBook | undefined }
): void {
  const destinations = new Map<string, { chapter: number; verse: number }>();
  const visit = (
    structure: ProjectStructureMetadata, chapter: number, verse: number,
    destination: { chapter: number; verse: number }
  ): void => {
    if (structure.source === source && !destinations.has(`${chapter}:${verse}`)) {
      destinations.set(`${chapter}:${verse}`, destination);
    }
    for (const child of structure.interlinear ?? []) {
      const mapping = data[child.interlinearTarget]?.[structure.source]?.chapters
        ?.find(item => item?.origin === chapter);
      const mappedVerse = mapping?.verses?.find(item =>
        (item?.originChapter === undefined || item.originChapter === chapter) && item?.originVerse === verse
      );
      const childChapter = mappedVerse?.chapter ?? chapter;
      const childVerse = mappedVerse?.verse ?? verse;
      const exists = books[child.source]?.chapters.find(item => item.chapter === childChapter)
        ?.verses.some(item => item.verse === childVerse);
      if (exists) {
        visit(child, childChapter, childVerse, destination);
      }
    }
  };
  for (const structure of project.structures) {
    for (const chapter of books[structure.source]?.chapters ?? []) {
      for (const verse of chapter.verses) {
        visit(structure, chapter.chapter, verse.verse, { chapter: chapter.chapter, verse: verse.verse });
      }
    }
  }
  for (const reference of references) {
    reference.destination = destinations.get(`${reference.chapter}:${reference.verse}`);
  }
}

export function findReferenceField(
  root: HTMLElement, source: string, chapter: number, verse: number, offset: number,
  termLength: number, verseText: string, normalize: (text: string) => string
): HTMLInputElement | null {
  const text = normalize(verseText);
  for (const section of root.querySelectorAll<HTMLElement>('app-scripture-metadata-component')) {
    if (section.dataset['referenceSource'] !== source
      || Number(section.dataset['referenceChapter']) !== chapter
      || Number(section.dataset['referenceVerse']) !== verse) {
      continue;
    }
    let position = 0;
    for (const field of section.querySelectorAll<HTMLInputElement>('input[name^="fieldLexical"]')) {
      if (field.closest('app-scripture-metadata-component') !== section) {
        continue;
      }
      const segment = normalize(field.placeholder);
      if (!segment) {
        continue;
      }
      const start = text.indexOf(segment, position);
      if (start < 0) {
        break;
      }
      const end = start + segment.length;
      if (offset < end && offset + termLength > start) {
        return field;
      }
      position = end;
    }
  }
  return null;
}
