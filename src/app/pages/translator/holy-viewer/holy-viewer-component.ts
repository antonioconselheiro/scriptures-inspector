import { Component, EventEmitter, Input, Output } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { composeMixedVariationText, composeVariationPieces } from '../translation-editor/shared/project/translation-variations';
import { parsePassage, passageIncludes, PassagePosition, validatePassage } from './passage-reference';
import { HolyViewerUnderline, underlinePieces } from './holy-viewer-underlines';
import {
  defaultHolyViewerCodexConfig,
  defaultHolyViewerConfig,
  HolyViewerAlignment,
  HolyViewerCodexConfig,
  HolyViewerConfig,
  HolyViewerSection,
  HolyViewerLine,
  HolyViewerPiece,
  HolyViewerVariationMode,
  HolyViewerVariationOption,
  HolyViewerVerse
} from './holy-viewer-model';

@Component({
  selector: 'app-holy-viewer',
  imports: [FormsModule],
  templateUrl: './holy-viewer-component.html',
  styleUrl: './holy-viewer-component.scss'
})
export class HolyViewerComponent {
  @Input({ required: true })
  verses: HolyViewerVerse[] = [];

  @Input()
  availablePassagePositions: PassagePosition[] = [];

  @Input()
  draftVerses: HolyViewerVerse[] | null = null;

  @Input()
  books: Array<{ key: string; name: string }> = [];

  @Input()
  currentBook = '';

  @Input()
  draftPassagePositions: PassagePosition[] | null = null;

  @Input()
  draftBookLoading = false;

  @Input()
  draftBookError = '';

  @Input()
  variationOptions: HolyViewerVariationOption[] = [];

  @Input({ required: true })
  config!: HolyViewerConfig;

  @Input()
  configurable = false;

  @Output()
  configChange = new EventEmitter<HolyViewerConfig>();

  @Output()
  passageDraftChange = new EventEmitter<string>();

  @Output()
  bookDraftChange = new EventEmitter<string>();

  @Output()
  bookConfigChange = new EventEmitter<{ config: HolyViewerConfig; complete: (success: boolean) => void }>();

  settingsOpen = false;
  draftConfig: HolyViewerConfig | null = null;
  activeCodex: string | null = null;
  selectedVariationToAdd: Record<string, string> = {};
  selectedVariationMode: Partial<Record<string, HolyViewerVariationMode>> = {};
  private draggedVariation: { source: string; target: string; id: string } | null = null;
  hoveredAssociations: string[] = [];
  passageBuilderOpen = false;
  applyingBook = false;
  applyError = '';
  passageRows: Array<{ chapter: number | null; start: number | null; end: number | null }> = [];
  underlineKind: 'original' | 'translation' = 'original';
  underlineChoice = '';
  underlineMessage = '';
  private indexedPositions: PassagePosition[] | null = null;
  private positionIndexes = new Map<string, number>();

  get passagePositions(): PassagePosition[] {
    return this.availablePassagePositions.length ? this.availablePassagePositions : this.verses;
  }

  get passageError(): string {
    if (this.draftConfig?.passage === undefined || this.draftBookLoading || this.draftBookError) return '';
    return validatePassage(this.draftConfig.passage, this.draftPassagePositions ?? this.passagePositions);
  }

  togglePassageBuilder(): void {
    if (this.passageBuilderOpen) {
      this.passageBuilderOpen = false;
      return;
    }
    this.openPassageBuilder();
  }

  openPassageBuilder(): void {
    try {
      this.passageRows = parsePassage(this.draftConfig?.passage ?? '').map(part => ({
        chapter: part.chapter, start: part.start, end: part.end === part.start ? null : part.end
      }));
    } catch {
      this.passageRows = [{ chapter: this.draftPassagePositions?.[0]?.chapter ?? this.verses[0]?.chapter ?? 1, start: null, end: null }];
    }
    this.passageBuilderOpen = true;
  }

