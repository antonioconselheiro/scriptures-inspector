import { Book } from './book-model';
import { BookVerseTranslationTarget } from './book-verse-translation-target-model';

export interface VariationSuggestion {
  source: string;
  value: string;
}

export type BookTranslationTarget = Book<{
  variations: Record<string, { name: string; suggestions?: VariationSuggestion[] }>
}, BookVerseTranslationTarget>;
