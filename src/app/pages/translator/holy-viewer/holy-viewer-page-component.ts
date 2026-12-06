import { ChangeDetectorRef, Component, NgZone, OnDestroy, OnInit } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { ActivatedRoute, Data, Params, Router } from '@angular/router';
import { skip, Subscription } from 'rxjs';
import { BookMetadataTarget } from '@domain/book-metadata-target-model';
import { BookTranslationTarget } from '@domain/book-translation-target-model';
import { Codex } from '@domain/codex-model';
import { CurrentChapter } from '@domain/current-chapter-model';
import { InterlinearTarget } from '@domain/interlinear-target-model';
import { KeyTranslation } from '@domain/key-translation-type';
import { languageList } from '@domain/language-list';
import { LanguageUnionType } from '@domain/language-union-type';
import { ProjectData } from '@domain/project-data-model';
import { Project } from '@domain/project-model';
import { ProjectStructureInterlinear } from '@domain/project-structure-interlinear-model';
import { ProjectStructureMetadata } from '@domain/project-structure-metadata-model';
import { SourceBook } from '@domain/source-book-model';
import { SourceVerse } from '@domain/source-verse-model';
import { Word } from '@domain/word-model';
import { ProjectNavigationToolbox } from '@shared/project-navigation-toolbox/project-navigation-toolbox';
import { getProjectLanguageFn } from '@shared/language-metadata/get-project-language-fn';
import { languageMetadataRecord } from '@shared/language-metadata/language-metadata-record';
import { getProjectFn } from '@shared/project/get-project-fn';
import { loadSourceBookFn } from '@shared/project/load-source-book-fn';
import { ProjectCustomTranslationService } from '../translation-editor/shared/project/project-custom-translation-service';
import { ProjectDataService } from '../translation-editor/shared/project/project-data-service';
import { ProjectInterlinearService } from '../translation-editor/shared/project/project-interlinear-service';
import { ProjectMetadataService } from '../translation-editor/shared/project/project-metadata-service';
import { ProjectUserSettingsStore } from '@shared/project/project-user-settings-store';
import {
  getCustomTranslationPresentationColor,
  getPresentationColor,
  getSerializedSegmentIndex
} from '../translation-editor/shared/scripture-presentation-core';
import { HolyViewerComponent } from './holy-viewer-component';
import { parsePassage, passageIncludes, PassagePart, PassagePosition, validatePassage } from './passage-reference';
import { isHolyViewerUnderline } from './holy-viewer-underlines';
import {
  defaultHolyViewerCodexConfig,
  defaultHolyViewerConfig,
  HolyViewerConfig,
  HolyViewerLine,
  HolyViewerPiece,
  HolyViewerVariationOption,
  HolyViewerVerse
} from './holy-viewer-model';

function isSupportedLanguage(language: string): language is LanguageUnionType {
  return languageList.some(supported => supported === language);
}

@Component({
  selector: 'app-holy-viewer-page',
  imports: [HolyViewerComponent, ProjectNavigationToolbox],
  templateUrl: './holy-viewer-page-component.html',
  styleUrl: './holy-viewer-page-component.scss'
})
export class HolyViewerPageComponent implements OnInit, OnDestroy {
  project: Project | null = null;
  config: HolyViewerConfig = { ...structuredClone(defaultHolyViewerConfig), scope: 'chapter', fontSize: 28, textAlignment: 'center' };
  settingsMessage = '';
  clipboardMessage = '';
  verses: HolyViewerVerse[] = [];
  draftVerses: HolyViewerVerse[] | null = null;
  availablePassagePositions: PassagePosition[] = [];
  draftPassagePositions: PassagePosition[] | null = null;
  draftBookLoading = false;
  draftBookError = '';
  books: Array<{ key: string; name: string }> = [];
  currentBook = '';
  variationOptions: HolyViewerVariationOption[] = [];
  private current: CurrentChapter | null = null;
  private sourceBooks: Record<string, SourceBook> = {};
  private codices: Record<string, Codex> = {};
  private projectData: ProjectData = {};
  private removeMenuListener: (() => void) | null = null;
  private routeSubscriptions = new Subscription();
  private settingsMessageTimeout: ReturnType<typeof setTimeout> | null = null;
  private draftBookRequest = 0;

