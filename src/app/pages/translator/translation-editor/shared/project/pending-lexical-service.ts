import { Injectable } from '@angular/core';
import { BookMetadataAttributes } from '@domain/book-metadata-attributes-model';
import { Language } from '@domain/language-model';
import { MorphemeType } from '@domain/morpheme-type';
import { ParsedPatterns } from '@domain/parsed-patterns-model';
import { SourceBook } from '@domain/source-book-model';
import { isPendingLexical } from './pending-lexical';
import { ProjectDataService } from './project-data-service';
import { ProjectMetadataService } from './project-metadata-service';

export interface PendingLexicalField {
  verse: number;
  wordIndex: number;
  segmentIndex: number;
  segment: string;
  key: string;
  morpheme: MorphemeType;
  lexicalRule: MorphemeType;
  pending: boolean;
}

@Injectable({ providedIn: 'root' })
export class PendingLexicalService {
  constructor(
    private dataService: ProjectDataService,
    private metadataService: ProjectMetadataService
  ) {}

  fields(
    chapter: SourceBook['chapters'][number],
    metadata: BookMetadataAttributes,
    language: Language,
    patterns: ParsedPatterns
  ): PendingLexicalField[] {
    const normalize = language.normalizeFn ?? ((value: string) => value);
    return chapter.verses.flatMap(verse =>
      this.dataService.splitIntoMatrix(language, patterns, verse.text).flatMap((word, wordIndex) =>
        word.segments.map(segment => {
          const lexical = this.dataService.getLexical(metadata, language, segment.word, segment.morpheme);
          return {
            verse: verse.verse,
            wordIndex,
            segmentIndex: segment.index,
            segment: segment.word,
            key: normalize(segment.word),
            morpheme: segment.morpheme,
            lexicalRule: lexical.config,
            pending: isPendingLexical(lexical.value)
          };
        })
      )
    );
  }

  countByChapter(source: SourceBook, metadata: BookMetadataAttributes, language: Language): Array<{
    chapter: number;
    pending: number;
  }> {
    const patterns = this.metadataService.parsePattern(metadata.patterns, language);
    return source.chapters.map(chapter => ({
      chapter: chapter.chapter,
      pending: this.fields(chapter, metadata, language, patterns).filter(field => field.pending).length
    }));
  }
}