  applyPassageBuilder(): void {
    if (!this.draftConfig) return;
    this.draftConfig.passage = this.passageRows.map(row =>
      `${row.chapter ?? ''}${row.start === null && row.end === null ? '' : `:${row.start ?? ''}${row.end === null ? '' : `-${row.end}`}`}`
    ).join('; ');
    this.notifyPassageDraft();
  }

  get underlineChoices(): Array<{ verse: HolyViewerVerse; line: HolyViewerLine }> {
    if (!this.draftConfig || this.passageError || this.draftBookLoading || this.draftBookError
      || (this.draftConfig.passageBook && this.draftConfig.passageBook !== this.currentBook)) return [];
    return this.versesForConfig(this.draftConfig).flatMap(verse => verse.lines
      .filter(line => this.underlineKind === 'original'
        ? line.type === 'original' || line.type === 'interlinear'
        : line.type === 'customTranslation' && !!line.variationTarget)
      .map(line => ({ verse, line })));
  }

  get selectedUnderlineChoice(): { verse: HolyViewerVerse; line: HolyViewerLine } | undefined {
    if (!/^\d+$/.test(this.underlineChoice)) return undefined;
    return this.underlineChoices[Number(this.underlineChoice)];
  }

  underlineText(line: HolyViewerLine): string {
    return this.linePieces(line, this.draftConfig ?? this.config).map(piece => piece.text).join('');
  }

  addUnderline(input: HTMLTextAreaElement): void {
    const choice = this.selectedUnderlineChoice;
    const config = this.draftConfig;
    const book = config?.passageBook || this.currentBook;
    if (!config || !choice || !book || input.selectionStart === input.selectionEnd) {
      this.underlineMessage = 'Select text in an available passage first.';
      return;
    }
    const { verse, line } = choice;
    const start = input.selectionStart;
    const end = input.selectionEnd;
    const pieces = this.linePieces(line, config);
    const text = pieces.map(piece => piece.text).join('');
    if (input.value !== text || end > text.length) {
      this.underlineMessage = 'The text changed. Select the passage again.';
      return;
    }
    let offset = 0;
    const prefix = `${line.source}:${book}:${verse.chapter}:${verse.verse}:`;
    const associations = pieces.flatMap(piece => {
      const pieceStart = offset;
      offset += piece.text.length;
      return pieceStart < end && offset > start
        ? (piece.associations ?? []).filter(id => id.startsWith(prefix)) : [];
    });
    if (this.underlineKind === 'original' && !associations.length) {
      this.underlineMessage = 'Select at least one original text segment.';
      return;
    }
    const highlight: HolyViewerUnderline = {
      kind: this.underlineKind, book, chapter: verse.chapter, verse: verse.verse,
      source: line.source, start, end, label: text.slice(start, end),
      ...(this.underlineKind === 'original'
        ? { associations: [...new Set(associations)] }
        : { target: line.variationTarget })
    };
    (config.underlines ??= []).push(highlight);
    this.underlineMessage = '';
  }

  renderedPieces(verse: HolyViewerVerse, line: HolyViewerLine): Array<HolyViewerPiece & { underlined: boolean }> {
    return underlinePieces(this.linePieces(line), this.config.underlines ?? [], {
      book: this.config.passageBook || this.currentBook,
      chapter: verse.chapter, verse: verse.verse, source: line.source,
      target: line.variationTarget, translation: line.type === 'customTranslation'
    });
  }

  notifyPassageDraft(): void {
    this.underlineChoice = '';
    this.underlineMessage = '';
    if (this.draftConfig?.passage && !this.passageError && !this.draftBookLoading && !this.draftBookError
      && (!this.draftConfig.passageBook || this.draftConfig.passageBook === this.currentBook)) {
      this.passageDraftChange.emit(this.draftConfig.passage);
    }
  }

