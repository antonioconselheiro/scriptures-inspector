import { Injectable } from '@angular/core';
import { BookMetadataAttributesLexicalModel } from '@domain/book-metadata-attributes-lexical-model';
import { InterlinearBookChapterVerseWordTarget } from '@domain/interlinear-book-chapter-verse-word-target-model';
import { Language } from '@domain/language-model';
import { MorphemeType } from '@domain/morpheme-type';
import { NormalizedWord } from './normalized-word-model';
import { ParsedPatterns } from '@domain/parsed-patterns-model';
import { PatternEntry } from './pattern-entry-model';
import { PatternMatch } from './pattern-match-model';
import { PatternSegment } from './pattern-segment-model';
import { Word } from '@domain/word-model';
import { WordSegment } from '@domain/word-segment-model';

const graphemeSegmenter = new Intl.Segmenter(undefined, { granularity: 'grapheme' });

@Injectable({
  providedIn: 'root'
})
export class ProjectDataService {

  castSegmentIntoMetadataIndexSerialized(
    language: Language,
    segment: WordSegment
  ): string {
    const word = language.normalizeFn ? language.normalizeFn(segment.word) : segment.word;
    return `${segment.index}-${word}`;
  }

  castInterlinearWordTargetIntoMetadataIndexSerialized(
    language: Language,
    interlinearMetadata: InterlinearBookChapterVerseWordTarget
  ): string {
    const word = language.normalizeFn ? language.normalizeFn(interlinearMetadata.originWord) : interlinearMetadata.originWord;
    return `${interlinearMetadata.originIndex}-${word}`;
  }