  constructor(
    private route: ActivatedRoute,
    private router: Router,
    private http: HttpClient,
    private dataService: ProjectDataService,
    private metadataService: ProjectMetadataService,
    private interlinearService: ProjectInterlinearService,
    private customTranslationService: ProjectCustomTranslationService,
    private userSettings: ProjectUserSettingsStore,
    private changeDetector: ChangeDetectorRef,
    private ngZone: NgZone
  ) { }

  ngOnInit(): void {
    this.project = getProjectFn();
    if (!this.project) {
      throw new Error('Holy Viewer requires an open project and a valid book and chapter.');
    }
    this.config = this.defaultPageConfig();
    this.routeSubscriptions.add(this.route.params.subscribe(params => this.updateChapter(params, this.route.snapshot.data)));
    this.routeSubscriptions.add(this.route.data.subscribe(data => {
      if (this.current && Object.keys(data).length) {
        this.updateChapter({ book: this.current.book, chapter: String(this.current.chapter) }, data);
      }
    }));
    this.routeSubscriptions.add(this.route.queryParamMap.pipe(skip(1)).subscribe(params => {
      if (params.get('passage') !== null) {
        this.applyRequestedPassage(params.get('passage')!);
      } else {
        this.selectNavigatedVerse(params.get('verse'), true);
      }
    }));
    void this.loadUserSettings();
    this.removeMenuListener = window.api.onOpenProjectMenuAction(action => {
      if (action === 'return-to-editor') {
        this.ngZone.run(() => this.returnToEditor());
      }
    });
    void window.api.setPreviewActive(true).catch(error => console.error('Unable to update preview menu:', error));
  }

  ngOnDestroy(): void {
    this.draftBookRequest++;
    this.removeMenuListener?.();
    this.routeSubscriptions.unsubscribe();
    this.clearSettingsMessageTimeout();
    void window.api.setPreviewActive(false).catch(error => console.error('Unable to update preview menu:', error));
  }

  private updateChapter(params: Params, data: Data): void {
    const book = String(params['book'] ?? '').toUpperCase();
    const chapter = Number(params['chapter']);
    if (!book || !Number.isInteger(chapter) || chapter < 1) {
      throw new Error('Holy Viewer requires an open project and a valid book and chapter.');
    }
    const navigated = this.current && (this.current.book !== book || this.current.chapter !== chapter);
    this.current = { book, chapter };
    this.currentBook = book;
    this.draftBookRequest++;
    this.draftBookLoading = false;
    this.draftBookError = '';
    this.draftPassagePositions = null;
    this.draftVerses = null;
    this.sourceBooks = data['sources'] ?? {};
    this.codices = this.route.parent?.snapshot.data['codex'] ?? data['codex'] ?? {};
    const books = new Map<string, string>();
    for (const structure of this.project!.structures) {
      for (const [key, value] of Object.entries(this.codices[structure.source]?.books ?? {})) {
        if (!books.has(key)) books.set(key, value.name);
      }
    }
    this.books = Array.from(books, ([key, name]) => ({ key, name }));
    this.projectData = data['targets'] ?? {};
    this.availablePassagePositions = this.project!.structures.flatMap(structure =>
      (this.sourceBooks[structure.source]?.chapters ?? []).flatMap(item =>
        item?.verses.map(verse => ({ chapter: item.chapter, verse: verse.verse })) ?? []));
    if (navigated && this.config.passage !== undefined) {
      this.config = { ...this.config, passage: String(chapter), passageBook: book };
    }
    this.variationOptions = this.collectVariationOptions(this.project!.structures);
    this.buildVerses();
    this.applyRequestedVerse();
  }

