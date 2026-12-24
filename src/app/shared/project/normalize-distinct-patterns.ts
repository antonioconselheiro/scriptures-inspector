import { DistinctPattern, DistinctPatternEntries, PatternsSerialized } from '@domain/patterns-serialized-model';

type LegacyPatterns = Omit<PatternsSerialized, 'distinct'> & {
  distinct?: unknown;
  wordDistinct?: unknown;
};

function readEntries(value: unknown, label: string): DistinctPatternEntries {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throw new Error(`Invalid distinct patterns: ${label}`);
  }
  const entries: DistinctPatternEntries = {};
  for (const [key, raw] of Object.entries(value)) {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)
      || Object.entries(raw).some(([type, text]) =>
        (type !== 'prefix' && type !== 'suffix') || typeof text !== 'string')) {
      throw new Error(`Invalid distinct pattern: ${label}.${key}`);
    }
    Object.defineProperty(entries, key, { value: { ...raw }, enumerable: true, writable: true, configurable: true });
  }
  return entries;
}

function mergeEntries(target: DistinctPatternEntries, source: DistinctPatternEntries, label: string): void {
  for (const [key, pattern] of Object.entries(source)) {
    const current = Object.hasOwn(target, key) ? target[key] : undefined;
    if (current && (['prefix', 'suffix'] as const).some(type =>
      current[type] !== undefined && pattern[type] !== undefined && current[type] !== pattern[type]
    )) {
      throw new Error(`Conflicting distinct patterns: ${label}.${key}`);
    }
    Object.defineProperty(target, key, {
      value: { ...current, ...pattern }, enumerable: true, writable: true, configurable: true
    });
  }
}

export function normalizedDistinctEntries(
  entries: DistinctPatternEntries,
  normalize: (value: string) => string
): Map<string, DistinctPattern> {
  const result = new Map<string, DistinctPattern>();
  for (const [key, pattern] of Object.entries(entries)) {
    const normalizedKey = normalize(key);
    const previous = result.get(normalizedKey);
    const current = { ...previous };
    for (const type of ['prefix', 'suffix'] as const) {
      if (pattern[type] === undefined) continue;
      const value = normalize(pattern[type]);
      if (current[type] !== undefined && current[type] !== value) {
        throw new Error(`Conflicting normalized distinct patterns: ${normalizedKey} (${type})`);
      }
      current[type] = value;
    }
    if (previous && (current.prefix?.length ?? 0) + (current.suffix?.length ?? 0) > normalizedKey.length) {
      throw new Error(`Overlapping normalized distinct patterns: ${normalizedKey}`);
    }
    result.set(normalizedKey, current);
  }
  return result;
}

export function normalizeDistinctPatterns(patterns: PatternsSerialized): void {
  const legacy: LegacyPatterns = patterns;
  if (legacy.distinct !== undefined && (!legacy.distinct || typeof legacy.distinct !== 'object'
    || Array.isArray(legacy.distinct))) {
    throw new Error('Invalid distinct patterns');
  }
  const segment: DistinctPatternEntries = {};
  const word: DistinctPatternEntries = {};
  for (const [key, value] of Object.entries(legacy.distinct ?? {})) {
    const grouped = (key === 'word' || key === 'segment') && value !== null
      && typeof value === 'object' && !Array.isArray(value)
      && !Object.values(value).some(item => typeof item === 'string');
    if (grouped) {
      mergeEntries(key === 'word' ? word : segment, readEntries(value, `distinct.${key}`), key);
    } else {
      mergeEntries(segment, readEntries({ [key]: value }, 'distinct'), 'segment');
    }
  }
  if (legacy.wordDistinct !== undefined) {
    mergeEntries(word, readEntries(legacy.wordDistinct, 'wordDistinct'), 'word');
  }
  patterns.distinct = {
    ...(Object.keys(segment).length ? { segment } : {}),
    ...(Object.keys(word).length ? { word } : {})
  };
  delete legacy.wordDistinct;
}