  selectDraftBook(book: string): void {
    if (!this.draftConfig || this.draftConfig.passageBook === book) return;
    this.applyError = '';
    this.underlineChoice = '';
    this.underlineMessage = '';
    this.draftConfig.passageBook = book;
    this.bookDraftChange.emit(book);
  }

  isOmissionBetween(previous: HolyViewerVerse, current: HolyViewerVerse): boolean {
    if (!this.config.passage || (previous.chapter === current.chapter && previous.verse === current.verse)) return false;
    const positions = this.passagePositions;
    if (this.indexedPositions !== positions) {
      this.indexedPositions = positions;
      this.positionIndexes = new Map([...new Map(positions.map(item =>
        [`${item.chapter}:${item.verse}`, item] as const)).values()]
        .sort((a, b) => a.chapter - b.chapter || a.verse - b.verse)
        .map((item, index) => [`${item.chapter}:${item.verse}`, index]));
    }
    const previousIndex = this.positionIndexes.get(`${previous.chapter}:${previous.verse}`);
    const currentIndex = this.positionIndexes.get(`${current.chapter}:${current.verse}`);
    return previousIndex !== undefined && currentIndex !== undefined && currentIndex > previousIndex + 1;
  }

  get visibleVerses(): HolyViewerVerse[] {
    return this.versesForConfig(this.config);
  }

  get fontSize(): number {
    return this.config.fontSize ?? defaultHolyViewerConfig.fontSize;
  }

  get textAlignment(): HolyViewerAlignment {
    return this.config.textAlignment ?? 'left';
  }

  passageTitle(verse: HolyViewerVerse): string {
    if (this.config.passage) return `${verse.bookName} ${this.config.passage}`;
    const chapter = `${verse.bookName} ${verse.chapter}`;
    if (this.config.scope === 'chapter') {
      return chapter;
    }
    if (this.config.scope === 'verse') {
      return `${chapter}:${this.config.verse}`;
    }
    const start = Math.min(this.config.startVerse, this.config.endVerse);
    const end = Math.max(this.config.startVerse, this.config.endVerse);
    return `${chapter}:${start}${start === end ? '' : `-${end}`}`;
  }

  hasOmittedVersesBefore(displayed: HolyViewerVerse[]): boolean {
    return !this.config.passage && this.config.scope === 'range' && displayed.length > 0
      && Math.min(...displayed.map(verse => verse.verse)) > 1;
  }

  hasOmittedVersesAfter(displayed: HolyViewerVerse[]): boolean {
    return !this.config.passage && this.config.scope === 'range' && displayed.length > 0
      && Math.max(...displayed.map(verse => verse.verse)) < Math.max(...this.verses.map(verse => verse.verse));
  }

  private versesForConfig(config: HolyViewerConfig): HolyViewerVerse[] {
    if (config.passage !== undefined) {
      if (config === this.draftConfig && (this.passageError || this.draftBookLoading || this.draftBookError
        || (config.passageBook && config.passageBook !== this.currentBook))) {
        return this.draftVerses ?? this.verses;
      }
      try {
        const parts = parsePassage(config.passage);
        const verses = config === this.draftConfig ? (this.draftVerses ?? this.verses) : this.verses;
        return verses.filter(verse => passageIncludes(parts, verse))
          .sort((a, b) => a.chapter - b.chapter || a.verse - b.verse);
      } catch {
        return [];
      }
    }
    if (config.scope === 'verse') {
      return this.verses.filter(verse => verse.verse === config.verse);
    }

    if (config.scope === 'range') {
      const start = Math.min(config.startVerse, config.endVerse);
      const end = Math.max(config.startVerse, config.endVerse);
      return this.verses.filter(verse => verse.verse >= start && verse.verse <= end);
    }

    return this.verses;
  }

  getCodexConfig(source: string): HolyViewerCodexConfig {
    return this.config.codices[source] ?? defaultHolyViewerCodexConfig;
  }