  private async loadUserSettings(): Promise<void> {
    const project = this.project;
    if (!project) {
      return;
    }
    try {
      const settings = await this.userSettings.load(project);
      if (settings?.['holyViewer'] !== undefined) {
        if (!this.isHolyViewerConfig(settings['holyViewer'])) {
          throw new Error('The saved Holy Viewer configuration is invalid.');
        }
        let config = this.mergeHolyViewerConfig(settings['holyViewer']);
        if (config.passage !== undefined) {
          const error = validatePassage(config.passage, this.availablePassagePositions);
          if (error && config.passageBook === this.current?.book) {
            throw new Error(`The saved Holy Viewer passage is invalid: ${error}`);
          }
          if (config.passageBook !== this.current?.book ||
              !parsePassage(config.passage).some(part => part.chapter === this.current?.chapter)) {
            config = { ...config, passage: String(this.current!.chapter), passageBook: this.current!.book };
          }
        }
        this.config = config;
        if (config.passage !== undefined) {
          this.buildVerses();
        }
        this.applyRequestedVerse();
      }
      this.changeDetector.markForCheck();
    } catch (error) {
      console.error('Unable to load project preview settings:', error);
      this.showSettingsError('Unable to load saved preview settings. Check the console for details.');
    }
  }

  private isHolyViewerConfig(value: unknown): value is HolyViewerConfig {
    return Boolean(value && typeof value === 'object'
      && 'scope' in value && 'displayMode' in value && 'codices' in value
      && (!('underlines' in value) || (Array.isArray(value.underlines) && value.underlines.every(isHolyViewerUnderline)))
      && typeof value.codices === 'object' && value.codices !== null && !Array.isArray(value.codices));
  }

  private mergeHolyViewerConfig(saved: HolyViewerConfig): HolyViewerConfig {
    return {
      ...this.defaultPageConfig(),
      ...saved,
      codices: Object.fromEntries(Object.entries(saved.codices).map(([source, config]) => [
        source,
        { ...structuredClone(defaultHolyViewerCodexConfig), ...config }
      ]))
    };
  }

  private defaultPageConfig(): HolyViewerConfig {
    return {
      ...structuredClone(defaultHolyViewerConfig),
      scope: 'chapter',
      fontSize: 28,
      textAlignment: 'center'
    };
  }

  private applyRequestedVerse(): void {
    const passage = this.route.snapshot.queryParamMap.get('passage');
    if (passage !== null) {
      this.applyRequestedPassage(passage);
      return;
    }
    this.selectNavigatedVerse(this.route.snapshot.queryParamMap.get('verse'));
  }

  private applyRequestedPassage(passage: string): void {
    const error = validatePassage(passage, this.availablePassagePositions);
    if (error) {
      console.error('Invalid Holy Viewer passage:', error);
      this.showSettingsError(`Invalid passage: ${error}`);
      return;
    }
    this.config = { ...this.config, passage, passageBook: this.current?.book };
    this.buildVerses();
    this.changeDetector.markForCheck();
  }

  private selectNavigatedVerse(value: string | null, allowScopeChange = false): void {
    const requestedVerse = Number(value);
    if (Number.isInteger(requestedVerse) && this.availablePassagePositions.some(verse =>
      verse.chapter === this.current?.chapter && verse.verse === requestedVerse)) {
      if (this.config.passage !== undefined) {
        this.config = { ...this.config, passage: `${this.current!.chapter}:${requestedVerse}`, passageBook: this.current!.book, verse: requestedVerse };
        this.buildVerses();
        this.changeDetector.markForCheck();
        return;
      }
      const inRange = requestedVerse >= Math.min(this.config.startVerse, this.config.endVerse)
        && requestedVerse <= Math.max(this.config.startVerse, this.config.endVerse);
      const leaveRange = allowScopeChange && this.config.scope === 'range' && !inRange;
      this.config = {
        ...this.config,
        ...(leaveRange ? { scope: 'verse' as const } : {}),
        verse: requestedVerse,
        ...(this.config.scope === 'verse' || leaveRange
          ? { startVerse: requestedVerse, endVerse: requestedVerse }
          : {})
      };
    }
  }

