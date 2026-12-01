export type BookVerseTranslationTargetVariation =
  | { value: string; empty?: never; trim?: never }
  | { empty: true; value?: never; trim?: never }
  | { trim: true; value?: never; empty?: never };