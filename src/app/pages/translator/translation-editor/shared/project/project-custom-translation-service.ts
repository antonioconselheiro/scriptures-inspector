import { Injectable } from '@angular/core';
import { BookIndexes } from '@domain/book-indexes-model';
import { BookMetadataTarget } from '@domain/book-metadata-target-model';
import { BookTranslationTargetMetadata } from '@domain/book-translation-target-metadata-model';
import { BookTranslationTarget } from '@domain/book-translation-target-model';
import { BookVerse } from '@domain/book-verse-model';
import { BookVerseTranslationTarget } from '@domain/book-verse-translation-target-model';
import { BookVerseTranslationTargetVariation } from '@domain/book-verse-translation-target-variation-model';
import { BookVerseTranslationTargetVariations } from '@domain/book-verse-translation-target-variations-model';
import { CurrentChapter } from '@domain/current-chapter-model';
import { InterlinearBookTarget } from '@domain/interlinear-book-target-model';
import { Language } from '@domain/language-model';
import { ParsedBookMetadata } from '@domain/parsed-book-metadata-model';
import { SourceBook } from '@domain/source-book-model';
import { SourceVerse } from '@domain/source-verse-model';
import { TranslationWordSegment } from '@domain/translation-word-segment-model';
import { SystemService } from '@shared/system/system-service';
import { ProjectDataService } from './project-data-service';
import {
  getCustomTranslationPresentationColor,
  getSerializedSegmentIndex
} from '../scripture-presentation-core';

@Injectable({
  providedIn: 'root'
})
export class ProjectCustomTranslationService {

  private readonly indexNotFound = -1;

  constructor(
    private dataService: ProjectDataService,
    private systemService: SystemService
  ) { }

  getTranslationIndexes(
    sourceBook: SourceBook,
    current: CurrentChapter,
    sourceVerse: SourceVerse
  ): BookIndexes {
    const chapterIndex = sourceBook.chapters?.findIndex(chapter =>
      chapter?.chapter === current.chapter
    ) ?? this.indexNotFound;
    const verseIndex = chapterIndex === this.indexNotFound
      ? this.indexNotFound
      : sourceBook.chapters[chapterIndex]?.verses?.findIndex(verse =>
        verse?.verse === sourceVerse.verse
      ) ?? this.indexNotFound;
    return {
      chapterIndex,
      verseIndex
    };
  }

  private createCustomTranslationStructureIfNotExists(
    sourceBook: SourceBook,
    sourceVerse: SourceVerse,
    customTranslation: BookTranslationTarget,
    current: CurrentChapter
  ): Array<BookTranslationTargetMetadata> {
    const { chapterIndex, verseIndex } = this.getTranslationIndexes(sourceBook, current, sourceVerse);

    if (!customTranslation.chapters[chapterIndex]) {
      customTranslation.chapters[chapterIndex] = {
        chapter: current.chapter,
        verses: []
      };
    }

    if (!customTranslation.chapters[chapterIndex].verses[verseIndex]) {
      customTranslation.chapters[chapterIndex].verses[verseIndex] = this.factoryCustomTranslationVerse(sourceVerse);
    }

    const metadata = customTranslation.chapters[chapterIndex].verses[verseIndex].metadata || [];
    customTranslation.chapters[chapterIndex].verses[verseIndex].metadata = metadata;

    return metadata;
  }