  async onConfigChange(config: HolyViewerConfig): Promise<boolean> {
    const targetBook = config.passageBook ?? this.current?.book;
    if (targetBook && targetBook !== this.current?.book) {
      try {
        const chapter = parsePassage(config.passage ?? '')[0].chapter;
        const url = `/translator/preview/book/${encodeURIComponent(targetBook)}/chapter/${chapter}`
          + `?passage=${encodeURIComponent(config.passage!)}`;
        if (!await this.router.navigateByUrl(url)) throw new Error('The preview route was not activated.');
      } catch (error) {
        console.error('Unable to navigate to the selected book:', error);
        this.showSettingsError('Unable to open the selected book. Check the console for details.');
        return false;
      }
    }
    this.config = { ...config, passageBook: targetBook };
    this.buildVerses();
    this.clearSettingsMessage();
    if (!this.project) {
      return true;
    }
    try {
      await this.userSettings.save(this.project, 'holyViewer', this.config);
      this.changeDetector.markForCheck();
    } catch (error) {
      console.error('Unable to save project preview settings:', error);
      this.showSettingsError('Unable to save preview settings. Check the console for details.');
    }
    return true;
  }

  async onBookConfigChange(request: { config: HolyViewerConfig; complete: (success: boolean) => void }): Promise<void> {
    try {
      request.complete(await this.onConfigChange(request.config));
    } catch (error) {
      console.error('Unable to apply the selected book:', error);
      request.complete(false);
    } finally {
      this.changeDetector.markForCheck();
    }
  }

  async onBookDraftChange(book: string): Promise<void> {
    const request = ++this.draftBookRequest;
    this.draftBookError = '';
    this.draftPassagePositions = null;
    if (book === this.current?.book) {
      this.draftBookLoading = false;
      return;
    }
    const project = this.project;
    if (!project || !this.books.some(item => item.key === book)) {
      this.draftBookError = 'The selected book is not available.';
      this.draftBookLoading = false;
      return;
    }
    this.draftBookLoading = true;
    try {
      const sources = [...new Set(project.structures.map(structure => structure.source))]
        .filter(source => this.codices[source]?.books?.[book]);
      const books = await Promise.all(sources.map(async source => {
        const sourceBook = await loadSourceBookFn(this.http, project, source, book);
        if (!sourceBook) throw new Error(`Unable to load ${book} for source "${source}".`);
        return sourceBook;
      }));
      if (request !== this.draftBookRequest) return;
      const positions = books.flatMap(sourceBook => sourceBook.chapters.flatMap(chapter =>
        chapter?.verses.map(verse => ({ chapter: chapter.chapter, verse: verse.verse })) ?? []));
      if (!positions.length) throw new Error(`No verses are available for ${book}.`);
      this.draftPassagePositions = positions;
    } catch (error) {
      if (request !== this.draftBookRequest) return;
      console.error('Unable to load the selected book:', error);
      this.draftBookError = 'Unable to load the selected book. Check the console for details.';
    } finally {
      if (request === this.draftBookRequest) {
        this.draftBookLoading = false;
        this.changeDetector.markForCheck();
      }
    }
  }

  onPassageDraftChange(passage: string): void {
    if (!this.project || !this.current || validatePassage(passage, this.availablePassagePositions)) return;
    const current = this.current;
    const parts = parsePassage(passage);
    this.draftVerses = [...new Set(parts.map(part => part.chapter))].flatMap(chapter =>
      this.project!.structures.flatMap(structure => this.buildStructureVerses(structure, { ...current, chapter }, parts)));
  }

  private showSettingsError(message: string): void {
    this.clearSettingsMessageTimeout();
    this.settingsMessage = message;
    this.changeDetector.markForCheck();
    this.settingsMessageTimeout = setTimeout(() => {
      this.settingsMessage = '';
      this.settingsMessageTimeout = null;
      this.changeDetector.markForCheck();
    }, 10_000);
  }

  private clearSettingsMessage(): void {
    this.clearSettingsMessageTimeout();
    this.settingsMessage = '';
    this.changeDetector.markForCheck();
  }

  private clearSettingsMessageTimeout(): void {
    if (this.settingsMessageTimeout !== null) {
      clearTimeout(this.settingsMessageTimeout);
      this.settingsMessageTimeout = null;
    }
  }

  returnToEditor(): void {
    if (!this.current) {
      return;
    }
    const first = this.verses.find(verse => this.config.passage &&
      parsePassage(this.config.passage).some(part => part.chapter === verse.chapter &&
        (part.start === null || (verse.verse >= part.start && verse.verse <= part.end!))));
    const chapter = first?.chapter ?? this.current.chapter;
    const verse = first?.verse ?? this.config.verse;
    void this.router.navigateByUrl(
      `/translator/book/${encodeURIComponent(this.current.book)}/chapter/${chapter}?verse=${verse}`
    );
  }