  orderedLines(verse: HolyViewerVerse): HolyViewerLine[] {
    return [
      ...verse.lines.filter(line => line.type !== 'customTranslation'),
      ...verse.lines.filter(line => line.type === 'customTranslation')
    ];
  }

  showLine(line: HolyViewerLine): boolean {
    const config = this.getCodexConfig(line.source);
    if (line.type === 'original' || line.type === 'interlinear') {
      return config.showOriginal;
    }
    if (line.type === 'spelling' || line.type === 'numerology') {
      const selected = line.type === 'spelling' ? config.selectedSpellings : config.selectedNumerology;
      return selected ? selected.includes(line.optionId ?? line.label) : config.sections[line.type];
    }
    return config.sections[line.type];
  }

  codexOptions(source: string, type: 'spelling' | 'numerology'): Array<{ id: string; name: string }> {
    if (!this.draftConfig) {
      return [];
    }
    const options = new Map<string, string>();
    for (const verse of this.versesForConfig(this.draftConfig)) {
      for (const line of verse.lines) {
        if (line.source === source && line.type === type) {
          options.set(line.optionId ?? line.label, line.label);
        }
      }
    }
    return Array.from(options, ([id, name]) => ({ id, name }));
  }

  optionSelected(source: string, type: 'spelling' | 'numerology', id: string): boolean {
    const config = this.draftCodexConfig(source);
    const selected = type === 'spelling' ? config.selectedSpellings : config.selectedNumerology;
    return selected ? selected.includes(id) : config.sections[type];
  }

  setOption(source: string, type: 'spelling' | 'numerology', id: string, checked: boolean): void {
    const config = this.draftCodexConfig(source);
    const current = type === 'spelling' ? config.selectedSpellings : config.selectedNumerology;
    const selected = current ?? (config.sections[type] ? this.allCodexOptionIds(source, type) : []);
    const next = checked ? [...selected.filter(item => item !== id), id] : selected.filter(item => item !== id);
    if (type === 'spelling') {
      config.selectedSpellings = next;
    } else {
      config.selectedNumerology = next;
    }
  }

  private allCodexOptionIds(source: string, type: 'spelling' | 'numerology'): string[] {
    return [...new Set(this.verses.flatMap(verse => verse.lines
      .filter(line => line.source === source && line.type === type)
      .map(line => line.optionId ?? line.label)))];
  }

  get validFontSize(): boolean {
    const size = this.draftConfig?.fontSize;
    return typeof size === 'number' && Number.isFinite(size) && size > 0;
  }

  get availableCodices(): string[] {
    if (!this.draftConfig) {
      return [];
    }
    return [...new Set(this.versesForConfig(this.draftConfig).flatMap(verse =>
      verse.lines.filter(line => line.type === 'original' || line.type === 'interlinear')
        .map(line => line.source)
    ))];
  }

  get selectedCodex(): string | null {
    const sources = this.availableCodices;
    return this.activeCodex && sources.includes(this.activeCodex) ? this.activeCodex : sources[0] ?? null;
  }

  draftCodexConfig(source: string): HolyViewerCodexConfig {
    if (!this.draftConfig) {
      throw new Error('Cannot edit codex settings while the dialog is closed.');
    }
    return this.draftConfig.codices[source] ??= structuredClone(defaultHolyViewerCodexConfig);
  }

  codexVariations(source: string): HolyViewerVariationOption[] {
    return this.variationOptions.filter(option => option.source === source);
  }

  variationTargets(source: string): string[] {
    return [...new Set(this.codexVariations(source).map(option => option.target))];
  }

  variationOption(source: string, target: string, id: string): HolyViewerVariationOption | undefined {
    return this.variationOptions.find(option => option.source === source && option.target === target && option.id === id);
  }

  selectedVariationOptions(source: string, target: string): HolyViewerVariationOption[] {
    const config = this.draftCodexConfig(source);
    return (config.selectedVariations[target] ?? [])
      .map(id => this.variationOption(source, target, id))
      .filter((option): option is HolyViewerVariationOption => option !== undefined);
  }