  splitIntoMatrix(
    language: Language,
    patterns: ParsedPatterns,
    pharse: string
  ): Array<Word> {
    const normalize = language.normalizeFn
      ? language.normalizeFn
      : (text: string) => text;

    /**
     * Prepara todos os patterns uma única vez.
     *
     * O Map contém:
     *
     *   pattern -> RegExp
     *
     * Para a segmentação só precisamos da chave.
     */
    const preparePatterns = (
      entries: Map<string, RegExp>
    ): PatternEntry[] =>
      Array.from(entries.keys())
        .map(text => ({
          text,
          normalized: normalize(text)
        }))
        .filter(item => item.normalized.length > 0)
        .sort(
          (a, b) =>
            b.normalized.length -
            a.normalized.length
        );

    const prefixPatterns =
      preparePatterns(patterns.prefix);

    const suffixPatterns =
      preparePatterns(patterns.suffix);

    const lexemePatterns =
      preparePatterns(patterns.lexeme);

    const distinctPatterns = patterns.distinct.segment;

    /**
     * Normaliza a palavra preservando a correspondência
     * entre índices normalizados e índices originais.
     *
     * Cada grapheme é normalizado isoladamente.
     *
     * Isso é importante para hebraico:
     *
     *   ב֖ -> ב
     *   וֹ -> ו
     */
    const normalizeWord = (
      original: string
    ): NormalizedWord => {
      let normalized = '';

      const boundaries: number[] = [0];

      for (const grapheme of graphemeSegmenter.segment(original)) {
        const originalStart = grapheme.index;
        const originalEnd =
          grapheme.index + grapheme.segment.length;

        const normalizedGrapheme =
          normalize(grapheme.segment);

        if (!normalizedGrapheme) {
          continue;
        }

        normalized += normalizedGrapheme;

        /**
         * Cada caractere normalizado aponta para:
         *
         * início do grapheme original
         *
         * exceto o último, que aponta para o fim.
         */
        for (
          let i = 0;
          i < normalizedGrapheme.length;
          i++
        ) {
          boundaries.push(
            i === normalizedGrapheme.length - 1
              ? originalEnd
              : originalStart
          );
        }
      }

      return {
        original,
        normalized,
        boundaries
      };
    };

    const createSegment = (
      word: NormalizedWord,
      start: number,
      end: number,
      morpheme: MorphemeType
    ): PatternSegment => ({
      word: word.original.slice(
        word.boundaries[start],
        word.boundaries[end]
      ),
      morpheme,
      start: word.boundaries[start],
      end: word.boundaries[end],
      normalizedStart: start,
      normalizedEnd: end
    });

    const applyDistinctPatterns = (
      word: NormalizedWord,
      segments: PatternSegment[],
      segmentRemainder: (start: number, end: number) => PatternSegment[]
    ): PatternSegment[] => segments.flatMap(segment => {
      if (segment.morpheme !== 'root') {
        return [segment];
      }

      const distinct = distinctPatterns.get(
        word.normalized.slice(segment.normalizedStart, segment.normalizedEnd)
      );
      if (!distinct) {
        return [segment];
      }

      const prefix = distinct.prefix ?? '';
      const suffix = distinct.suffix ?? '';
      const prefixLength = prefix.length;
      const suffixLength = suffix.length;
      const segmentLength = segment.normalizedEnd - segment.normalizedStart;
      if (
        (prefixLength === 0 && suffixLength === 0)
        || prefixLength + suffixLength > segmentLength
        || (prefixLength > 0 && !word.normalized.startsWith(prefix, segment.normalizedStart))
        || (suffixLength > 0 && !word.normalized.startsWith(suffix, segment.normalizedEnd - suffixLength))
      ) {
        throw new Error(`Invalid distinct pattern for segment: ${segment.word}`);
      }
      if (segment.unresolved && prefixLength > 0) {
        return [segment];
      }

      const result: PatternSegment[] = [];
      const rootStart = segment.normalizedStart + prefixLength;
      const rootEnd = segment.normalizedEnd - suffixLength;
      if (prefixLength > 0) {
        result.push({ ...createSegment(word, segment.normalizedStart, rootStart, 'prefix'), contextual: true });
      }
      if (rootStart < rootEnd) {
        result.push(...segmentRemainder(rootStart, rootEnd));
      }
      if (suffixLength > 0) {
        result.push({ ...createSegment(word, rootEnd, segment.normalizedEnd, 'suffix'), contextual: true });
      }
      return result;
    });

    /**
     * Maior pattern que começa em `position`.
     *
     * Os patterns já estão ordenados por tamanho.
     */
    const matchAt = (
      text: string,
      position: number,
      patternList: PatternEntry[]
    ): PatternMatch | null => {
      for (const pattern of patternList) {
        if (
          text.startsWith(
            pattern.normalized,
            position
          )
        ) {
          return {
            start: position,
            end:
              position +
              pattern.normalized.length,
            pattern: pattern.text
          };
        }
      }

      return null;
    };

    /**
     * Maior suffix que termina exatamente em `end`.
     */
    const matchSuffixAt = (
      text: string,
      end: number,
      patternList: PatternEntry[],
      minimumStart = 0
    ): PatternMatch | null => {
      for (const pattern of patternList) {
        const start =
          end - pattern.normalized.length;

        if (
          start >= minimumStart &&
          text.startsWith(
            pattern.normalized,
            start
          )
        ) {
          return {
            start,
            end,
            pattern: pattern.text
          };
        }
      }

      return null;
    };

    /**
     * Procura os lexemas existentes dentro da palavra.
     *
     * A busca é feita uma única vez.
     */
    const findLexemes = (
      normalized: string
    ): PatternMatch[] => {
      const matches: PatternMatch[] = [];

      for (const pattern of lexemePatterns) {
        let position = 0;

        while (position < normalized.length) {
          const start =
            normalized.indexOf(
              pattern.normalized,
              position
            );

          if (start === -1) {
            break;
          }

          const end =
            start +
            pattern.normalized.length;

          matches.push({
            start,
            end,
            pattern: pattern.text
          });

          position = start + 1;
        }
      }

      return matches.sort(
        (a, b) =>
          (b.end - b.start) -
          (a.end - a.start) ||
          a.start - b.start
      );
    };

    /**
     * =========================================================
     * COM LEXEMA
     * =========================================================
     *
     * prefix* + root + suffix*
     *
     * Uma cadeia completa tem prioridade. Com prefixos reconhecidos,
     * uma terminação desconhecida pode permanecer como root.
     */
    const segmentWithLexeme = (
      word: NormalizedWord,
      lexeme: PatternMatch
    ): PatternSegment[] | null => {
      /**
       * ---------------------------------------------------------
       * Encontra uma cadeia de patterns que:
       *
       *   começa em `start`
       *   termina exatamente em `target`
       *
       * Os patterns já estão ordenados do maior para o menor.
       *
       * Isso é importante porque:
       *
       *   prefix = ["presu", "pre"]
       *   lexeme = "supercore"
       *
       * Para "presupercore":
       *
       *   presu -> não chega ao lexema
       *   pre   -> chega ao lexema
       *
       * Portanto o prefixo maior não pode simplesmente
       * eliminar o lexema.
       */
      const findChain = (
        text: string,
        start: number,
        target: number,
        patternList: PatternEntry[]
      ): PatternMatch[] | null => {
        if (start === target) {
          return [];
        }

        if (start > target) {
          return null;
        }

        for (const pattern of patternList) {
          if (
            text.startsWith(
              pattern.normalized,
              start
            )
          ) {
            const end =
              start + pattern.normalized.length;

            if (end > target) {
              continue;
            }

            const rest = findChain(
              text,
              end,
              target,
              patternList
            );

            if (rest !== null) {
              return [
                {
                  start,
                  end,
                  pattern: pattern.text
                },
                ...rest
              ];
            }
          }
        }

        return null;
      };

      /**
       * ---------------------------------------------------------
       * PREFIXOS
       * ---------------------------------------------------------
       *
       * Precisamos encontrar uma cadeia que termine
       * exatamente em lexeme.start.
       */
      const prefixes =
        findChain(
          word.normalized,
          0,
          lexeme.start,
          prefixPatterns
        );

      /**
       * ---------------------------------------------------------
       * SUFIXOS
       * ---------------------------------------------------------
       *
       * Precisamos encontrar uma cadeia que comece exatamente
       * em lexeme.end e termine no final da palavra.
       */
      const suffixes =
        findChain(
          word.normalized,
          lexeme.end,
          word.normalized.length,
          suffixPatterns
        );

      if (prefixes === null || suffixes === null) {
        if (prefixes?.length && suffixes === null) {
          return [
            ...prefixes.map(item => createSegment(word, item.start, item.end, 'prefix')),
            createSegment(word, lexeme.start, lexeme.end, 'root'),
            { ...createSegment(word, lexeme.end, word.normalized.length, 'root'), unresolved: true }
          ];
        }
        return null;
      }

      /**
       * ---------------------------------------------------------
       * RESULTADO
       * ---------------------------------------------------------
       */
      return [
        ...prefixes.map(item =>
          createSegment(
            word,
            item.start,
            item.end,
            'prefix'
          )
        ),

        createSegment(
          word,
          lexeme.start,
          lexeme.end,
          'root'
        ),

        ...suffixes.map(item =>
          createSegment(
            word,
            item.start,
            item.end,
            'suffix'
          )
        )
      ];
    };

    /**
     * =========================================================
     * SEM LEXEMA
     * =========================================================
     *
     * Aqui precisamos preservar as regras antigas.
     *
     * A estrutura permitida é:
     *
     *   prefix* + root + suffix*
     *
     * ou:
     *
     *   prefix* + suffix*
     *
     * quando prefix e suffix encostam.
     *
     * Porém:
     *
     *   suffix NÃO pode começar em zero.
     *
     * Isso evita transformar uma palavra inteira em suffixes.
     */
    const segmentWithoutLexeme = (
      word: NormalizedWord
    ): PatternSegment[] => {
      const text = word.normalized;
      const length = text.length;

      if (!length) {
        return [];
      }

      /**
       * ---------------------------------------------------------
       * 1. Prefixos
       * ---------------------------------------------------------
       *
       * Consumimos somente prefixos que começam em zero.
       *
       * Como os patterns estão ordenados por tamanho,
       * escolhemos sempre o maior.
       */
      const prefixes: PatternMatch[] = [];

      let prefixEnd = 0;

      while (prefixEnd < length) {
        const prefix =
          matchAt(
            text,
            prefixEnd,
            prefixPatterns
          );

        if (!prefix) {
          break;
        }

        /**
         * Não podemos deixar o prefixo consumir
         * a palavra inteira.
         *
         * Se isso acontecer, tratamos a palavra
         * como root abaixo.
         */
        if (prefix.end === length) {
          break;
        }

        prefixes.push(prefix);

        prefixEnd = prefix.end;
      }

      /**
       * ---------------------------------------------------------
       * 2. Procuramos suffixes da direita
       * ---------------------------------------------------------
       *
       * Existe uma diferença importante aqui:
       *
       * NÃO procuramos suffix a partir de zero.
       *
       * O primeiro suffix precisa deixar pelo menos
       * um caractere de root, EXCETO quando já existe
       * prefixo e prefix + suffix podem encostar.
       *
       * Exemplo:
       *
       *   ababa
       *
       *   prefix = a
       *
       *   suffixes = b + a + b + a
       *
       * Isso é válido.
       *
       * Mas:
       *
       *   ababa
       *
       *   suffixes = a + b + a + b + a
       *
       * não é válido, pois suffix começaria em zero.
       */

      /**
       * Primeiro tentamos encontrar uma cadeia de suffixes
       * partindo do final.
       *
       * O resultado é armazenado da esquerda para a direita.
       */
      const suffixes: PatternMatch[] = [];

      let suffixStart = length;

      while (suffixStart > prefixEnd) {
        const suffix =
          matchSuffixAt(
            text,
            suffixStart,
            suffixPatterns,
            prefixEnd
          );

        if (!suffix) {
          break;
        }

        suffixes.unshift(suffix);
        suffixStart = suffix.start;
      }

      /**
       * ---------------------------------------------------------
       * 3. Caso prefix + suffix sem root
       * ---------------------------------------------------------
       *
       * Ex:
       *
       *   ב֖וֹ
       *
       *   prefix = ב֖
       *   suffix = וֹ
       *
       * Aqui:
       *
       *   prefixEnd === suffixStart
       *
       * Portanto não existe root.
       *
       * Isso é deliberadamente permitido.
       */
      if (
        prefixes.length > 0 &&
        suffixes.length > 0 &&
        suffixStart === prefixEnd
      ) {
        return [
          ...prefixes.map(item =>
            createSegment(
              word,
              item.start,
              item.end,
              'prefix'
            )
          ),

          ...suffixes.map(item =>
            createSegment(
              word,
              item.start,
              item.end,
              'suffix'
            )
          )
        ];
      }

      /**
       * ---------------------------------------------------------
       * 4. Caso prefix + root + suffix
       * ---------------------------------------------------------
       *
       * Se sobrou alguma coisa entre prefix e suffix,
       * isso é o root.
       */
      if (
        suffixes.length > 0 &&
        suffixStart > prefixEnd
      ) {
        return [
          ...prefixes.map(item =>
            createSegment(
              word,
              item.start,
              item.end,
              'prefix'
            )
          ),

          createSegment(
            word,
            prefixEnd,
            suffixStart,
            'root'
          ),

          ...suffixes.map(item =>
            createSegment(
              word,
              item.start,
              item.end,
              'suffix'
            )
          )
        ];
      }

      /**
       * ---------------------------------------------------------
       * 5. Caso somente prefix + root
       * ---------------------------------------------------------
       *
       * Ex:
       *
       *   pre + word
       */
      if (
        prefixes.length > 0 &&
        prefixEnd < length
      ) {
        return [
          ...prefixes.map(item =>
            createSegment(
              word,
              item.start,
              item.end,
              'prefix'
            )
          ),

          createSegment(
            word,
            prefixEnd,
            length,
            'root'
          )
        ];
      }

      /**
       * ---------------------------------------------------------
       * 6. Caso somente suffix
       * ---------------------------------------------------------
       *
       * IMPORTANTE:
       *
       * suffix no início da palavra é proibido.
       *
       * Portanto precisamos reservar pelo menos um
       * caractere inicial para o root.
       *
       * Procuramos a maior cadeia de suffixes que começa
       * depois da primeira posição.
       */
      if (prefixes.length === 0) {
        /**
         * Testamos somente as possíveis fronteiras
         * de início do suffix.
         *
         * Isso é O(n * patterns), não gera combinações.
         */
        for (let rootEnd = 1; rootEnd < length; rootEnd++) {
          const candidateSuffixes: PatternMatch[] = [];

          let position = rootEnd;
          let valid = true;

          while (position < length) {
            const suffix =
              matchAt(
                text,
                position,
                suffixPatterns
              );

            if (!suffix) {
              valid = false;
              break;
            }

            candidateSuffixes.push(suffix);

            position = suffix.end;
          }

          if (
            valid &&
            candidateSuffixes.length > 0 &&
            position === length
          ) {
            return [
              createSegment(
                word,
                0,
                rootEnd,
                'root'
              ),

              ...candidateSuffixes.map(item =>
                createSegment(
                  word,
                  item.start,
                  item.end,
                  'suffix'
                )
              )
            ];
          }
        }
      }

      /**
       * ---------------------------------------------------------
       * 7. Fallback
       * ---------------------------------------------------------
       *
       * Se nenhuma estrutura morfológica válida foi encontrada,
       * a palavra inteira é root.
       */
      return [
        createSegment(
          word,
          0,
          length,
          'root'
        )
      ];
    };

    /**
     * =========================================================
     * SEGMENTAÇÃO DE UMA PALAVRA
     * =========================================================
     */
    const segmentWord = (
      originalWord: string
    ): PatternSegment[] => {
      if (!originalWord) {
        return [];
      }

      const word =
        normalizeWord(originalWord);

      const segmentRange = (current: NormalizedWord, start: number, end: number): PatternSegment[] => {
        const originalStart = current.boundaries[start];
        const originalEnd = current.boundaries[end];
        const inner = normalizeWord(current.original.slice(originalStart, originalEnd));
        return segmentNormalized(inner).map(segment => ({
          ...segment,
          start: segment.start + originalStart,
          end: segment.end + originalStart,
          normalizedStart: segment.normalizedStart + start,
          normalizedEnd: segment.normalizedEnd + start
        }));
      };

      const segmentNormalized = (current: NormalizedWord): PatternSegment[] => {
        let bestSegments: PatternSegment[] | null = null;
        let bestLexeme: PatternMatch | null = null;
        for (const lexeme of findLexemes(current.normalized)) {
          const segments = segmentWithLexeme(current, lexeme);
          if (!segments) continue;

          const partial = segments.some(segment => segment.unresolved);
          const bestPartial = bestSegments?.some(segment => segment.unresolved) ?? false;
          const length = lexeme.end - lexeme.start;
          const bestLength = bestLexeme ? bestLexeme.end - bestLexeme.start : 0;
          if (!bestSegments || !bestLexeme || (!partial && bestPartial)
            || (partial === bestPartial && (length > bestLength
              || (length === bestLength && (segments.length < bestSegments.length
                || (segments.length === bestSegments.length && lexeme.start < bestLexeme.start)))))) {
            bestSegments = segments;
            bestLexeme = lexeme;
          }
        }

        const findContextualSegments = (): PatternSegment[] | null => {
          const visited = new Set<string>();
          const search = (start: number, end: number): PatternSegment[] | null => {
            const key = `${start}:${end}`;
            if (visited.has(key)) return null;
            visited.add(key);

            const distinct = distinctPatterns.get(current.normalized.slice(start, end));
            if (distinct) {
              const prefix = distinct.prefix ?? '';
              const suffix = distinct.suffix ?? '';
              const rootStart = start + prefix.length;
              const rootEnd = end - suffix.length;
              if ((!prefix && !suffix) || rootStart > rootEnd
                || !current.normalized.startsWith(prefix, start)
                || !current.normalized.startsWith(suffix, rootEnd)) {
                throw new Error(`Invalid distinct pattern for segment: ${current.original.slice(current.boundaries[start], current.boundaries[end])}`);
              }
              return [
                ...(prefix ? [{ ...createSegment(current, start, rootStart, 'prefix'), contextual: true }] : []),
                ...(rootStart < rootEnd ? segmentRange(current, rootStart, rootEnd) : []),
                ...(suffix ? [{ ...createSegment(current, rootEnd, end, 'suffix'), contextual: true }] : [])
              ];
            }

            for (const pattern of prefixPatterns) {
              const next = start + pattern.normalized.length;
              if (next < end && current.normalized.startsWith(pattern.normalized, start)) {
                const rest = search(next, end);
                if (rest) return [createSegment(current, start, next, 'prefix'), ...rest];
              }
            }
            for (const pattern of suffixPatterns) {
              const next = end - pattern.normalized.length;
              if (next > start && current.normalized.startsWith(pattern.normalized, next)) {
                const rest = search(start, next);
                if (rest) return [...rest, createSegment(current, next, end, 'suffix')];
              }
            }
            return null;
          };
          return distinctPatterns.size ? search(0, current.normalized.length) : null;
        };

        const partial = bestSegments?.some(segment => segment.unresolved) ?? false;
        const contextualSegments = partial || !bestSegments ? findContextualSegments() : null;
        let segments = bestSegments ?? contextualSegments ?? segmentWithoutLexeme(current);
        if (partial && bestSegments && bestLexeme && contextualSegments) {
          const preservesLexeme = contextualSegments.some(segment => segment.morpheme === 'root'
            && segment.normalizedStart === bestLexeme.start && segment.normalizedEnd === bestLexeme.end);
          if (preservesLexeme) {
            segments = contextualSegments;
          } else {
            const contextualOverlap = contextualSegments.some(segment => segment.contextual
              && segment.normalizedStart < bestLexeme.end && segment.normalizedEnd > bestLexeme.start);
            const trailingPrefix = contextualSegments.some(segment => segment.morpheme === 'prefix'
              && segment.normalizedEnd > bestLexeme.end);
            if (!contextualOverlap && !trailingPrefix) {
              const trailing = contextualSegments.flatMap(segment => {
                const start = Math.max(bestLexeme.end, segment.normalizedStart);
                if (start >= segment.normalizedEnd) return [];
                return [{
                  ...createSegment(current, start, segment.normalizedEnd, segment.morpheme),
                  contextual: segment.contextual
                }];
              });
              segments = [...bestSegments.filter(segment => !segment.unresolved), ...trailing];
            }
          }
        }
        return applyDistinctPatterns(current, segments,
          (start, end) => segmentRange(current, start, end));
      };

      const distinct = patterns.distinct.word.get(word.normalized);
      if (!distinct) {
        return segmentNormalized(word);
      }

      const prefix = distinct.prefix ?? '';
      const suffix = distinct.suffix ?? '';
      const start = prefix.length;
      const end = word.normalized.length - suffix.length;
      if ((!prefix && !suffix) || start > end
        || !word.normalized.startsWith(prefix) || !word.normalized.endsWith(suffix)) {
        throw new Error(`Invalid distinct pattern for word: ${originalWord}`);
      }

      const previous = segmentNormalized(word);
      const middle = previous.flatMap(segment => {
        const middleStart = Math.max(start, segment.normalizedStart);
        const middleEnd = Math.min(end, segment.normalizedEnd);
        if (middleStart >= middleEnd) return [];
        if (segment.morpheme === 'root'
          && (middleStart !== segment.normalizedStart || middleEnd !== segment.normalizedEnd)) {
          return segmentRange(word, middleStart, middleEnd);
        }
        return [{ ...createSegment(word, middleStart, middleEnd, segment.morpheme),
          contextual: segment.contextual }];
      });

      const inner = normalizeWord(word.original.slice(word.boundaries[start], word.boundaries[end]));
      const hasLexeme = findLexemes(inner.normalized).some(lexeme => segmentWithLexeme(inner, lexeme) !== null);
      const candidate = hasLexeme ? segmentRange(word, start, end) : middle;
      const preservesContext = middle.filter(segment => segment.contextual).every(segment =>
        candidate.some(item => item.normalizedStart === segment.normalizedStart
          && item.normalizedEnd === segment.normalizedEnd && item.morpheme === segment.morpheme));

      return [
        ...(start ? [createSegment(word, 0, start, 'prefix')] : []),
        ...(preservesContext ? candidate : middle),
        ...(end < word.normalized.length ? [createSegment(word, end, word.normalized.length, 'suffix')] : [])
      ];
    };

    /**
     * =========================================================
     * CONSTRUÇÃO FINAL
     * =========================================================
     */
    let index = 0;

    return this
      .splitByLanguageWordSeparator(
        language,
        pharse
      )
      .map(item => {
        const segments =
          segmentWord(item.word);

        const word: Word = {
          segments: segments.map(segment => ({
            index: index++,
            morpheme: segment.morpheme,
            word: segment.word
          }))
        };

        if (
          item.separator !== undefined
        ) {
          word.separator = item.separator;
        }

        return word;
      });
  }