  async exportConfig(): Promise<void> {
    this.clipboardMessage = '';
    try {
      await navigator.clipboard.writeText(JSON.stringify(this.config, null, 2));
      this.clipboardMessage = 'Configuration copied to clipboard.';
      this.changeDetector.markForCheck();
    } catch (error) {
      console.error('Unable to copy the Holy Viewer configuration:', error);
      this.clipboardMessage = 'Unable to copy the configuration to the clipboard.';
      this.changeDetector.markForCheck();
    }
  }

  private buildVerses(): void {
    if (!this.project || !this.current) {
      return;
    }
    const parts = this.config.passage !== undefined ? parsePassage(this.config.passage) : undefined;
    const chapters = parts
      ? [...new Set(parts.map(part => part.chapter))]
      : [this.current.chapter];
    this.verses = chapters.flatMap(chapter => this.project!.structures.flatMap(structure =>
      this.buildStructureVerses(structure, { ...this.current!, chapter }, parts)));
    if (this.config.passage !== undefined) return;
    const firstVerse = this.verses[0]?.verse ?? 1;
    this.config = {
      ...this.config,
      verse: firstVerse,
      startVerse: firstVerse,
      endVerse: this.verses.at(-1)?.verse ?? firstVerse
    };
  }

  private buildStructureVerses(
    structure: Project['structures'][number],
    current: CurrentChapter,
    parts?: PassagePart[]
  ): HolyViewerVerse[] {
    const project = this.project;
    if (!project || !current) {
      return [];
    }

    const sourceBook = this.sourceBooks[structure.source];
    const metadata = this.projectData[structure.metadataTarget] as BookMetadataTarget | undefined;
    const codex = this.codices[structure.source];
    if (!sourceBook) {
      return [];
    }
    const chapter = sourceBook.chapters.find(item => item?.chapter === current.chapter);
    if (!chapter) {
      return [];
    }
    if (!metadata || !codex) {
      throw new Error(`Holy Viewer data is incomplete for source "${structure.source}".`);
    }
    const languageName = codex.language;
    if (!isSupportedLanguage(languageName)) {
      throw new Error(`Unsupported source language "${languageName}" for "${structure.source}".`);
    }

    const language = getProjectLanguageFn(project, languageName);
    const parsedPatterns = this.metadataService.parsePattern(metadata.patterns, language);
    const bookName = codex.books?.[current.book]?.name ?? current.book;
    return chapter.verses.filter(verse => !parts || passageIncludes(parts, { chapter: current.chapter, verse: verse.verse })).map(verse => {
      const associationScope = `${current.book}:${current.chapter}:${verse.verse}`;
      const matrix = this.dataService.splitIntoMatrix(language, parsedPatterns, verse.text);
      const lines: HolyViewerLine[] = [
        {
          type: 'original',
          source: structure.source,
          label: 'Original',
          language: languageMetadataRecord[languageName].label,
          pieces: this.matrixPieces(matrix, segment => {
            const lexical = this.dataService.getLexical(metadata, language, segment.word, segment.morpheme);
            return {
              title: lexical.value,
              color: getPresentationColor(segment.index),
              associations: [this.associationId(structure.source, segment.index, associationScope)],
              wordOfGod: this.metadataService.getScriptureMetadataWordOfGod(
                metadata, language, current, verse.verse, { segments: [segment] }
              )
            };
          })
        }
      ];

      this.addCustomTranslationLines(
        lines, structure.customTranslationTarget, sourceBook, current, verse, matrix, metadata, language,
        structure.source, 'Custom translation', associationScope
      );
      this.addInterlinearLines(
        lines, structure.interlinear ?? [], structure.source, current, verse, matrix, metadata, language,
        associationScope, undefined, getPresentationColor, segmentIndex => [
          this.associationId(structure.source, segmentIndex, associationScope)
        ]
      );
      this.addSpellingLines(
        lines, matrix, languageName, structure.source, metadata, language,
        getPresentationColor, segmentIndex => [this.associationId(structure.source, segmentIndex, associationScope)]
      );
      this.addTransliterationLine(
        lines, matrix, languageName, structure.source, getPresentationColor,
        segmentIndex => [this.associationId(structure.source, segmentIndex, associationScope)]
      );
      this.addNumerologyLines(
        lines, matrix, languageName, structure.source, getPresentationColor,
        segmentIndex => [this.associationId(structure.source, segmentIndex, associationScope)]
      );

      return {
        id: `${structure.source}-${current.chapter}-${verse.verse}`,
        bookName,
        chapter: current.chapter,
        verse: verse.verse,
        lines
      };
    });
  }

