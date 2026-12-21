
import { Component, Input, OnChanges } from '@angular/core';
import { FormBuilder, FormGroup, FormsModule, ReactiveFormsModule, Validators } from '@angular/forms';
import { ModalableDirective } from '@belomonte/async-modal-ngx';
import { Language } from '@domain/language-model';
import { LanguageUnionType } from '@domain/language-union-type';
import { PatternsSerialized } from '@domain/patterns-serialized-model';
import { languageMetadataRecord } from '@shared/language-metadata/language-metadata-record';
import { Subject } from 'rxjs';
import { PatternsService } from '../patterns-service';
import { normalizeDistinctPatterns } from '@shared/project/normalize-distinct-patterns';
import { TransliterationPipe } from '../transliteration-pipe';

type PatternSortField = 'insertion' | 'type' | 'pattern';
type PatternType = 'prefix' | 'suffix' | 'lexeme';
type PatternSortOrder =
  | 'insertion-asc'
  | 'insertion-desc'
  | 'alphabetical-asc'
  | 'alphabetical-desc'
  | 'length-asc'
  | 'length-desc'
  | 'prefix-first'
  | 'suffix-first'
  | 'lexeme-first';

@Component({
  selector: 'app-patterns-dialog',
  imports: [
    ReactiveFormsModule,
    FormsModule,
    TransliterationPipe
  ],
  templateUrl: './patterns-dialog.html',
  styleUrl: './patterns-dialog.scss'
})
export class PatternsDialog extends ModalableDirective<{ language: LanguageUnionType, patterns: PatternsSerialized }, PatternsSerialized> implements OnChanges {

  readonly indexNotFound = -1;
  languageMetadataRecord: Record<string, Language> = languageMetadataRecord;
  @Input({ required: true }) patterns!: PatternsSerialized;
  @Input({ required: true }) language!: LanguageUnionType;
  @Input({ required: true }) languageMetadata!: Language;
  sortedPatterns: Array<{
    type: PatternType;
    pattern: string;
    index: number;
    onlyInContext?: string;
    contextScope?: 'word';
  }> = [];
  sortBy: PatternSortField = 'insertion';
  sortOrder: PatternSortOrder = 'insertion-asc';
  readonly sortOrderOptions: Record<PatternSortField, Array<{ value: PatternSortOrder; label: string }>> = {
    insertion: [
      { value: 'insertion-asc', label: 'Insertion order' },
      { value: 'insertion-desc', label: 'Reverse insertion order' }
    ],
    type: [
      { value: 'prefix-first', label: 'Prefix first' },
      { value: 'suffix-first', label: 'Suffix first' },
      { value: 'lexeme-first', label: 'Lexeme first' }
    ],
    pattern: [
      { value: 'alphabetical-asc', label: 'Alphabetical (A–Z)' },
      { value: 'alphabetical-desc', label: 'Alphabetical (Z–A)' },
      { value: 'length-asc', label: 'Shortest first' },
      { value: 'length-desc', label: 'Longest first' }
    ]
  };
  form: FormGroup<any>;

  override response = new Subject<PatternsSerialized | void>();
  private readonly collator = new Intl.Collator(undefined, {
    usage: 'sort',
    sensitivity: 'base',
    numeric: true
  });

  constructor(
    fb: FormBuilder,
    private patternsService: PatternsService
  ) {
    super();
    this.form = fb.group({
      word: ['', [Validators.required]],
      type: ['prefix', [Validators.required]]
    });
  }

  override onInjectData(data: { language: LanguageUnionType, patterns: PatternsSerialized }): void {
    this.patterns = data.patterns;
    this.language = data.language;
    this.sortPatterns();
  }

  ngOnChanges(): void {
    if (this.patterns) {
      this.sortPatterns();
    }
  }

  onSortByChange(sortBy: PatternSortField): void {
    this.sortBy = sortBy;
    this.sortOrder = sortBy === 'insertion'
      ? 'insertion-asc'
      : sortBy === 'type'
        ? 'prefix-first'
        : 'alphabetical-asc';
    this.sortPatterns();
  }

