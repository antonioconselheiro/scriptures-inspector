import { CommonModule } from '@angular/common';
import { ChangeDetectorRef, Component, HostListener, Input } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { BookIndexes } from '@domain/book-indexes-model';
import { BookMetadataAttributes } from '@domain/book-metadata-attributes-model';
import { Book } from '@domain/book-model';
import { BookTranslationTargetMetadata } from '@domain/book-translation-target-metadata-model';
import { BookTranslationTarget } from '@domain/book-translation-target-model';
import { BookVerseTranslationTargetVariation } from '@domain/book-verse-translation-target-variation-model';
import { BookVerseTranslationTargetVariations } from '@domain/book-verse-translation-target-variations-model';
import { CurrentChapter } from '@domain/current-chapter-model';
import { InterlinearBookTarget } from '@domain/interlinear-book-target-model';
import { InterlinearTarget } from '@domain/interlinear-target-model';
import { Language } from '@domain/language-model';
import { LanguageUnionType } from '@domain/language-union-type';
import { OriginToInterlinear } from '@domain/origin-to-interlinear-model';
import { ParsedBookMetadata } from '@domain/parsed-book-metadata-model';
import { ProjectData } from '@domain/project-data-model';
import { Project } from '@domain/project-model';
import { SourceBook } from '@domain/source-book-model';
import { SourceVerse } from '@domain/source-verse-model';
import { TranslationWordSegment } from '@domain/translation-word-segment-model';
import { Word } from '@domain/word-model';
import { WordSegment } from '@domain/word-segment-model';
import { AbstractInspectorDiretive } from '../shared/abstract-inspector-directive';
import { ProjectCustomTranslationService } from '../shared/project/project-custom-translation-service';
import { ProjectDataService } from '../shared/project/project-data-service';
import { ProjectInterlinearService } from '../shared/project/project-interlinear-service';
import { ProjectMetadataService } from '../shared/project/project-metadata-service';
import { PinRowDirective } from '../pin-row.directive';
import { CheckboxRangeSelectionDirective } from '../shared/checkbox-range-selection.directive';
import { InterlinearToolsContextMenu } from '../../interlinear-tools-context-menu/interlinear-tools-context-menu';
import { applyAssociationOperation, AssociationOperation } from '../shared/association-operations';
import { SegmentationChanges } from '../shared/segmentation-changes';
import { composeVariationPieces } from '../shared/project/translation-variations';
import { HorizontalWheelScrollDirective } from '../shared/horizontal-wheel-scroll.directive';

@Component({
  selector: 'app-custom-translation-component',
  imports: [
    CommonModule,
    FormsModule,
    PinRowDirective,
    CheckboxRangeSelectionDirective,
    HorizontalWheelScrollDirective
  ],
  templateUrl: './custom-translation-component.html',
  styleUrl: './custom-translation-component.scss'
})
export class CustomTranslationComponent extends AbstractInspectorDiretive {

  @Input({ required: true })
  project!: Project;

  @Input({ required: true })
  bookTarget!: Book<BookMetadataAttributes, any>;

  //  se está propriedade for inclusa, então é considerada uma tradução de uma tradução,
  // se não a tradução considera apenas o escrito original na propriedade 'data'
  @Input()
  interlinear?: InterlinearBookTarget;

  @Input()
  interlinearTarget?: InterlinearTarget;

  @Input()
  originToInterlinear: Array<OriginToInterlinear> = [];

  @Input()
  projectData: ProjectData = {};

  @Input()
  sourceBookRecord: { readonly [source: string]: SourceBook | undefined } = {};

  @Input({ required: true })
  translationLanguage!: LanguageUnionType;

  @Input({ required: true })
  current!: CurrentChapter;

  @Input({ required: true })
  parsedBook!: ParsedBookMetadata;

  @Input({ required: true })
  sourceBook!: SourceBook;

  @Input({ required: true })
  sourceVerse!: SourceVerse;

  @Input({ required: true })
  wordMatrix!: Array<Word>;

  @Input({ required: true })
  customTranslation!: BookTranslationTarget;

  @Input({ required: true })
  interlinearToolsRef!: InterlinearToolsContextMenu;

  minified = false;

  pipeUpdaterController = 0;
  variationMenu: { x: number; y: number; id: string; index: number } | null = null;

  @HostListener('document:click')
  @HostListener('document:keydown.escape')
  closeVariationMenu(): void {
    this.variationMenu = null;
  }

  private readonly relatedWordMatrixCache: Array<{
    language: Language;
    patterns: ParsedBookMetadata['patterns'];
    text: string;
    words: Array<Word>;
  }> = [];

  constructor(
    private cdr: ChangeDetectorRef,
    private dataService: ProjectDataService,
    protected metadataService: ProjectMetadataService,
    private customTranslationService: ProjectCustomTranslationService,
    private interlinearService: ProjectInterlinearService,
    segmentationChanges: SegmentationChanges
  ) {
    super(segmentationChanges);
  }