  private matrixPieces(
    matrix: Word[],
    getAttributes: (segment: Word['segments'][number]) => Omit<HolyViewerPiece, 'text'> = () => ({})
  ): HolyViewerPiece[] {
    return matrix.flatMap(word => [
      ...word.segments.map(segment => ({ text: segment.word, ...getAttributes(segment) })),
      ...(word.separator ? [{ text: word.separator, separator: true }] : [])
    ]);
  }

  private associationId(source: string, segmentIndex: number, scope: string): string {
    return `${source}:${scope}:${segmentIndex}`;
  }

  private collectVariationOptions(structures: ProjectStructureMetadata[]): HolyViewerVariationOption[] {
    const options: HolyViewerVariationOption[] = [];
    const seen = new Set<string>();
    const visit = (structure: ProjectStructureMetadata): void => {
      const target = structure.customTranslationTarget;
      const optionKey = `${structure.source}\0${target}`;
      if (target && !seen.has(optionKey)) {
        seen.add(optionKey);
        const translation = this.projectData[target];
        if (translation) {
          for (const [id, variation] of Object.entries(translation.variations ?? {})) {
            options.push({
              target, id, name: variation.name,
              source: structure.source
            });
          }
        }
      }
      structure.interlinear?.forEach(visit);
    };
    structures.forEach(visit);
    return options;
  }