  splitByLanguageWordSeparator(language: Language, text: string): Array<{ word: string; separator?: string; }> {
    const splittingChars = language.wordSeparator || [' '];
    const regex = new RegExp(`([${splittingChars.join('')}]+)`, 'g');
    const parts = text.split(regex);

    const result: Array<{ word: string; separator?: string; }> = [];

    for (let i = 0; i < parts.length; i += 2) {
      const word = parts[i];
      const separator = parts[i + 1];

      if (word.length === 0) {
        continue;
      }

      result.push({
        word: word,
        ...(separator ? { separator } : {}),
      });
    }

    return result;
  }

  getLexical(
    data: { lexical: Record<string, BookMetadataAttributesLexicalModel> },
    sourceLanguage: Language,
    word: string,
    morpheme: MorphemeType
  ): { config: MorphemeType, value: string } {
    const normalizeFn = sourceLanguage.normalizeFn ? sourceLanguage.normalizeFn : (word: string) => word;
    const lexicalValues = data.lexical[normalizeFn(word)];

    if (lexicalValues) {
      if (morpheme === 'suffix' && 'suffix' in lexicalValues) {
        return { config: 'suffix', value: lexicalValues.suffix || '' };
      } else if (morpheme === 'prefix' && 'prefix' in lexicalValues) {
        return { config: 'prefix', value: lexicalValues.prefix || '' };
      }

      return { config: 'root', value: lexicalValues.value || '' };
    }

    return { config: 'root', value: '' };
  }
}
