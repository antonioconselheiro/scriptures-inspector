import { Component, Input, OnInit } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ModalableDirective } from '@belomonte/async-modal-ngx';
import { BookMetadataAttributes } from '@domain/book-metadata-attributes-model';
import { Book } from '@domain/book-model';
import { BookVerse } from '@domain/book-verse-model';
import { CurrentBook } from '@domain/current-book-model';
import { Subject } from 'rxjs';
import { ProjectDataService } from '../translation-editor/shared/project/project-data-service';
import { SourceBook } from '@domain/source-book-model';
import { ProjectMetadataService } from '../translation-editor/shared/project/project-metadata-service';
import { cleanUnusedLexical } from '../translation-editor/shared/project/clean-unused-lexical';
import { removeLexical } from '../translation-editor/shared/project/remove-lexical';
import { Language } from '@domain/language-model';
import { LanguageUnionType } from '@domain/language-union-type';
import { MorphemeType } from '@domain/morpheme-type';
import { SortField } from './sort-field-type';
import { SortOrder } from './sort-order-type';
import { SegmentationChanges } from '../translation-editor/shared/segmentation-changes';
import { TransliterationPipe } from '../transliteration-pipe';
import { matchesDialogSearch } from '../matches-dialog-search';

@Component({
  selector: 'app-lexical-dictionary-dialog',
  imports: [FormsModule, TransliterationPipe],
  providers: [TransliterationPipe],
  templateUrl: './lexical-dictionary-dialog.html',
  styleUrl: './lexical-dictionary-dialog.scss'
})
export class LexicalDictionaryDialog extends ModalableDirective<{
  bookMetadata: Book<BookMetadataAttributes, any>,
  bookSource: Readonly<Book<object, BookVerse<{ text: string; }>>>;
  language: Language;
  languageSource: LanguageUnionType;
  currentBook: CurrentBook;
}, boolean> implements OnInit {

  @Input() bookSource: SourceBook | null = null;
  @Input() bookMetadata: Book<BookMetadataAttributes, any> | null = null;
  @Input() language: Language | null = null;
  @Input({ required: true }) languageSource!: LanguageUnionType;
  @Input() currentBook: CurrentBook | null = null;
  lexicals: Array<{ key: string; rule: MorphemeType; value: string; }> = [];
  search = '';
  sortBy: SortField = 'insertion';
  sortOrder: SortOrder = 'insertion-asc';

  readonly sortOrderOptions: Record<SortField, Array<{ value: SortOrder; label: string; }>> = {
    insertion: [
      { value: 'insertion-asc', label: 'Insertion order' },
      { value: 'insertion-desc', label: 'Reverse insertion order' }
    ],
    word: [
      { value: 'alphabetical-asc', label: 'Alphabetical (A–Z)' },
      { value: 'alphabetical-desc', label: 'Alphabetical (Z–A)' },
      { value: 'length-asc', label: 'Shortest first' },
      { value: 'length-desc', label: 'Longest first' }
    ],
    lexical: [
      { value: 'alphabetical-asc', label: 'Alphabetical (A–Z)' },
      { value: 'alphabetical-desc', label: 'Alphabetical (Z–A)' },
      { value: 'length-asc', label: 'Shortest first' },
      { value: 'length-desc', label: 'Longest first' }
    ],
    rule: [
      { value: 'prefix-first', label: 'Prefix first' },
      { value: 'root-first', label: 'Root first' },
      { value: 'suffix-first', label: 'Suffix first' }
    ]
  };

  override response = new Subject<boolean | void>();
  private readonly collator = new Intl.Collator(undefined, {
    usage: 'sort',
    sensitivity: 'base',
    numeric: true
  });

  constructor(
    private dataService: ProjectDataService,
    private metadataService: ProjectMetadataService,
    private segmentationChanges: SegmentationChanges,
    private transliterationPipe: TransliterationPipe
  ) {
    super();
  }

  override onInjectData(book: {
    bookMetadata: Book<BookMetadataAttributes, any>,
    bookSource: SourceBook;
    language: Language;
    languageSource: LanguageUnionType;
    currentBook: CurrentBook;
  }): void {
    this.bookMetadata = book.bookMetadata;
    this.bookSource = book.bookSource;
    this.language = book.language;
    this.languageSource = book.languageSource;
    this.currentBook = book.currentBook;
  }

  ngOnInit(): void {
    this.sortLexicals();
  }

  onSortByChange(sortBy: SortField): void {
    this.sortBy = sortBy;
    this.sortOrder = sortBy === 'insertion'
      ? 'insertion-asc'
      : sortBy === 'rule'
        ? 'prefix-first'
        : 'alphabetical-asc';
    this.sortLexicals();
  }

  sortLexicals(): void {
    const lexicals = this.getLexicalDictionary();

    if (this.sortBy === 'insertion') {
      this.lexicals = this.sortOrder === 'insertion-desc' ? lexicals.reverse() : lexicals;
      return;
    }

    const ruleOrder: Record<MorphemeType, number> = {
      prefix: 0,
      root: 1,
      suffix: 2
    };

    if (this.sortBy === 'rule') {
      const priority = this.sortOrder === 'root-first'
        ? { root: 0, prefix: 1, suffix: 2 }
        : this.sortOrder === 'suffix-first'
          ? { suffix: 0, prefix: 1, root: 2 }
          : { prefix: 0, root: 1, suffix: 2 };

      this.lexicals = lexicals.sort((a, b) =>
        priority[a.rule] - priority[b.rule] || ruleOrder[a.rule] - ruleOrder[b.rule]
      );
      return;
    }

    const valueFor = (lexical: typeof this.lexicals[number]): string =>
      this.sortBy === 'word' ? lexical.key : lexical.value;
    const descending = this.sortOrder === 'alphabetical-desc';
    const byLength = this.sortOrder === 'length-asc' || this.sortOrder === 'length-desc';
    const lengthDirection = this.sortOrder === 'length-desc' ? -1 : 1;

    this.lexicals = lexicals.sort((a, b) => {
      const aValue = valueFor(a);
      const bValue = valueFor(b);
      if (byLength) {
        const lengthDifference = Array.from(aValue).length - Array.from(bValue).length;
        if (lengthDifference) {
          return lengthDifference * lengthDirection;
        }
      }

      const alphabeticalDifference = this.collator.compare(
        this.alphabeticCharactersOnly(aValue),
        this.alphabeticCharactersOnly(bValue)
      );
      return descending ? -alphabeticalDifference : alphabeticalDifference;
    });
  }

  private alphabeticCharactersOnly(value: string): string {
    return value.normalize('NFC').replace(/[^\p{L}]/gu, '');
  }

  getLexicalDictionary(): Array<{ key: string; rule: MorphemeType; value: string; }> {
    if (this.bookMetadata) {
      return Object.entries(this.bookMetadata.lexical).map(([key, value]) => {
        const entries: Array<{ key: string; rule: MorphemeType; value: string; }> = [];

        if (value.value) {
          entries.push({
            key,
            value: value.value,
            rule: 'root'
          });
        }

        if (value.prefix) {
          entries.push({
            key,
            value: value.prefix,
            rule: 'prefix'
          });
        }

        if (value.suffix) {
          entries.push({
            key,
            value: value.suffix,
            rule: 'suffix'
          });
        }

        return entries;
      }).flat(1);
    }

    return [];
  }

  matchesSearch(lexical: typeof this.lexicals[number]): boolean {
    return matchesDialogSearch(this.search, [
      lexical.key,
      this.transliterationPipe.transform(lexical.key, this.languageSource),
      lexical.value
    ]);
  }

  normalizeSearch(): void {
    this.search = this.language?.normalizeFn?.(this.search) ?? this.search;
  }

  updateLexical(lexical: typeof this.lexicals[number], input: HTMLInputElement): void {
    if (!this.bookMetadata || !this.language || !this.currentBook) {
      return;
    }

    this.metadataService.updateLexical(
      this.currentBook,
      this.bookMetadata,
      this.language,
      lexical.key,
      input.value,
      lexical.rule
    );
    lexical.value = input.value;
  }

  deleteLexical(key: string, rule: MorphemeType): void {
    if (!this.bookMetadata || !confirm(`Delete the ${rule} lexical entry for "${key}"?`)) return;
    removeLexical(this.bookMetadata, key, rule);
    this.segmentationChanges.lexicalChanged(this.bookMetadata.lexical);
    this.sortLexicals();
  }

  cleanUnusedLexical(): void {
    const clean = confirm('This operation will remove all unused lexicals in this book, confirm?');
    if (clean && this.bookMetadata && this.bookSource && this.language) {
      cleanUnusedLexical(this.bookMetadata, this.bookSource, this.language, this.dataService, this.metadataService);
      this.segmentationChanges.lexicalChanged(this.bookMetadata.lexical);
      this.sortLexicals();
    }
  }
}