  private addInterlinearLines(
    lines: HolyViewerLine[],
    interlinearStructures: ProjectStructureInterlinear[],
    source: string,
    current: CurrentChapter,
    verse: SourceVerse,
    baseWordMatrix: Word[],
    baseMetadata: BookMetadataTarget,
    baseLanguage: ReturnType<typeof getProjectLanguageFn>,
    associationScope: string,
    inheritedWordOfGod: (segmentIndex: number) => boolean = () => false,
    inheritedColor: (segmentIndex: number) => string = getPresentationColor,
    inheritedAssociations: (segmentIndex: number) => string[] = () => []
  ): void {
    for (const interlinear of interlinearStructures) {
      const interlinearBook = this.sourceBooks[interlinear.source];
      const interlinearMetadata = this.projectData[interlinear.metadataTarget] as BookMetadataTarget | undefined;
      const target = this.projectData[interlinear.interlinearTarget] as InterlinearTarget | undefined;
      const codex = this.codices[interlinear.source];
      const mappedChapter = target?.[source]?.chapters.find(item => item?.origin === current.chapter);
      const mappedVerse = mappedChapter?.verses?.find(item =>
        item?.originVerse === verse.verse
        && (item.originChapter === undefined || item.originChapter === current.chapter)
      );
      if (!interlinearBook || !interlinearMetadata || !target || !codex) {
        continue;
      }
      if (!isSupportedLanguage(codex.language)) {
        throw new Error(`Unsupported source language "${codex.language}" for "${interlinear.source}".`);
      }

      const interlinearChapter = mappedVerse?.chapter ?? current.chapter;
      const interlinearCurrent = { ...current, chapter: mappedChapter?.chapter ?? current.chapter };
      const sourceChapter = interlinearBook.chapters.find(item => item?.chapter === interlinearChapter);
      const interlinearVerse = sourceChapter?.verses?.find(item => item?.verse === (mappedVerse?.verse ?? verse.verse));
      if (!interlinearVerse) {
        continue;
      }

      const language = getProjectLanguageFn(this.project!, codex.language);
      const patterns = this.metadataService.parsePattern(interlinearMetadata.patterns, language);
      const matrix = this.dataService.splitIntoMatrix(language, patterns, interlinearVerse.text);
      const relatedWordOfGod = (segmentIndex: number): boolean => {
        const originIndex = this.interlinearService.getOriginWordIndex(
          target, source, interlinearCurrent, interlinearVerse, segmentIndex
        );
        const baseWord = baseWordMatrix.find(word => word.segments.some(segment => segment.index === originIndex));
        return Boolean(baseWord && (
          this.metadataService.getScriptureMetadataWordOfGod(baseMetadata, baseLanguage, current, verse.verse, baseWord)
          || baseWord.segments.some(segment => inheritedWordOfGod(segment.index))
        ));
      };
      const relatedColor = (segmentIndex: number): string => {
        const originIndex = this.interlinearService.getOriginWordIndex(
          target, source, interlinearCurrent, interlinearVerse, segmentIndex
        );
        return originIndex === null ? '' : inheritedColor(originIndex);
      };
      const relatedAssociations = (segmentIndex: number): string[] => {
        const originIndex = this.interlinearService.getOriginWordIndex(
          target, source, interlinearCurrent, interlinearVerse, segmentIndex
        );
        return [
          this.associationId(interlinear.source, segmentIndex, associationScope),
          ...(originIndex === null ? [] : inheritedAssociations(originIndex))
        ];
      };
      lines.push({
        type: 'interlinear',
        source: interlinear.source,
        label: `Interlinear · ${codex.name}`,
        language: languageMetadataRecord[codex.language].label,
        pieces: this.matrixPieces(matrix, segment => {
          return {
            color: relatedColor(segment.index),
            title: this.dataService.getLexical(
              interlinearMetadata, language, segment.word, segment.morpheme
            ).value,
            associations: relatedAssociations(segment.index),
            wordOfGod: relatedWordOfGod(segment.index) || this.metadataService.getScriptureMetadataWordOfGod(
              interlinearMetadata, language, interlinearCurrent, interlinearVerse.verse, { segments: [segment] }
            )
          };
        })
      });
      this.addCustomTranslationLines(
        lines, interlinear.customTranslationTarget, interlinearBook, interlinearCurrent, interlinearVerse,
        matrix, interlinearMetadata, language, interlinear.source, `Custom translation · ${codex.name}`,
        associationScope, relatedWordOfGod, relatedColor, relatedAssociations
      );
      this.addSpellingLines(
        lines, matrix, codex.language, interlinear.source, interlinearMetadata, language,
        relatedColor, relatedAssociations
      );
      this.addTransliterationLine(lines, matrix, codex.language, interlinear.source, relatedColor, relatedAssociations);
      this.addNumerologyLines(lines, matrix, codex.language, interlinear.source, relatedColor, relatedAssociations);
      this.addInterlinearLines(
        lines, interlinear.interlinear ?? [], interlinear.source, interlinearCurrent, interlinearVerse,
        matrix, interlinearMetadata, language, associationScope, relatedWordOfGod, relatedColor,
        relatedAssociations
      );
    }
  }