  private derivateTranslationToCustom(
    sourceBook: SourceBook,
    sourceVerse: SourceVerse,
    sourceLanguage: Language,
    parsedBookMetadata: ParsedBookMetadata,
    customTranslation: BookTranslationTarget,
    current: CurrentChapter
  ): void {
    const { chapterIndex, verseIndex } = this.getTranslationIndexes(sourceBook, current, sourceVerse);
    this.createCustomTranslationStructureIfNotExists(sourceBook, sourceVerse, customTranslation, current);
    
    if (chapterIndex !== this.indexNotFound) {
      const customVerse = customTranslation.chapters[chapterIndex].verses[verseIndex];
      const lexicalList: Array<string> = [];
      const wordMatrix = this.dataService
        .splitIntoMatrix(sourceLanguage, parsedBookMetadata.patterns, sourceVerse.text);

      wordMatrix.forEach(word => {
        word.segments.forEach(segment => {
          lexicalList.push(this.dataService.getLexical(parsedBookMetadata, sourceLanguage, segment.word, segment.morpheme).value);
        });
      });
  
      customVerse.text = lexicalList.join(' ').replace(/ {2,}/g, ' ');
      customVerse.metadata = lexicalList.map(lexical => { return { size: lexical.length, value: '' } });
  
      this.systemService.triggerSaveCurrentBookTranslations(current);
    }
  }

  private derivateInterlinearToCustom(
    sourceBook: SourceBook,
    sourceVerse: SourceVerse,
    sourceLanguage: Language,
    translationLanguage: Language,
    parsedBookMetadata: ParsedBookMetadata,
    customTranslation: BookTranslationTarget,
    current: CurrentChapter
  ): void {
    const { chapterIndex, verseIndex } = this.getTranslationIndexes(sourceBook, current, sourceVerse);
    const metadata = this.createCustomTranslationStructureIfNotExists(sourceBook, sourceVerse, customTranslation, current);

    if (chapterIndex !== this.indexNotFound) {
      const customTranslationObj = customTranslation.chapters[chapterIndex].verses[verseIndex];
      const customTranslationSplitted = this.splitCustomTranslation(customTranslationObj);
      const wordMatrix = this.dataService
        .splitIntoMatrix(sourceLanguage, parsedBookMetadata.patterns, sourceVerse.text);

      wordMatrix.forEach(word => {
        word.segments.forEach(segment => {
          const { value } = this.dataService.getLexical(parsedBookMetadata, sourceLanguage, segment.word, segment.morpheme);

          if (customTranslationSplitted[segment.index].segment === value) {
            metadata[segment.index].value = this.dataService.castSegmentIntoMetadataIndexSerialized(translationLanguage, segment);
          }
        });
      });
  
      this.systemService.triggerSaveCurrentBookTranslations(current);
    }
  }

  splitCustomTranslation(customTranslationObj: BookVerse<{
    text: string;
    metadata: Array<BookTranslationTargetMetadata>;
  }>): Array<TranslationWordSegment> {
    const sentenceList: Array<TranslationWordSegment> = [];
    let start = 0;
    customTranslationObj.metadata.forEach(metadata => {
      const fragment = customTranslationObj.text.slice(start, start + metadata.size);
      const sentence: TranslationWordSegment = {
        segment: fragment
      };

      sentenceList.push(sentence);
      start += metadata.size;

      const [startSpaces] = customTranslationObj.text.slice(start).match(/^[ ]*/) || [''];
      if (startSpaces.length) {
        sentence.hasTrailingSpace = true;
      }
      start += startSpaces.length;
    });

    const finalSentence = customTranslationObj.text.slice(start).trim();
    if (finalSentence.length) {
      sentenceList.push({ segment: finalSentence });
    }

    return sentenceList;
  }

  splitCustomTranslationWithVariations(
    customTranslation: BookTranslationTarget,
    indexes: BookIndexes
  ): {
    original: Array<TranslationWordSegment>,
    variations: Record<string, Array<TranslationWordSegment>>
  } {
    const customTranslationObj = customTranslation.chapters[indexes.chapterIndex]?.verses[indexes.verseIndex];
    if (!customTranslationObj) {
      return { original: [], variations: {} };
    }

    const original = this.splitCustomTranslation(customTranslationObj);
    const variations: Record<string, Array<TranslationWordSegment>> = {};
    Object.keys(customTranslation.variations).forEach(variationKey => {
      const variationConfig = customTranslationObj.variations[variationKey];
      if (variationConfig) {
        const metadataVariation = structuredClone(customTranslationObj.metadata);
        variations[variationKey] = this.splitCustomTranslation({ ...customTranslationObj, metadata: metadataVariation });
      } else {
        variations[variationKey] = original;
      }
    });

    return { original, variations };
  }

