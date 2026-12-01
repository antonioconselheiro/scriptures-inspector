import { Injectable } from '@angular/core';
import { BookMetadataAttributes } from '@domain/book-metadata-attributes-model';
import { BookMetadataTarget } from '@domain/book-metadata-target-model';
import { Book } from '@domain/book-model';
import { CurrentBook } from '@domain/current-book-model';
import { CurrentChapter } from '@domain/current-chapter-model';
import { Language } from '@domain/language-model';
import { MorphemeType } from '@domain/morpheme-type';
import { ParsedPatterns } from '@domain/parsed-patterns-model';
import { DistinctPatternEntries, PatternsSerialized } from '@domain/patterns-serialized-model';
import { normalizeDistinctPatterns } from '@shared/project/normalize-distinct-patterns';
import { ScriptureVerseMetadataWord } from '@domain/scripture-verse-metadata-word-model';
import { SourceVerse } from '@domain/source-verse-model';
import { Word } from '@domain/word-model';
import { regexEscapeFn } from '@shared/system/regex-espace-fn';
import { SystemService } from '@shared/system/system-service';
import { ProjectDataService } from './project-data-service';
import { isWordOfGod } from '../scripture-presentation-core';
import { metadataVerseMatches } from './metadata-verse-matches';
import { SegmentationChanges } from '../segmentation-changes';

@Injectable({
  providedIn: 'root'
})
export class ProjectMetadataService {

  private readonly indexNotFound = -1;

  constructor(
    private dataService: ProjectDataService,
    private systemService: SystemService,
    private segmentationChanges: SegmentationChanges
  ) { }

  createWordMetadataIfNotExists(
    bookMetadata: BookMetadataTarget,
    sourceLanguage: Language,
    current: CurrentChapter,
    verse: SourceVerse,
    verseIndex: number,
    word: Word
  ): {
    [key: string]: ScriptureVerseMetadataWord;
  } {
    let chapterIndex = bookMetadata.chapters.findIndex(chapter =>
      chapter?.chapter === current.chapter
    );
    if (chapterIndex === this.indexNotFound) {
      chapterIndex = bookMetadata.chapters.length;
      bookMetadata.chapters.push({
        chapter: current.chapter,
        verses: []
      });
    }

    const verses = bookMetadata.chapters[chapterIndex].verses;
    let verseMetadata = verses.find(item => metadataVerseMatches(item?.verse, verse.verse));
    if (!verseMetadata) {
      const targetIndex = verseIndex >= 0 && !verses[verseIndex] ? verseIndex : verses.length;
      verseMetadata = {
        verse: verse.verse,
        metadata: {}
      };
      verses[targetIndex] = verseMetadata;
    }

    const metadata = verseMetadata.metadata || {};
    verseMetadata.metadata = metadata;

    word.segments.forEach(segment => {
      const key = this.dataService.castSegmentIntoMetadataIndexSerialized(sourceLanguage, segment);
      if (!metadata[key]) {
        metadata[key] = {
          segment: segment.word
        };
      }
    });

    return metadata;
  }

  removeUnusedMetadata(
    bookMetadata: BookMetadataTarget,
    sourceLanguage: Language,
    current: CurrentChapter,
    verse: SourceVerse,
    verseIndex: number,
    wordMatrix: Array<Word>,
    wordIndex: number
  ): void {
    const wordMetadata = this.createWordMetadataIfNotExists(bookMetadata, sourceLanguage, current, verse, verseIndex, wordMatrix[wordIndex]);
    const keys: Array<string> = [];

    wordMatrix.forEach(word => {
      word.segments.forEach(segment => {
        const normalized = sourceLanguage.normalizeFn ? sourceLanguage.normalizeFn(segment.word) : segment.word;
        keys.push(`${segment.index}-${normalized}`);
      });
    });

    Object.keys(wordMetadata).forEach(key => {
      if (!keys.includes(key)) {
        delete wordMetadata[key];
      }
    });

    this.systemService.triggerSaveCurrentBookMetadata(current);
  }

  // word of God methods
  setAsWordOfGod(
    checked: boolean,
    bookMetadata: BookMetadataTarget,
    sourceLanguage: Language,
    current: CurrentChapter,
    verse: SourceVerse,
    verseIndex: number,
    word: Word
  ): void {
    const wordMetadata = checked
      ? this.createWordMetadataIfNotExists(bookMetadata, sourceLanguage, current, verse, verseIndex, word)
      : bookMetadata.chapters.find(chapter => chapter?.chapter === current.chapter)?.verses
        .find(item => metadataVerseMatches(item?.verse, verse.verse))?.metadata;
    if (!wordMetadata) return;
    word.segments.forEach(segment => {
      const key = this.dataService.castSegmentIntoMetadataIndexSerialized(sourceLanguage, segment);
      if (checked) {
        wordMetadata[key].isWordOfGod = true;
      } else if (wordMetadata[key]) {
        delete wordMetadata[key].isWordOfGod;
      }
    });

    this.systemService.triggerSaveCurrentBookMetadata(current);
  }