  addSelectedVariation(source: string, target: string): void {
    const id = this.selectedVariationToAdd[target];
    const option = id ? this.variationOption(source, target, id) : undefined;
    if (option) {
      this.setVariation(option, true, this.selectedVariationMode[target] ?? 'overwrite');
    }
    this.selectedVariationToAdd[target] = '';
  }

  removeVariation(option: HolyViewerVariationOption): void {
    if (!confirm(`Remove "${option.name}" from the selected variations for "${option.target}"?`)) return;
    this.setVariation(option, false);
  }

  variationMode(option: HolyViewerVariationOption): HolyViewerVariationMode {
    return this.draftCodexConfig(option.source).variationModes?.[option.target]?.[option.id]
      ?? this.draftConfig?.variationMode ?? 'overwrite';
  }

  startVariationDrag(option: HolyViewerVariationOption, event: DragEvent): void {
    this.draggedVariation = { source: option.source, target: option.target, id: option.id };
    event.dataTransfer?.setData('text/plain', option.id);
    if (event.dataTransfer) {
      event.dataTransfer.effectAllowed = 'move';
    }
  }

  allowVariationDrop(event: DragEvent): void {
    event.preventDefault();
    if (event.dataTransfer) {
      event.dataTransfer.dropEffect = 'move';
    }
  }

  dropVariation(option: HolyViewerVariationOption, event: DragEvent): void {
    event.preventDefault();
    const dragged = this.draggedVariation;
    this.draggedVariation = null;
    if (!dragged || dragged.source !== option.source || dragged.target !== option.target
      || dragged.id === option.id || !this.draftConfig) {
      return;
    }
    const config = this.draftCodexConfig(option.source);
    const selected = [...(config.selectedVariations[option.target] ?? [])];
    const from = selected.indexOf(dragged.id);
    const to = selected.indexOf(option.id);
    if (from < 0 || to < 0) {
      return;
    }
    selected.splice(from, 1);
    selected.splice(to, 0, dragged.id);
    config.selectedVariations[option.target] = selected;
  }

  endVariationDrag(): void {
    this.draggedVariation = null;
  }

  navigateCodexTabs(event: KeyboardEvent): void {
    const sources = this.availableCodices;
    if (!sources.length) {
      return;
    }
    const index = sources.indexOf(this.selectedCodex ?? '');
    let next: number;
    switch (event.key) {
      case 'ArrowRight': next = (index + 1) % sources.length; break;
      case 'ArrowLeft': next = (index - 1 + sources.length) % sources.length; break;
      case 'Home': next = 0; break;
      case 'End': next = sources.length - 1; break;
      default: return;
    }
    event.preventDefault();
    this.activeCodex = sources[next];
    const tabs = (event.currentTarget as HTMLElement).querySelectorAll<HTMLButtonElement>('[role="tab"]');
    tabs[next]?.focus();
  }

  openSettings(): void {
    if (!this.configurable) {
      return;
    }
    this.draftConfig = structuredClone(this.config);
    this.applyError = '';
    this.draftConfig.passageBook = this.currentBook || this.draftConfig.passageBook;
    if (this.currentBook) this.bookDraftChange.emit(this.currentBook);
    if (this.draftConfig.passage === undefined) {
      const chapter = this.verses[0]?.chapter ?? 1;
      this.draftConfig.passage = this.draftConfig.scope === 'chapter' ? `${chapter}`
        : this.draftConfig.scope === 'verse' ? `${chapter}:${this.draftConfig.verse}`
        : `${chapter}:${Math.min(this.draftConfig.startVerse, this.draftConfig.endVerse)}-${Math.max(this.draftConfig.startVerse, this.draftConfig.endVerse)}`;
    }
    this.draftConfig.fontSize ??= defaultHolyViewerConfig.fontSize;
    this.draftConfig.showLineLabels ??= true;
    this.draftConfig.textAlignment ??= 'left';
    this.draftConfig.variationMode ??= 'overwrite';
    this.activeCodex = null;
    this.underlineChoice = '';
    this.underlineMessage = '';
    this.underlineKind = 'original';
    this.selectedVariationToAdd = {};
    this.selectedVariationMode = {};
    this.notifyPassageDraft();
    for (const source of new Set(this.verses.flatMap(verse => verse.lines.map(line => line.source)))) {
      this.draftCodexConfig(source);
    }
    this.settingsOpen = true;
  }