  onChangeWordSpan(
    current: CurrentChapter,  
    verse: { text: string; metadata: Array<BookTranslationTargetMetadata>; } | undefined,
    index: number,
    wordSpanEl: { value: string }
  ): void {
    if (!verse) {
      return;
    }

    let sizeNumber = Number(wordSpanEl.value);
    if (sizeNumber === 0) {
      if (verse.metadata[index]) {
        if (confirm('remove?')) {
          this.removeWordSpan(current, verse, index);
          return;
        }
      }
    }

    if (!verse.metadata[index]) {
      verse.metadata[index] = { size: sizeNumber, value: '' };
    } else {
      verse.metadata[index].size = sizeNumber;
    }

    this.systemService.triggerSaveCurrentBookTranslations(current);
  }

  removeWordSpan(
    current: CurrentChapter,
    verse: { metadata: Array<BookTranslationTargetMetadata> },
    index: number
  ): void {
    verse.metadata.splice(index, 1);
    this.systemService.triggerSaveCurrentBookTranslations(current);
  }

  shiftWordSpans(
    current: CurrentChapter,
    verse: { metadata: Array<BookTranslationTargetMetadata> },
    index: number,
    segmentCount: number,
    action: 'move' | 'return'
  ): void {
    const sizes = Array.from(
      { length: segmentCount - index },
      (_, offset) => verse.metadata[index + offset]?.size ?? 0
    );
    if (!sizes.length) {
      return;
    }

    const shifted = action === 'move'
      ? [sizes[0], ...sizes.slice(0, -1)]
      : [...sizes.slice(1), 0];
    shifted.forEach((size, offset) => {
      const position = index + offset;
      const metadata = verse.metadata[position];
      if (metadata) {
        metadata.size = size;
      } else if (size !== 0) {
        verse.metadata[position] = { size, value: '' };
      }
    });
    this.systemService.triggerSaveCurrentBookTranslations(current);
  }

  derivateAllToCustom(
    sourceBook: SourceBook,
    sourceVerse: SourceVerse,
    sourceLanguage: Language,
    translationLanguage: Language,
    parsedBookMetadata: ParsedBookMetadata,
    customTranslation: BookTranslationTarget,
    current: CurrentChapter,
  ): Promise<void> {
    return new Promise((resolve, reject) => {
      this.derivateTranslationToCustom(sourceBook, sourceVerse, sourceLanguage, parsedBookMetadata, customTranslation, current);
      setTimeout(() => {
        try {
          this.derivateInterlinearToCustom(
            sourceBook,
            sourceVerse,
            sourceLanguage,
            translationLanguage,
            parsedBookMetadata,
            customTranslation,
            current
          );
          resolve();
        } catch (error) {
          reject(error);
        }
      });
    });
  }

  getCustomTranslationVerse(
    sourceBook: SourceBook,
    customTranslation: BookTranslationTarget, current: CurrentChapter, sourceVerse: SourceVerse
  ): { text: string } | null {
    const { chapterIndex, verseIndex } = this.getTranslationIndexes(sourceBook, current, sourceVerse);

    return customTranslation.chapters[chapterIndex] &&
      customTranslation.chapters[chapterIndex].verses[verseIndex] || null;
  }

  updateCustomTranslation(
    sourceBook: SourceBook,
    sourceVerse: SourceVerse,
    input: { value: string },
    customTranslation: BookTranslationTarget,
    current: CurrentChapter
  ): void {
    const { chapterIndex, verseIndex } = this.getTranslationIndexes(sourceBook, current, sourceVerse);
    this.createCustomTranslationStructureIfNotExists(sourceBook, sourceVerse, customTranslation, current);
    const chapter = customTranslation.chapters[chapterIndex];

    if (chapter.verses[verseIndex]) {
      if (input.value) {
        chapter.verses[verseIndex].text = input.value;
      } else {
        chapter.verses[verseIndex] = this.factoryCustomTranslationVerse(sourceVerse);
      }
    } else {
      chapter.verses[verseIndex] = this.factoryCustomTranslationVerse(sourceVerse);
    }

    this.systemService.triggerSaveCurrentBookTranslations(current);
  }

