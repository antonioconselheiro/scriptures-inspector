import { Injectable } from '@angular/core';
import { Language } from '@domain/language-model';
import { PatternsSerialized } from '@domain/patterns-serialized-model';
import { SegmentationChanges } from './translation-editor/shared/segmentation-changes';
import { normalizedDistinctEntries, normalizeDistinctPatterns } from '@shared/project/normalize-distinct-patterns';

@Injectable({
  providedIn: 'root',
})
export class PatternsService {
  constructor(private segmentationChanges: SegmentationChanges) {}

  addPattern(patterns: PatternsSerialized, type: 'prefix' | 'suffix' | 'lexeme', language: Language, word: string): void {
    const normalize = language.normalizeFn ?? ((value: string) => value);
    const normalized = normalize(word);
    normalizeDistinctPatterns(patterns);
    if (!patterns[type].some(pattern => normalize(pattern) === normalized)) {
      patterns[type].push(normalized);
      this.segmentationChanges.patternsChanged();
    }
  }

  deletePattern(patterns: PatternsSerialized, type: 'prefix' | 'suffix' | 'lexeme', index: number): void {
    patterns[type].splice(index, 1);
    this.segmentationChanges.patternsChanged();
  }

  addDistinctPattern(
    patterns: PatternsSerialized,
    type: 'prefix' | 'suffix',
    language: Language,
    segment: string,
    word: string,
    scope: 'segment' | 'word' = 'segment'
  ): void {
    const normalize = language.normalizeFn ?? ((value: string) => value);
    const normalizedSegment = normalize(segment);
    const normalizedWord = normalize(word);
    const matches = type === 'prefix'
      ? normalizedSegment.startsWith(normalizedWord)
      : normalizedSegment.endsWith(normalizedWord);
    if (!normalizedSegment || !normalizedWord || normalizedWord.length >= normalizedSegment.length || !matches) {
      throw new Error(`Cannot define ${word} as a distinct ${type} for ${segment}`);
    }

    normalizeDistinctPatterns(patterns);
    const entries = (patterns.distinct ??= {})[scope] ??= {};
    const existingKeys = Object.keys(entries).filter(key => normalize(key) === normalizedSegment);
    const existing = normalizedDistinctEntries(
      Object.fromEntries(existingKeys.map(key => [key, entries[key]])), normalize
    ).get(normalizedSegment);
    const otherType = type === 'prefix' ? 'suffix' : 'prefix';
    const other = existing?.[otherType] ?? '';
    if (other.length + normalizedWord.length > normalizedSegment.length) {
      throw new Error(`Overlapping distinct patterns for ${segment}`);
    }
    for (const key of existingKeys) delete entries[key];
    Object.defineProperty(entries, normalizedSegment, {
      value: { ...existing, [type]: normalizedWord }, enumerable: true, writable: true, configurable: true
    });
    this.segmentationChanges.patternsChanged();
  }

  deleteDistinctPattern(
    patterns: PatternsSerialized,
    segment: string,
    type: 'prefix' | 'suffix',
    scope: 'segment' | 'word' = 'segment'
  ): void {
    normalizeDistinctPatterns(patterns);
    const distinct = patterns.distinct?.[scope];
    const pattern = distinct?.[segment];
    if (!pattern) {
      return;
    }

    delete pattern[type];
    if (Object.keys(pattern).length === 0) {
      delete distinct[segment];
    }
    this.segmentationChanges.patternsChanged();
  }
}
