export interface DistinctPattern {
  prefix?: string;
  suffix?: string;
}

export type DistinctPatternEntries = Record<string, DistinctPattern>;

export interface DistinctPatterns {
  word?: DistinctPatternEntries;
  segment?: DistinctPatternEntries;
}

export interface PatternsSerialized {
  distinct?: DistinctPatterns;
  prefix: Array<string>;
  suffix: Array<string>;
  lexeme: Array<string>;
}