  sortPatterns(): void {
    normalizeDistinctPatterns(this.patterns);
    const patterns: typeof this.sortedPatterns = (['prefix', 'suffix', 'lexeme'] as const).flatMap(type =>
      this.patterns[type].map((pattern, index) => ({ type, pattern, index }))
    );
    for (const [segment, pattern] of Object.entries(this.patterns.distinct?.segment ?? {})) {
      for (const distinctType of ['prefix', 'suffix'] as const) {
        const value = pattern[distinctType];
        if (value) {
          patterns.push({
            type: distinctType,
            pattern: value,
            index: patterns.length,
            onlyInContext: segment
          });
        }
      }
    }
    for (const [word, pattern] of Object.entries(this.patterns.distinct?.word ?? {})) {
      for (const type of ['prefix', 'suffix'] as const) {
        const value = pattern[type];
        if (value) {
          patterns.push({ type, pattern: value, index: patterns.length, onlyInContext: word, contextScope: 'word' });
        }
      }
    }

    if (this.sortBy === 'insertion') {
      this.sortedPatterns = this.sortOrder === 'insertion-desc' ? patterns.reverse() : patterns;
      return;
    }

    if (this.sortBy === 'type') {
      const priority = this.sortOrder === 'suffix-first'
        ? { suffix: 0, prefix: 1, lexeme: 2 }
        : this.sortOrder === 'lexeme-first'
          ? { lexeme: 0, prefix: 1, suffix: 2 }
          : { prefix: 0, suffix: 1, lexeme: 2 };
      this.sortedPatterns = patterns.sort((a, b) => priority[a.type] - priority[b.type]);
      return;
    }

    const descending = this.sortOrder === 'alphabetical-desc';
    const byLength = this.sortOrder === 'length-asc' || this.sortOrder === 'length-desc';
    const lengthDirection = this.sortOrder === 'length-desc' ? -1 : 1;
    this.sortedPatterns = patterns.sort((a, b) => {
      if (byLength) {
        const lengthDifference = Array.from(a.pattern).length - Array.from(b.pattern).length;
        if (lengthDifference) {
          return lengthDifference * lengthDirection;
        }
      }

      const alphabeticalDifference = this.collator.compare(
        this.alphabeticCharactersOnly(a.pattern),
        this.alphabeticCharactersOnly(b.pattern)
      );
      if (alphabeticalDifference) {
        return descending ? -alphabeticalDifference : alphabeticalDifference;
      }

      const contextDifference = this.collator.compare(
        this.alphabeticCharactersOnly(a.onlyInContext ?? ''),
        this.alphabeticCharactersOnly(b.onlyInContext ?? '')
      );
      return descending ? -contextDifference : contextDifference;
    });
  }

  deletePattern(item: typeof this.sortedPatterns[number]): void {
    const context = item.onlyInContext
      ? ` in the ${item.contextScope === 'word' ? 'whole word' : 'context'} "${item.onlyInContext}"`
      : '';
    if (!confirm(`Delete the ${item.type} pattern "${item.pattern}"${context}?`)) return;
    if (item.onlyInContext && item.type !== 'lexeme') {
      this.patternsService.deleteDistinctPattern(this.patterns, item.onlyInContext, item.type, item.contextScope);
    } else {
      this.patternsService.deletePattern(this.patterns, item.type, item.index);
    }
    this.sortPatterns();
  }

  onAddPatternSubmit(): void {
    if (this.form.valid) {
      const { type, word } = this.form.value;

      this.patternsService.addPattern(this.patterns, type, this.languageMetadata, word);
      this.sortPatterns();
      this.form.reset({ word: '', type: 'prefix' });
    } else {
      this.form.markAllAsTouched();
    }
  }

  private alphabeticCharactersOnly(value: string): string {
    return value.normalize('NFC').replace(/[^\p{L}]/gu, '');
  }
}