  private addCustomTranslationLines(
    lines: HolyViewerLine[],
    targetKey: KeyTranslation | undefined,
    sourceBook: SourceBook,
    current: CurrentChapter,
    verse: SourceVerse,
    matrix: Word[],
    bookMetadata: BookMetadataTarget,
    language: ReturnType<typeof getProjectLanguageFn>,
    source: string,
    label: string,
    associationScope: string,
    relatedWordOfGod: (segmentIndex: number) => boolean = () => false,
    relatedColor?: (segmentIndex: number) => string,
    relatedAssociations?: (segmentIndex: number) => string[]
  ): void {
    if (!targetKey) {
      return;
    }
    const customTranslation = this.projectData[targetKey] as BookTranslationTarget | undefined;
    if (!customTranslation) {
      return;
    }
    const indexes = this.customTranslationService.getTranslationIndexes(sourceBook, current, verse);
    const customVerse = customTranslation.chapters[indexes.chapterIndex]?.verses[indexes.verseIndex];
    if (!customVerse?.text) {
      return;
    }
    const originalSegments = this.customTranslationService.splitCustomTranslation(customVerse);
    const makePiece = (text: string, index: number): HolyViewerPiece => {
      const metadata = customVerse.metadata[index];
      const linkedIndex = getSerializedSegmentIndex(metadata?.value ?? '');
      const sourceWord = matrix.find(word => word.segments.some(segment => segment.index === linkedIndex));
      const sourceSegment = sourceWord?.segments.find(segment => segment.index === linkedIndex);
      const variations: NonNullable<HolyViewerPiece['variations']> = {};
      for (const [variationId, changes] of Object.entries(customVerse.variations ?? {})) {
        const variation = changes[String(index)];
        if (variation) {
          variations[variationId] = variation;
        }
      }
      return {
        text,
        title: sourceSegment?.word,
        variations,
        associations: linkedIndex === null
          ? []
          : relatedAssociations?.(linkedIndex) ?? [
            this.associationId(source, linkedIndex, associationScope)
          ],
        color: relatedColor && linkedIndex !== null
          ? relatedColor(linkedIndex)
          : getCustomTranslationPresentationColor(metadata?.value ?? ''),
        wordOfGod: Boolean(metadata?.isWordOfGod)
          || Boolean(sourceWord && this.metadataService.getScriptureMetadataWordOfGod(
            bookMetadata, language, current, verse.verse, sourceWord
          ))
          || (linkedIndex !== null && relatedWordOfGod(linkedIndex))
      };
    };
    const pieces: HolyViewerPiece[] = [];
    originalSegments.forEach((segment, index) => {
      pieces.push(makePiece(segment.segment, index));
      if (segment.hasTrailingSpace) {
        pieces.push({ text: ' ', separator: true });
      }
    });
    lines.push({ type: 'customTranslation', source, label, variationTarget: targetKey, pieces });
  }

  private addSpellingLines(
    lines: HolyViewerLine[], matrix: Word[], language: LanguageUnionType, source: string,
    metadata: BookMetadataTarget, languageAttributes: ReturnType<typeof getProjectLanguageFn>,
    color: (index: number) => string = getPresentationColor,
    associations: (index: number) => string[] = index => [this.associationId(source, index, '')]
  ): void {
    for (const spelling of languageMetadataRecord[language].alternativeSpelling ?? []) {
      lines.push({
        type: 'spelling',
        source,
        label: spelling.name,
        optionId: spelling.label,
        pieces: this.matrixPieces(matrix, segment => ({
          color: color(segment.index),
          associations: associations(segment.index),
          title: this.dataService.getLexical(metadata, languageAttributes, segment.word, segment.morpheme).value
        })).map(piece => ({
          ...piece,
          text: !piece.separator && spelling.parse ? spelling.parse(piece.text) : piece.text
        }))
      });
    }
  }

  private addNumerologyLines(
    lines: HolyViewerLine[], matrix: Word[], language: LanguageUnionType, source: string,
    color: (index: number) => string = getPresentationColor,
    associations: (index: number) => string[] = index => [this.associationId(source, index, '')]
  ): void {
    for (const algorithm of languageMetadataRecord[language].numerology ?? []) {
      lines.push({
        type: 'numerology',
        source,
        label: algorithm.name,
        optionId: algorithm.label,
        pieces: matrix.flatMap(word => [
          ...word.segments.map(segment => ({
            text: String(algorithm.calc(segment.word)),
            color: color(segment.index),
            associations: associations(segment.index)
          })),
          ...(word.separator ? [{
            text: language === 'hebrew' && algorithm.label === 'gematria' ? ' ' : word.separator,
            separator: true
          }] : [])
        ])
      });
    }
  }

  private addTransliterationLine(
    lines: HolyViewerLine[], matrix: Word[], language: LanguageUnionType, source: string,
    color: (index: number) => string = getPresentationColor,
    associations: (index: number) => string[] = index => [this.associationId(source, index, '')]
  ): void {
    const transliteration = languageMetadataRecord[language].transliteration;
    if (!transliteration) {
      return;
    }

    lines.push({
      type: 'transliteration',
      source,
      label: 'Transliteration',
      pieces: matrix.flatMap(word => [
        ...word.segments.map(segment => ({
          text: transliteration(segment.word),
          color: color(segment.index),
          associations: associations(segment.index)
        })),
        ...(word.separator ? [{ text: word.separator, separator: true }] : [])
      ])
    });
  }
}
