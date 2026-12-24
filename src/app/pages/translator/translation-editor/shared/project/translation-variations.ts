import { BookTranslationTarget } from '@domain/book-translation-target-model';
import { BookVerseTranslationTargetVariation } from '@domain/book-verse-translation-target-variation-model';

export type VariationCompositionMode = 'overwrite' | 'merge';
export interface VariationSelection {
  id: string;
  mode: VariationCompositionMode;
}

export function suggestionSource(interlinearValue: string): string {
  return interlinearValue.replace(/^\d+-/, '');
}

export function addVariationSuggestion(
  book: BookTranslationTarget, id: string, source: string, value: string
): boolean {
  const variation = book.variations[id];
  if (!variation || !source.trim() || !value.length) return false;
  const suggestions = variation.suggestions ??= [];
  if (suggestions.some(item => item.source === source && item.value === value)) return false;
  suggestions.push({ source, value });
  return true;
}

export function removeTranslationVariation(book: BookTranslationTarget, id: string): void {
  delete book.variations[id];
  for (const chapter of book.chapters) {
    for (const verse of chapter?.verses ?? []) {
      if (verse?.variations) delete verse.variations[id];
    }
  }
}

type Variation = string | BookVerseTranslationTargetVariation;
type Variations = Record<string, Variation | undefined>;

function variationValue(variation: Variation | undefined): string | undefined {
  if (typeof variation === 'string') return variation || undefined;
  return variation?.value || undefined;
}

function selectVariation(variations: Variations, selected: string[]): Variation | undefined {
  for (let index = selected.length - 1; index >= 0; index--) {
    const value = variations[selected[index]];
    if (variationValue(value) !== undefined || (typeof value === 'object' && (value.empty || value.trim))) return value;
  }
  return undefined;
}

export function selectVariationText(original: string, variations: Variations, selected: string[]): string {
  const selectedVariation = selectVariation(variations, selected);
  return selectedVariation === undefined ? original : variationValue(selectedVariation) ?? '';
}

export function composeVariationText(
  original: string,
  variations: Variations,
  selected: string[],
  mode: VariationCompositionMode = 'overwrite'
): string {
  if (mode === 'overwrite') {
    return selectVariationText(original, variations, selected);
  }

  const alternatives = selected
    .map(id => variationValue(variations[id]))
    .filter((value): value is string => value !== undefined);
  if (!alternatives.length) {
    return original;
  }
  const base = original ? `${original} ` : '';
  return `${base}(${alternatives.join('; ')})`;
}

export function composeMixedVariationText(
  original: string,
  variations: Variations,
  selected: VariationSelection[]
): string {
  const overwritten = composeVariationText(
    original, variations, selected.filter(item => item.mode === 'overwrite').map(item => item.id)
  );
  return composeVariationText(
    overwritten, variations, selected.filter(item => item.mode === 'merge').map(item => item.id), 'merge'
  );
}

export function composeVariationPieces<T extends { text: string; variations?: Variations }>(
  pieces: T[], selected: VariationSelection[]
): T[] {
  const overwritten = selected.filter(item => item.mode === 'overwrite').map(item => item.id);
  const resolved = pieces.map(piece => ({
    ...piece,
    text: composeMixedVariationText(piece.text, piece.variations ?? {}, selected)
  }));
  for (let index = 0; index < pieces.length; index++) {
    const variation = selectVariation(pieces[index].variations ?? {}, overwritten);
    if (typeof variation !== 'object' || !variation.trim) continue;
    for (let left = index - 1; left >= 0; left--) {
      resolved[left].text = resolved[left].text.replace(/[ \t\r\n\f\v]+$/, '');
      if (resolved[left].text) break;
    }
    for (let right = index + 1; right < resolved.length; right++) {
      resolved[right].text = resolved[right].text.replace(/^[ \t\r\n\f\v]+/, '');
      if (resolved[right].text) break;
    }
  }
  return resolved;
}