  cleanCustomTranslation(
    sourceBook: SourceBook,
    input: { value: string },
    customTranslation: BookTranslationTarget,
    current: CurrentChapter,
    sourceVerse: SourceVerse
  ): void {
    const { chapterIndex, verseIndex } = this.getTranslationIndexes(sourceBook, current, sourceVerse);
    input.value = '';
    if (chapterIndex === this.indexNotFound) {
      return;
    }

    if (
      !customTranslation.chapters[chapterIndex] ||
      !customTranslation.chapters[chapterIndex].verses[verseIndex]
    ) {
      return;
    }

    customTranslation.chapters[chapterIndex].verses[verseIndex] = this.factoryCustomTranslationVerse(sourceVerse);
    this.systemService.triggerSaveCurrentBookTranslations(current);
  }

  factoryCustomTranslationVerse(sourceVerse: SourceVerse): BookVerseTranslationTarget {
    return {
      ...sourceVerse,
      variations: {},
      metadata: [],
      text: ''
    }
  }

  getCustomTranslationColor(
    sourceBook: SourceBook,
    customTranslation: BookTranslationTarget,
    interlinear: InterlinearBookTarget | undefined,
    current: CurrentChapter,
    sourceVerse: SourceVerse,
    wordIndex: number
  ): string {
    const { chapterIndex, verseIndex } = this.getTranslationIndexes(sourceBook, current, sourceVerse);

    if (
      chapterIndex === this.indexNotFound ||
      !customTranslation.chapters[chapterIndex] ||
      !customTranslation.chapters[chapterIndex].verses[verseIndex]
    ) {
      return '';
    }

    const translationMetadata = customTranslation.chapters[chapterIndex].verses[verseIndex]?.metadata;
    if (!translationMetadata) {
      return '';
    }

    if (interlinear) {
      const translationMetadataValue = translationMetadata[wordIndex]?.value || '';
      const translationWordIndex = getSerializedSegmentIndex(translationMetadataValue);
      if (translationWordIndex === null) {
        return '';
      }

      const interlinearSegmentOrigin = interlinear
        .chapters[chapterIndex]
        .verses[verseIndex]
        .words[Number(translationWordIndex)] || null;
      if (!interlinearSegmentOrigin) {
        return '';
      } else {
        return getCustomTranslationPresentationColor('', interlinearSegmentOrigin.originIndex);
      }
    } else {
      return getCustomTranslationPresentationColor(translationMetadata[wordIndex]?.value ?? '');
    }

    return '';
  }

  isWordOfGod(
    sourceBook: SourceBook,
    translationLanguage: Language,
    bookMetadata: BookMetadataTarget,
    customTranslation: BookTranslationTarget,
    interlinear: InterlinearBookTarget | undefined,
    current: CurrentChapter,
    sourceVerse: SourceVerse,
    wordIndex: number
  ): boolean {
    const { chapterIndex, verseIndex } = this.getTranslationIndexes(sourceBook, current, sourceVerse);
    if (chapterIndex === this.indexNotFound || verseIndex === this.indexNotFound) {
      return false;
    }

    const translationVerse = customTranslation.chapters[chapterIndex]?.verses[verseIndex];
    const translationMetadataValue = translationVerse?.metadata?.[wordIndex]?.value || '';
    if (!translationVerse) {
      return false;
    }

    let metadataChapterNumber = current.chapter;
    let metadataVerseNumber = sourceVerse.verse;
    let customTranslationMetadataKey = translationMetadataValue;

    if (interlinear) {
      const translationWordIndex = Number(translationMetadataValue.match(/^\d+/)?.[0]);
      if (!Number.isInteger(translationWordIndex)) {
        return false;
      }

      const interlinearChapter = interlinear.chapters?.find(chapter =>
        chapter?.chapter === current.chapter
      );
      const interlinearVerse = interlinearChapter?.verses?.find(verse =>
        verse?.verse === sourceVerse.verse
      );
      const interlinearSegmentOrigin = interlinearVerse?.words?.[translationWordIndex];
      if (!interlinearChapter || !interlinearVerse || !interlinearSegmentOrigin) {
        return false;
      }

      metadataChapterNumber = interlinearVerse.originChapter ?? interlinearChapter.origin;
      metadataVerseNumber = interlinearVerse.originVerse;
      customTranslationMetadataKey = this.dataService.castInterlinearWordTargetIntoMetadataIndexSerialized(translationLanguage, interlinearSegmentOrigin);
    }

    if (!customTranslationMetadataKey) {
      return false;
    }

    const metadataVerse = bookMetadata.chapters
      ?.find(chapter => chapter?.chapter === metadataChapterNumber)?.verses
      ?.find(verse => verse?.verse === metadataVerseNumber);
    const dataObj = metadataVerse?.metadata?.[customTranslationMetadataKey];
    if (!dataObj) {
      return false;
    }

    return dataObj.isWordOfGod || false;
  }

