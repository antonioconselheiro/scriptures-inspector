import { BookMetadataTarget } from '@domain/book-metadata-target-model';
import { BookTranslationTarget } from '@domain/book-translation-target-model';
import { normalizeDistinctPatterns } from '@shared/project/normalize-distinct-patterns';

export function importBookMetadata(
  destination: BookMetadataTarget, source: BookMetadataTarget, override: boolean
): void {
  for (const [key, lexical] of Object.entries(source.lexical)) {
    if (lexical && (override || !destination.lexical[key])) {
      destination.lexical[key] = { ...lexical };
    }
  }
  for (const type of ['lexeme', 'prefix', 'suffix'] as const) {
    destination.patterns[type] = [...new Set([...destination.patterns[type], ...source.patterns[type]])];
  }
  const importedPatterns = structuredClone(source.patterns);
  normalizeDistinctPatterns(destination.patterns);
  normalizeDistinctPatterns(importedPatterns);
  for (const scope of ['segment', 'word'] as const) {
    const imported = importedPatterns.distinct?.[scope];
    if (!imported) continue;
    const target = (destination.patterns.distinct ??= {})[scope] ??= {};
    for (const [segment, pattern] of Object.entries(imported)) {
      const current = target[segment];
      target[segment] = override || !current ? { ...pattern } : { ...pattern, ...current };
    }
  }
}

export function importBookVariations(destination: BookTranslationTarget, source: BookTranslationTarget): void {
  for (const [id, imported] of Object.entries(source.variations)) {
    const existing = destination.variations[id];
    if (!existing) {
      destination.variations[id] = {
        ...imported,
        ...(imported.suggestions ? { suggestions: imported.suggestions.map(item => ({ ...item })) } : {})
      };
      continue;
    }
    if (!imported.suggestions?.length) continue;
    const suggestions = existing.suggestions ??= [];
    for (const suggestion of imported.suggestions) {
      if (!suggestions.some(item => item.source === suggestion.source && item.value === suggestion.value)) {
        suggestions.push({ ...suggestion });
      }
    }
  }
}