  getTranslationIndexes(): BookIndexes {
    return this.customTranslationService.getTranslationIndexes(this.sourceBook, this.current, this.sourceVerse);
  }

  splitCustomTranslationWithVariations(
    customTranslation: BookTranslationTarget,
    indexes: BookIndexes,
    pipeUpdaterController: number
  ): {
    original: Array<TranslationWordSegment>,
    variations: Record<string, Array<TranslationWordSegment>>
  } {
    pipeUpdaterController;
    return this.customTranslationService.splitCustomTranslationWithVariations(customTranslation, indexes);
  }

  onChangeWordSpan(
    verse: { text: string; metadata: Array<BookTranslationTargetMetadata>; } | undefined,
    index: number,
    wordSpanEl: { value: string }
  ): void {
    this.customTranslationService.onChangeWordSpan(this.current, verse, index, wordSpanEl);
  }

  openWordSpanTools(
    event: MouseEvent,
    verse: { metadata: Array<BookTranslationTargetMetadata> } | undefined,
    index: number,
    segmentCount: number
  ): void {
    if (!verse) {
      return;
    }

    event.preventDefault();
    const menu = this.interlinearToolsRef;
    menu.x = event.clientX;
    menu.y = event.clientY;
    menu.visible = true;
    menu.customActions = {
      moveOneToRight: () => this.updateWordSpans(verse, index, segmentCount, 'move'),
      returnOneToRight: () => this.updateWordSpans(verse, index, segmentCount, 'return')
    };
  }

  private updateWordSpans(
    verse: { metadata: Array<BookTranslationTargetMetadata> },
    index: number,
    segmentCount: number,
    action: 'move' | 'return'
  ): void {
    this.customTranslationService.shiftWordSpans(this.current, verse, index, segmentCount, action);
    this.pipeUpdaterController++;
  }

  derivateAllToCustom(): void {
    const current = confirm('overwrite verse translation and interlineares?');
    if (current) {
      this.customTranslationService.derivateAllToCustom(
        this.sourceBook,
        this.sourceVerse,
        this.getLanguageAttributes(this.translationLanguage),
        this.getLanguageAttributes(this.translationLanguage),
        this.parsedBook,
        this.customTranslation,
        this.current,
      ).then(() => this.cdr.detectChanges());
    }
  }

  updateCustomTranslation(input: HTMLInputElement): void {
    this.customTranslationService.updateCustomTranslation(
      this.sourceBook, this.sourceVerse, input, this.customTranslation, this.current
    );
  }

  getCustomTranslationVerse(): { text: string } | null {
    return this.customTranslationService.getCustomTranslationVerse(
      this.sourceBook, this.customTranslation, this.current, this.sourceVerse
    );
  }

  cleanCustomTranslation(input: HTMLInputElement): void {
    if (!confirm('clean custom translation on this verse?')) {
      return;
    }

    this.customTranslationService.cleanCustomTranslation(
      this.sourceBook, input, this.customTranslation, this.current, this.sourceVerse
    );
    this.pipeUpdaterController++;
  }

  cleanCustomTranslationVariation(
    variation: { id: string; name: string; },
    chapterVariations: BookVerseTranslationTargetVariations,
    splittedCustomTranslation: TranslationWordSegment[]
  ): void {
    if (!confirm(`clean variation "${variation.name}" on this verse?`)) {
      return;
    }

    for (let index = 0; index < splittedCustomTranslation.length; index++) {
      this.updateVariationValue(chapterVariations, variation.id, index, '');
    }
    this.pipeUpdaterController++;
  }

  isPunctuation(color: string, word: string): '' | null {
    return !color && /^\p{General_Category=Punctuation}+$/u.test(word) ? '' : null;
  }

  getCustomTranslationColor(
    wordIndex: number
  ): string {
    return this.customTranslationService.getCustomTranslationColor(
      this.sourceBook, this.customTranslation, this.interlinear, this.current, this.sourceVerse, wordIndex
    );
  }

  isCustomTranslationWordOfGod(wordIndex: number): boolean {
    const isWordOfGodOverriding = this.customTranslationService.getScriptureMetadataWordOfGodOverriding(
      this.sourceBook,
      this.getLanguageAttributes(this.translationLanguage),
      this.bookTarget,
      this.customTranslation,
      this.interlinear,
      this.current,
      this.sourceVerse,
      wordIndex
    );

    return isWordOfGodOverriding.checked || this.isWordOfGodFromRelatedSources(wordIndex);
  }