  getCustomTranslationInterlinearValue(
    sourceBook: SourceBook,
    customTranslation: BookTranslationTarget,
    current: CurrentChapter,
    sourceVerse: SourceVerse,
    wordSpanIndex: number
  ): string {
    const { chapterIndex, verseIndex } = this.getTranslationIndexes(sourceBook, current, sourceVerse);
    if (chapterIndex === this.indexNotFound || verseIndex === this.indexNotFound) {
      return '';
    }

    return customTranslation.chapters[chapterIndex]?.verses[verseIndex]?.metadata?.[wordSpanIndex]?.value || '';
  }

  saveCustomTranslationInterlinearMetadata(
    sourceBook: SourceBook,
    sourceVerse: SourceVerse,
    customTranslation: BookTranslationTarget,
    current: CurrentChapter,
    value: string,
    wordIndex: number
  ): void {
    const metadata = this.createCustomTranslationStructureIfNotExists(sourceBook, sourceVerse, customTranslation, current);
    if (metadata[wordIndex]) {
      metadata[wordIndex].value = value;
    } else {
      const { chapterIndex, verseIndex } = this.getTranslationIndexes(sourceBook, current, sourceVerse);
      const verse = customTranslation.chapters[chapterIndex].verses[verseIndex];
      const size = this.splitCustomTranslation(verse)[wordIndex]?.segment.length ?? 0;
      metadata[wordIndex] = { value, size };
    }

    this.systemService.triggerSaveCurrentBookTranslations(current);
  }

  getScriptureMetadataWordOfGodOverriding(
    sourceBook: SourceBook,
    translationLanguage: Language,
    bookMetadata: BookMetadataTarget,
    customTranslation: BookTranslationTarget,
    interlinear: InterlinearBookTarget | undefined,
    current: CurrentChapter,
    sourceVerse: SourceVerse,
    wordSpanIndex: number
  ): { checked: boolean, readonly: boolean } {
    const isWordOfGod = this.isWordOfGod(
      sourceBook,
      translationLanguage,
      bookMetadata,
      customTranslation,
      interlinear,
      current,
      sourceVerse,
      wordSpanIndex
    );

    if (isWordOfGod) {
      return {
        checked: true,
        readonly: true
      };
    }

    const { chapterIndex, verseIndex } = this.getTranslationIndexes(sourceBook, current, sourceVerse);
    if (chapterIndex === this.indexNotFound || verseIndex === this.indexNotFound) {
      return {
        checked: false,
        readonly: false
      };
    }

    const verses = customTranslation.chapters[chapterIndex]?.verses;
    if (verses && verses[verseIndex] && verses[verseIndex].metadata) {
      const metadata = verses[verseIndex].metadata;
      return {
        checked: metadata && metadata[wordSpanIndex]?.isWordOfGod || false,
        readonly: false
      };
    }

    return {
      checked: false,
      readonly: false
    };
  }

