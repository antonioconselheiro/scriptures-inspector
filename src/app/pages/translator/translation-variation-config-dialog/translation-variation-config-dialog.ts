import { CdkDragDrop, DragDropModule, moveItemInArray } from '@angular/cdk/drag-drop';
import { Component, Input } from '@angular/core';
import { FormBuilder, FormGroup, FormsModule, ReactiveFormsModule, Validators } from '@angular/forms';
import { ModalableDirective } from '@belomonte/async-modal-ngx';
import { BookTranslationTarget, VariationSuggestion } from '@domain/book-translation-target-model';
import { Language } from '@domain/language-model';
import { LanguageUnionType } from '@domain/language-union-type';
import { matchesDialogSearch } from '../matches-dialog-search';
import { TransliterationPipe } from '../transliteration-pipe';
import { addVariationSuggestion, removeTranslationVariation } from '../translation-editor/shared/project/translation-variations';
import { v4 as uuidv4 } from 'uuid';
import { Subject } from 'rxjs';

@Component({
  selector: 'app-translation-variation-config-dialog',
  imports: [
    ReactiveFormsModule,
    FormsModule,
    DragDropModule
  ],
  templateUrl: './translation-variation-config-dialog.html',
  styleUrl: './translation-variation-config-dialog.scss',
})
export class TranslationVariationConfigDialog extends ModalableDirective<BookTranslationTarget, boolean> {

  @Input() book: BookTranslationTarget | null = null;
  @Input() language: Language | null = null;
  @Input() languageSource: LanguageUnionType | null = null;
  form: FormGroup<any>;
  suggestionForm: FormGroup;
  selectedVariationId: string | null = null;
  suggestionError = '';
  search = '';
  sortBy: 'source' | 'value' = 'source';
  private readonly collator = new Intl.Collator(undefined, { usage: 'sort', sensitivity: 'base', numeric: true });
  private readonly transliteration = new TransliterationPipe();

  override response = new Subject<boolean | void>();

  constructor(
    fb: FormBuilder
  ) {
    super();
    this.form = fb.group({
      variant: ['', [Validators.required]]
    });
    this.suggestionForm = fb.group({
      source: ['', [Validators.required]],
      value: ['', [Validators.required]]
    });
  }

  override onInjectData(book: BookTranslationTarget): void {
    this.book = book;
  }

  getVariations(): Array<{
    key: string,
    name: string
  }> {
    const book = this.book;
    if (!book) {
      return [];
    }

    return Object.keys(book.variations).map(key => {
      return {
        key,
        ...book.variations[key]
      }
    });
  }

  drop(event: CdkDragDrop<BookTranslationTarget['variations']>): void {
    const book = this.book;
    if (!book || event.previousIndex === event.currentIndex) {
      return;
    }

    const variationKeys = Object.keys(book.variations);
    moveItemInArray(variationKeys, event.previousIndex, event.currentIndex);
    book.variations = Object.fromEntries(
      variationKeys.map(key => [key, book.variations[key]])
    );
  }

  onChangeVariantName(id: string, value: string): void {
    if (this.book) {
      this.book.variations[id] = {
        ...this.book.variations[id], name: value
      };
    }
  }

  openSuggestions(id: string): void {
    this.selectedVariationId = id;
    this.suggestionError = '';
    this.suggestionForm.reset();
  }

  get suggestions(): VariationSuggestion[] {
    return this.selectedVariationId && this.book
      ? this.book.variations[this.selectedVariationId]?.suggestions ?? [] : [];
  }

  get visibleSuggestions(): VariationSuggestion[] {
    return this.suggestions.filter(suggestion => matchesDialogSearch(this.search, [
      suggestion.source,
      this.languageSource ? this.transliteration.transform(suggestion.source, this.languageSource) : '',
      suggestion.value
    ])).sort((a, b) => this.collator.compare(
      a[this.sortBy].normalize('NFC').replace(/[^\p{L}]/gu, ''),
      b[this.sortBy].normalize('NFC').replace(/[^\p{L}]/gu, '')
    ));
  }

  normalizeSearch(): void {
    this.search = this.language?.normalizeFn?.(this.search) ?? this.search;
  }

  addSuggestion(): void {
    const { source, value } = this.suggestionForm.value;
    if (!this.book || !this.selectedVariationId || !source?.trim() || !value?.length) {
      this.suggestionError = 'Both fields are required.';
      return;
    }
    if (!addVariationSuggestion(this.book, this.selectedVariationId, source, value)) {
      this.suggestionError = 'This suggestion already exists.';
      return;
    }
    this.suggestionError = '';
    this.suggestionForm.reset();
  }

  updateSuggestion(suggestion: VariationSuggestion, input: HTMLInputElement): void {
    const value = input.value;
    if (!value.length || this.suggestions.some(item =>
      item !== suggestion && item.source === suggestion.source && item.value === value)) {
      this.suggestionError = 'The value must be nonempty and the association must be unique.';
      input.value = suggestion.value;
      return;
    }
    suggestion.value = value;
    this.suggestionError = '';
  }

  deleteSuggestion(suggestion: VariationSuggestion): void {
    const index = this.suggestions.indexOf(suggestion);
    if (index >= 0) this.suggestions.splice(index, 1);
    this.suggestionError = '';
  }

  onAddVariantSubmit(): void {
    if (this.form.valid && this.book) {
      const { variant } = this.form.value;
      const id = uuidv4();

      this.book.variations[id] = {
        name: variant
      };

      this.form.reset();
    } else {
      this.form.markAllAsTouched();
    }
  }

  deleteVariant(key: string): void {
    if (this.book) {
      if (confirm('Are you sure you want to remove this variation? This deletion is irreversible.')) {
        removeTranslationVariation(this.book, key);
      }
    }
  }
}