  getScriptureMetadataWordOfGod(
    bookMetadata: BookMetadataTarget,
    sourceLanguage: Language,
    current: CurrentChapter,
    verseNumber: number,
    word: Word
  ): boolean {
    const metadata = bookMetadata.chapters
      ?.find(chapter => chapter?.chapter === current.chapter)?.verses
      ?.find(verse => metadataVerseMatches(verse?.verse, verseNumber))?.metadata;
    return isWordOfGod(
      metadata,
      word,
      segment => this.dataService.castSegmentIntoMetadataIndexSerialized(sourceLanguage, segment)
    );
  }

  //
  updateLexical(
    current: CurrentBook,
    bookMetadata: Book<BookMetadataAttributes, any>,
    language: Language,
    word: string,
    lexicalValue: string,
    morphemeConfigured: MorphemeType
  ): void {
    const normalizeFn = language.normalizeFn ? language.normalizeFn : (word: string) => word;
    const normalizedKey = normalizeFn(word);

    if (morphemeConfigured === 'root') {
      if (!bookMetadata.lexical[normalizedKey]) {
        if (lexicalValue.length) {
          bookMetadata.lexical[normalizedKey] = { value: lexicalValue };
        }
      } else {
        if (lexicalValue.length) {
          bookMetadata.lexical[normalizedKey].value = lexicalValue;
        } else {
          delete bookMetadata.lexical[normalizedKey].value;
          if (Object.keys(bookMetadata.lexical[normalizedKey]).length === 0) {
            delete bookMetadata.lexical[normalizedKey];
          }
        }
      }
    } else if (morphemeConfigured === 'prefix') {
      if (!bookMetadata.lexical[normalizedKey]) {
        bookMetadata.lexical[normalizedKey] = { prefix: lexicalValue };
      } else {
        bookMetadata.lexical[normalizedKey].prefix = lexicalValue;
      }
    } else if (morphemeConfigured === 'suffix') {
      if (!bookMetadata.lexical[normalizedKey]) {
        bookMetadata.lexical[normalizedKey] = { suffix: lexicalValue };
      } else {
        bookMetadata.lexical[normalizedKey].suffix = lexicalValue;
      }
    }

    this.segmentationChanges.lexicalChanged(bookMetadata.lexical);
    this.systemService.triggerSaveCurrentBookMetadata(current);
  }

  cleanLexical(
    current: CurrentBook,
    bookMetadata: Book<BookMetadataAttributes, any>,
    wordMatrix: Array<Word>,
    language: Language
  ): void {
    wordMatrix.forEach(word => {
      word.segments.forEach(segment => {
        delete bookMetadata.lexical[language.normalizeFn ? language.normalizeFn(segment.word) : segment.word];
      });
    });

    this.segmentationChanges.lexicalChanged(bookMetadata.lexical);
    this.systemService.triggerSaveCurrentBookMetadata(current);
  }

  cleanWordOfGodFromVerse(
    bookMetadata: BookMetadataTarget,
    current: CurrentChapter,
    verseNumber: number
  ): void {
    const chapterIndex = bookMetadata.chapters.findIndex(chapter =>
      chapter?.chapter === current.chapter
    );

    if (
      chapterIndex === this.indexNotFound ||
      !bookMetadata.chapters[chapterIndex] ||
      !bookMetadata.chapters[chapterIndex].verses
    ) {
      return;
    }

    const verse = bookMetadata.chapters[chapterIndex].verses
      .find(item => metadataVerseMatches(item?.verse, verseNumber));
    const metadata = verse?.metadata;
    if (!metadata) {
      return;
    }

    Object.keys(metadata).forEach(key => {
      delete metadata[key].isWordOfGod;
    });

    this.systemService.triggerSaveCurrentBookMetadata(current);
  }

  prefetchMatcherFn(language: Language, pattern: string): string {
    const normalizedPattern = regexEscapeFn(pattern);

    if (language.prefetchMatcherFn) {
      return language.prefetchMatcherFn(normalizedPattern);
    }

    return normalizedPattern;
  }

  parsePattern(
    serialized: PatternsSerialized,
    language: Language
  ): ParsedPatterns {
    const normalize = language.normalizeFn ?? ((text: string) => text);
    normalizeDistinctPatterns(serialized);
    const parseDistinct = (entries: DistinctPatternEntries) => new Map(
      Object.entries(entries).map(([segment, pattern]) => [
        normalize(segment),
        {
          ...(pattern.prefix !== undefined ? { prefix: normalize(pattern.prefix) } : {}),
          ...(pattern.suffix !== undefined ? { suffix: normalize(pattern.suffix) } : {})
        }
      ])
    );
    const distinct = {
      segment: parseDistinct(serialized.distinct?.segment ?? {}),
      word: parseDistinct(serialized.distinct?.word ?? {})
    };
    const prefix = new Map<string, RegExp>(
      serialized.prefix.map(pattern => [
        pattern,
        new RegExp(
          `^${this.prefetchMatcherFn(language, pattern)}`,
          'u'
        )
      ])
    );

    const suffix = new Map<string, RegExp>(
      serialized.suffix.map(pattern => [
        pattern,
        new RegExp(
          `${this.prefetchMatcherFn(language, pattern)}$`,
          'u'
        )
      ])
    );

    const lexeme = new Map<string, RegExp>(
      serialized.lexeme.map(pattern => [
        pattern,
        new RegExp(
          `^${this.prefetchMatcherFn(language, pattern)}$`,
          'u'
        )
      ])
    );

    return {
      distinct,
      prefix,
      suffix,
      lexeme
    };
  }
}