  closeSettings(): void {
    if (this.applyingBook) return;
    this.settingsOpen = false;
    this.draftConfig = null;
    this.passageBuilderOpen = false;
  }

  saveSettings(): void {
    if (!this.draftConfig || !this.validFontSize || this.passageError || this.draftBookLoading || this.draftBookError || this.applyingBook) {
      return;
    }
    const config = structuredClone(this.draftConfig);
    if (this.currentBook && config.passageBook !== this.currentBook) {
      this.applyingBook = true;
      this.applyError = '';
      this.bookConfigChange.emit({
        config,
        complete: success => {
          this.applyingBook = false;
          if (success) this.closeSettings();
          else this.applyError = 'Unable to open the selected book. Check the console for details and try again.';
        }
      });
      return;
    }
    this.config = config;
    this.configChange.emit(config);
    this.closeSettings();
  }

  setVariation(option: HolyViewerVariationOption, checked: boolean, mode: HolyViewerVariationMode = 'overwrite'): void {
    if (!this.draftConfig) {
      return;
    }
    const config = this.draftCodexConfig(option.source);
    const selected = config.selectedVariations[option.target] ?? [];
    config.selectedVariations[option.target] = checked
      ? [...selected.filter(id => id !== option.id), option.id]
      : selected.filter(id => id !== option.id);
    if (checked) {
      const modes = config.variationModes ??= {};
      (modes[option.target] ??= {})[option.id] = mode;
    } else {
      const modes = config.variationModes?.[option.target];
      if (modes) {
        delete modes[option.id];
      }
    }
  }

  setHoveredAssociations(associations: string[] | undefined): void {
    this.hoveredAssociations = associations ?? [];
  }

  hasHoveredRelation(associations: string[] | undefined): boolean {
    return Boolean(associations?.some(id => this.hoveredAssociations.includes(id)));
  }

  pieceText(line: HolyViewerLine, piece: HolyViewerPiece): string {
    if (!line.variationTarget || !piece.variations) {
      return piece.text;
    }

    const codex = this.getCodexConfig(line.source);
    const selected = codex.selectedVariations[line.variationTarget] ?? [];
    const modes = codex.variationModes?.[line.variationTarget];
    return composeMixedVariationText(piece.text, piece.variations, selected.map(id => ({
      id, mode: modes?.[id] ?? this.config.variationMode ?? 'overwrite'
    })));
  }

  linePieces(line: HolyViewerLine, config = this.config): HolyViewerPiece[] {
    if (!line.variationTarget) return line.pieces;
    const codex = config.codices[line.source] ?? defaultHolyViewerCodexConfig;
    const modes = codex.variationModes?.[line.variationTarget];
    const selected = (codex.selectedVariations[line.variationTarget] ?? []).map(id => ({
      id, mode: modes?.[id] ?? config.variationMode ?? 'overwrite'
    }));
    return composeVariationPieces(line.pieces, selected);
  }

  isPunctuation(text: string): boolean {
    return /^\p{General_Category=Punctuation}+$/u.test(text);
  }

  readonly sectionNames: Array<{ key: HolyViewerSection; label: string }> = [
    { key: 'customTranslation', label: 'Custom translation' },
    { key: 'transliteration', label: 'Transliteration' }
  ];
}