  setAsWordOfGodOverriding(
    sourceBook: SourceBook,
    sourceVerse: SourceVerse,
    customTranslation: BookTranslationTarget,
    current: CurrentChapter,
    value: boolean,
    wordIndex: number
  ): void {
    const metadata = this.createCustomTranslationStructureIfNotExists(sourceBook, sourceVerse, customTranslation, current);
    if (metadata[wordIndex]) {
      if (value) {
        metadata[wordIndex].isWordOfGod = true;
      } else {
        delete metadata[wordIndex].isWordOfGod;
      }
    } else if (value) {
      metadata[wordIndex] = {
        value: '',
        size: 0,
        isWordOfGod: true
      };
    }

    this.systemService.triggerSaveCurrentBookTranslations(current);
  }

  getVariation(
    translationWordSpanIndex: number,
    chapterVariations: BookVerseTranslationTargetVariations,
    variationId: string
  ): BookVerseTranslationTargetVariation | undefined {
    const translationWordSpanIndexString = String(translationWordSpanIndex);
    return chapterVariations[variationId] && chapterVariations[variationId][translationWordSpanIndexString];
  }

  getVariationDataListOptions(customTranslation: BookTranslationTarget, interlinearValue: string, variationId: string): Array<string> {
    const bookChapters = customTranslation.chapters;
    const suggestions = new Set<string>();

    if (interlinearValue) {
      const value = interlinearValue.replace(/^\d+\-/, '');
      bookChapters.forEach(chapter => {
        if (chapter?.verses?.length) {
          chapter.verses.forEach(chapterVerse => {
            if (chapterVerse && chapterVerse.variations) {
              const variationsRecord = chapterVerse.variations[variationId] || {};
              Object.keys(variationsRecord).forEach(key => {
                const metadata = chapterVerse.metadata[Number(key)];
                if (metadata && metadata.value) {
                  const thermValue = metadata.value.replace(/^\d+\-/, '');
                  if (thermValue === value) {
                    const suggestion = variationsRecord[key].value;
                    if (suggestion !== undefined) suggestions.add(suggestion);
                  }
                }
  
              });
            }
          });
        }
      });
    }

    return Array.from(suggestions);
  }

  updateVariationValue(
    current: CurrentChapter,
    translationWordSpanIndex: number,
    chapterVariations: BookVerseTranslationTargetVariations,
    variationId: string,
    value: string
  ): void {
    const translationWordSpanIndexString = String(translationWordSpanIndex);
    if (!chapterVariations[variationId]) {
      chapterVariations[variationId] = {};
    }

    if (value.length) {
      chapterVariations[variationId][translationWordSpanIndexString] = { value };
    } else {
      delete chapterVariations[variationId][translationWordSpanIndexString];
    }

    this.systemService.triggerSaveCurrentBookTranslations(current);
  }

  setVariationSpecial(
    current: CurrentChapter,
    translationWordSpanIndex: number,
    chapterVariations: BookVerseTranslationTargetVariations,
    variationId: string,
    mode: 'empty' | 'trim'
  ): void {
    const variations = chapterVariations[variationId] ??= {};
    variations[String(translationWordSpanIndex)] = mode === 'empty' ? { empty: true } : { trim: true };
    this.systemService.triggerSaveCurrentBookTranslations(current);
  }

  cleanInterlinear(
    sourceBook: SourceBook,
    customTranslation: BookTranslationTarget,
    current: CurrentChapter,
    sourceVerse: SourceVerse
  ): void {
    const { chapterIndex, verseIndex } = this.getTranslationIndexes(sourceBook, current, sourceVerse);

    if (
      !customTranslation.chapters[chapterIndex] ||
      !customTranslation.chapters[chapterIndex].verses[verseIndex]
    ) {
      return;
    }

    customTranslation.chapters[chapterIndex].verses[verseIndex].metadata.forEach(metadata => {
      metadata.value = '';
    });
  }
}