  private isWordOfGodFromRelatedSources(wordIndex: number): boolean {
    const translationValue = this.getCustomTranslationInterlinearValue(wordIndex);
    const currentWordIndex = Number(translationValue.match(/^\d+/)?.[0]);
    if (!Number.isInteger(currentWordIndex)) {
      return false;
    }

    const currentWord = this.wordMatrix.find(word =>
      word.segments.some(segment => segment.index === currentWordIndex)
    );
    if (currentWord && this.metadataService.getScriptureMetadataWordOfGod(
      this.bookTarget,
      this.getLanguageAttributes(this.translationLanguage),
      this.current,
      this.sourceVerse.verse,
      currentWord
    )) {
      return true;
    }

    if (!this.interlinearTarget) {
      return false;
    }

    for (const origin of this.originToInterlinear) {
      const originWordIndex = this.interlinearService.getOriginWordIndex(
        this.interlinearTarget,
        origin.structure.source,
        this.current,
        this.sourceVerse,
        currentWordIndex
      );
      const originVerseReference = this.interlinearService.getOriginVerseReference(
        this.interlinearTarget,
        origin.structure.source,
        this.current,
        this.sourceVerse
      );
      const originSourceBook = this.sourceBookRecord[origin.structure.source];

      if (originWordIndex === null || !originVerseReference || !originSourceBook) {
        continue;
      }

      const originChapter = originSourceBook.chapters.find(chapter =>
        chapter?.chapter === originVerseReference.chapter
      );
      const originVerseIndex = originChapter?.verses?.findIndex(verse =>
        verse?.verse === originVerseReference.verse
      ) ?? -1;
      const originVerse = originChapter?.verses?.[originVerseIndex];
      if (!originChapter || originVerseIndex < 0 || !originVerse) {
        continue;
      }

      const originMetadata = this.projectData[origin.structure.metadataTarget];
      const originLanguage = this.getLanguageAttributes(origin.language);
      const originBook = this.parseBook(originMetadata, origin.language);
      const originWordMatrix = this.getRelatedWordMatrix(origin.language, originBook.patterns, originVerse.text);
      const originWord = originWordMatrix.find(word =>
        word.segments.some(segment => segment.index === originWordIndex)
      );
      if (originWord && this.metadataService.getScriptureMetadataWordOfGod(
        originMetadata,
        originLanguage,
        { ...this.current, chapter: originVerseReference.chapter },
        originVerse.verse,
        originWord
      )) {
        return true;
      }
    }

    return false;
  }

  private getRelatedWordMatrix(
    languageName: LanguageUnionType,
    patterns: ParsedBookMetadata['patterns'],
    text: string
  ): Array<Word> {
    const language = this.getLanguageAttributes(languageName);
    const cachedIndex = this.relatedWordMatrixCache.findIndex(cached =>
      cached.language === language && cached.patterns === patterns && cached.text === text
    );
    const cached = this.relatedWordMatrixCache[cachedIndex];
    if (cachedIndex >= 0 && cached) {
      this.relatedWordMatrixCache.splice(cachedIndex, 1);
      this.relatedWordMatrixCache.push(cached);
      return cached.words;
    }

    const words = this.dataService.splitIntoMatrix(language, patterns, text);
    this.relatedWordMatrixCache.push({ language, patterns, text, words });
    if (this.relatedWordMatrixCache.length > 8) {
      this.relatedWordMatrixCache.shift();
    }

    return words;
  }

  getScriptureMetadataWordOfGodOverriding(
    wordSpanIndex: number
  ): { checked: boolean, readonly: boolean } {
    const wordOfGodFromRelatedSource = this.isWordOfGodFromRelatedSources(wordSpanIndex);
    if (wordOfGodFromRelatedSource) {
      return { checked: true, readonly: true };
    }

    return this.customTranslationService.getScriptureMetadataWordOfGodOverriding(
      this.sourceBook,
      this.getLanguageAttributes(this.translationLanguage),
      this.bookTarget,
      this.customTranslation,
      this.interlinear,
      this.current,
      this.sourceVerse,
      wordSpanIndex
    );
  }

  setAsWordOfGodOverriding(
    value: boolean,
    wordIndexes: number[]
  ): void {
    for (const wordIndex of wordIndexes) {
      if (!this.getScriptureMetadataWordOfGodOverriding(wordIndex).readonly) {
        this.customTranslationService.setAsWordOfGodOverriding(
          this.sourceBook,
          this.sourceVerse,
          this.customTranslation,
          this.current,
          value,
          wordIndex
        );
      }
    }
  }

  getCustomTranslationInterlinearValue(
    wordSpanIndex: number
  ): string {
    return this.customTranslationService.getCustomTranslationInterlinearValue(
      this.sourceBook, this.customTranslation, this.current, this.sourceVerse, wordSpanIndex
    );
  }

  getVariations(): Array<{ id: string; name: string; }> {
    return Object.keys(this.customTranslation.variations || {}).map(key => {
      const variation = this.customTranslation.variations[key];
      return {
        id: key,
        ...variation
      }
    });
  }

  getVariation(
    chapterVariations: BookVerseTranslationTargetVariations,
    variationId: string,
    scriptureWordSpanIndex: number
  ): BookVerseTranslationTargetVariation | undefined {
    return this.customTranslationService.getVariation(
      scriptureWordSpanIndex,
      chapterVariations,
      variationId
    );
  }

  getDataListId(variation: {
    id: string;
    name: string;
  }, index: number): string {
    return `datalist-${this.current.book}-${this.current.chapter}-${this.sourceVerse.verse}-${variation.id}-${index}`;
  }

  getVariationDataListOptions(interlinearValue: string, variationId: string): Array<string> {
    return this.customTranslationService.getVariationDataListOptions(this.customTranslation, interlinearValue, variationId);
  }

  registerVariationSuggestion(variationId: string, index: number, value: string): void {
    this.customTranslationService.registerVariationSuggestion(
      this.customTranslation, this.current, this.getCustomTranslationInterlinearValue(index), variationId, value
    );
  }

  updateVariationValue(
    chapterVariations: BookVerseTranslationTargetVariations,
    variationId: string,
    translationWordSpanIndex: number,
    value: string,
  ): void {
    this.customTranslationService.updateVariationValue(
      this.current,
      translationWordSpanIndex,
      chapterVariations,
      variationId,
      value
    );
  }

  openVariationMenu(event: MouseEvent, id: string, index: number): void {
    event.preventDefault();
    this.variationMenu = { x: event.clientX, y: event.clientY, id, index };
  }

  setVariationSpecial(chapterVariations: BookVerseTranslationTargetVariations, mode: 'empty' | 'trim'): void {
    if (!this.variationMenu) return;
    this.customTranslationService.setVariationSpecial(
      this.current, this.variationMenu.index, chapterVariations, this.variationMenu.id, mode
    );
    this.closeVariationMenu();
  }

  variationPreview(
    words: TranslationWordSegment[],
    chapterVariations: BookVerseTranslationTargetVariations,
    id: string
  ): Array<{ text: string; index: number; separator: boolean }> {
    const pieces = words.flatMap((word, index) => [
      { text: word.segment, index, separator: false, variations: { [id]: this.getVariation(chapterVariations, id, index) } },
      ...(word.hasTrailingSpace ? [{ text: ' ', index, separator: true, variations: {} }] : [])
    ]);
    return composeVariationPieces(pieces, [{ id, mode: 'overwrite' }]);
  }

  onChangeCustomTranslationInterlinearMetadata(
    value: string,
    wordIndex: number
  ): void {
    this.customTranslationService.saveCustomTranslationInterlinearMetadata(
      this.sourceBook, this.sourceVerse, this.customTranslation, this.current, value, wordIndex
    );
  }

  openInterlinearTools(event: MouseEvent, wordIndex: number, segmentCount: number): void {
    event.preventDefault();
    const menu = this.interlinearToolsRef;
    menu.x = event.clientX;
    menu.y = event.clientY;
    menu.visible = true;
    menu.customActions = {
      fillSequentially: () => this.updateInterlinearAssociations(wordIndex, segmentCount, 'fill'),
      moveOneToRight: () => this.updateInterlinearAssociations(wordIndex, segmentCount, 'move'),
      returnOneToRight: () => this.updateInterlinearAssociations(wordIndex, segmentCount, 'return')
    };
  }

  private updateInterlinearAssociations(
    wordIndex: number,
    segmentCount: number,
    action: 'fill' | 'move' | 'return'
  ): void {
    const operation: AssociationOperation = action === 'fill'
      ? {
        kind: 'fill',
        originValues: this.wordMatrix.flatMap(word => word.segments)
          .map(segment => this.castSegmentIntoMetadataIndex(segment)),
        fallbackPosition: wordIndex,
        confirmOverwrite: () => confirm('Overwrite current definition?')
      }
      : { kind: action };
    const applied = applyAssociationOperation({
      entries: Array.from({ length: segmentCount - wordIndex }, (_, i) => wordIndex + i),
      read: index => this.getCustomTranslationInterlinearValue(index),
      write: (index, value) => this.onChangeCustomTranslationInterlinearMetadata(value, index)
    }, operation);
    if (applied) {
      this.pipeUpdaterController++;
    }
  }

  castSegmentIntoMetadataIndex(segment: WordSegment): string {
    return this.dataService.castSegmentIntoMetadataIndexSerialized(
      this.getLanguageAttributes(this.translationLanguage),
      segment
    );
  }

  cleanInterlinear(): void {
    if (!confirm('Clear custom translation interlinear links for this verse?')) return;
    this.customTranslationService.cleanInterlinear(this.sourceBook, this.customTranslation, this.current, this.sourceVerse);
    this.pipeUpdaterController++;
  }
}
