import { TestBed } from '@angular/core/testing';
import { Language } from '@domain/language-model';
import { PatternsSerialized } from '@domain/patterns-serialized-model';
import { demassoretifierFn } from '@shared/language-metadata/demassoretifier-fn';
import { massoretifierFn } from '@shared/language-metadata/massoretifier-fn';
import { transliterate as hebrewTransliterateFn } from "hebrew-transliteration";
import { ProjectDataService } from './project-data-service';
import { ProjectMetadataService } from './project-metadata-service';
import { Word } from '@domain/word-model';

const englishLanguage: Language = {
  name: 'English',
  label: 'English'
};

const hebrewLanguage: Language = {
  name: 'Hebrew',
  label: 'hebrew',
  direction: 'rtl',
  transliteration: (hebrew) => hebrewTransliterateFn(hebrew),
  wordSeparator: ['־', '׀', ' '],
  normalizeFn: (text: string) => demassoretifierFn(text),
  prefetchMatcherFn: (text: string) => massoretifierFn(text)
};

describe('ProjectDataService', () => {
  let dataService: ProjectDataService,
    metadataService: ProjectMetadataService;

  beforeEach(() => {
    TestBed.configureTestingModule({});
    dataService = TestBed.inject(ProjectDataService);
    metadataService = TestBed.inject(ProjectMetadataService);
  });

  it('should be created', () => {
    expect(dataService).toBeTruthy();
    expect(metadataService).toBeTruthy();
  });

  const englishPatterns: PatternsSerialized = {
    prefix: ['in', 'a'],
    suffix: ['el', 'iv'],
    lexeme: ['inablablivel']
  };

  const latinCharacteresWord = 'inablablivel';

  it('should split into prefix and full lexeme', () => {
    const result = dataService.splitIntoMatrix(
      englishLanguage, metadataService.parsePattern({ ...englishPatterns, lexeme: ['ablablivel'] }, englishLanguage), latinCharacteresWord
    );

    expect(result).toEqual([{
      segments: [{
        word: 'in',
        index: 0,
        morpheme: 'prefix'
      },
      {
        word: 'ablablivel',
        index: 1,
        morpheme: 'root'
      }]
    }]);
  });

  it('should split into prefix, lexeme and suffix', () => {
    const result = dataService.splitIntoMatrix(
      englishLanguage, metadataService.parsePattern({ ...englishPatterns, lexeme: ['ablabliv'] }, englishLanguage), latinCharacteresWord
    );

    expect(result).toEqual([{
      segments: [{
        word: 'in',
        index: 0,
        morpheme: 'prefix'
      },
      {
        word: 'ablabliv',
        index: 1,
        morpheme: 'root'
      },
      {
        word: 'el',
        index: 2,
        morpheme: 'suffix'
      }]
    }]);
  });

  it('should split into prefix, lexeme and two suffixes', () => {
    const result = dataService.splitIntoMatrix(
      englishLanguage, metadataService.parsePattern({ ...englishPatterns, lexeme: ['ablabl'] }, englishLanguage), latinCharacteresWord
    );

    expect(result).toEqual([{
      segments: [{
        word: 'in',
        index: 0,
        morpheme: 'prefix'
      },
      {
        word: 'ablabl',
        index: 1,
        morpheme: 'root'
      },
      {
        word: 'iv',
        index: 2,
        morpheme: 'suffix'
      },
      {
        word: 'el',
        index: 3,
        morpheme: 'suffix'
      }]
    }]);
  });

  it('should split into two prefixes, lexeme and two suffixes', () => {
    const result = dataService.splitIntoMatrix(
      englishLanguage, metadataService.parsePattern({ ...englishPatterns, lexeme: ['blabl'] }, englishLanguage), latinCharacteresWord
    );

    expect(result).toEqual([{
      segments: [{
        word: 'in',
        index: 0,
        morpheme: 'prefix'
      },
      {
        word: 'a',
        index: 1,
        morpheme: 'prefix'
      },
      {
        word: 'blabl',
        index: 2,
        morpheme: 'root'
      },
      {
        word: 'iv',
        index: 3,
        morpheme: 'suffix'
      },
      {
        word: 'el',
        index: 4,
        morpheme: 'suffix'
      }]
    }]);
  });

  it('should split many prefixes and suffixes around one internal lexeme', () => {
    const result = dataService.splitIntoMatrix(
      englishLanguage, metadataService.parsePattern({
        prefix: ['pre', 'anti', 'neo'],
        suffix: ['tion', 'ism', 'ly', 'ness'],
        lexeme: ['core']
      }, englishLanguage),
      'preantineocoretionismlyness'
    );

    expect(result).toEqual([{
      segments: [{
        word: 'pre',
        index: 0,
        morpheme: 'prefix'
      },
      {
        word: 'anti',
        index: 1,
        morpheme: 'prefix'
      },
      {
        word: 'neo',
        index: 2,
        morpheme: 'prefix'
      },
      {
        word: 'core',
        index: 3,
        morpheme: 'root'
      },
      {
        word: 'tion',
        index: 4,
        morpheme: 'suffix'
      },
      {
        word: 'ism',
        index: 5,
        morpheme: 'suffix'
      },
      {
        word: 'ly',
        index: 6,
        morpheme: 'suffix'
      },
      {
        word: 'ness',
        index: 7,
        morpheme: 'suffix'
      }]
    }]);
  });

  it('should split many prefixes and no suffix around one internal lexeme', () => {
    const result = dataService.splitIntoMatrix(
      englishLanguage, metadataService.parsePattern({
        prefix: ['re', 'un', 'pre', 'anti'],
        suffix: ['zz', 'yy'],
        lexeme: ['root']
      }, englishLanguage),
      'reunpreantiroot'
    );

    expect(result).toEqual([{
      segments: [{
        word: 're',
        index: 0,
        morpheme: 'prefix'
      },
      {
        word: 'un',
        index: 1,
        morpheme: 'prefix'
      },
      {
        word: 'pre',
        index: 2,
        morpheme: 'prefix'
      },
      {
        word: 'anti',
        index: 3,
        morpheme: 'prefix'
      },
      {
        word: 'root',
        index: 4,
        morpheme: 'root'
      }]
    }]);
  });

  it('should split many suffixes and no prefix around one internal lexeme', () => {
    const result = dataService.splitIntoMatrix(
      englishLanguage, metadataService.parsePattern({
        prefix: ['xx', 'ww'],
        suffix: ['able', 'istic', 'ally', 'ness', 'less'],
        lexeme: ['root']
      }, englishLanguage),
      'rootableisticallynessless'
    );

    expect(result).toEqual([{
      segments: [{
        word: 'root',
        index: 0,
        morpheme: 'root'
      },
      {
        word: 'able',
        index: 1,
        morpheme: 'suffix'
      },
      {
        word: 'istic',
        index: 2,
        morpheme: 'suffix'
      },
      {
        word: 'ally',
        index: 3,
        morpheme: 'suffix'
      },
      {
        word: 'ness',
        index: 4,
        morpheme: 'suffix'
      },
      {
        word: 'less',
        index: 5,
        morpheme: 'suffix'
      }]
    }]);
  });

  it('should keep the largest internal lexeme when lexemes overlap', () => {
    const result = dataService.splitIntoMatrix(
      englishLanguage,
      metadataService.parsePattern({
        prefix: ['pre'],
        suffix: ['ly'],
        lexeme: ['core', 'supercore']
      }, englishLanguage),
      'presupercorely'
    );

    expect(result).toEqual([{
      segments: [{
        word: 'pre',
        index: 0,
        morpheme: 'prefix'
      },
      {
        word: 'supercore',
        index: 1,
        morpheme: 'root'
      },
      {
        word: 'ly',
        index: 2,
        morpheme: 'suffix'
      }]
    }]);
  });

  it('should keep the internal lexeme when prefix and suffix have part of it', () => {
    const result = dataService.splitIntoMatrix(
      englishLanguage,
      metadataService.parsePattern({
        prefix: ['pre', 'presu'],
        suffix: ['re', 'ly'],
        lexeme: ['core', 'supercore']
      }, englishLanguage),
      'presupercorely'
    );

    expect(result).toEqual([{
      segments: [{
        word: 'pre',
        index: 0,
        morpheme: 'prefix'
      },
      {
        word: 'supercore',
        index: 1,
        morpheme: 'root'
      },
      {
        word: 'ly',
        index: 2,
        morpheme: 'suffix'
      }]
    }]);
  });

  it('finds overlapping lexeme occurrences and prefers a fully classified match', () => {
    const patterns = metadataService.parsePattern({
      prefix: ['a'], suffix: ['b'], lexeme: ['aa']
    }, englishLanguage);
    const result = dataService.splitIntoMatrix(englishLanguage, patterns, 'aaab');
    expect(result[0].segments).toEqual([
      { word: 'a', index: 0, morpheme: 'prefix' },
      { word: 'aa', index: 1, morpheme: 'root' },
      { word: 'b', index: 2, morpheme: 'suffix' }
    ]);
  });

  it('keeps an internal lexeme intact when an adjacent ending is not configured', () => {
    const patterns = metadataService.parsePattern({
      prefix: ['ወ'], suffix: [], lexeme: ['ወሀበ']
    }, englishLanguage);
    const result = dataService.splitIntoMatrix(englishLanguage, patterns, 'ወወሀበቶ');
    expect(result[0].segments).toEqual([
      { word: 'ወ', index: 0, morpheme: 'prefix' },
      { word: 'ወሀበ', index: 1, morpheme: 'root' },
      { word: 'ቶ', index: 2, morpheme: 'root' }
    ]);
  });

  it('preserves an internal lexeme and a contextual suffix when their matches overlap', () => {
    const patterns = metadataService.parsePattern({
      prefix: ['ወ'], suffix: [], lexeme: ['ሀበ', 'ወሀበ'],
      distinct: { segment: { 'ሀበቶ': { suffix: 'ቶ' } } }
    }, englishLanguage);
    const result = dataService.splitIntoMatrix(englishLanguage, patterns, 'ወወሀበቶ ሀበቶ');
    expect(result).toEqual([
      { segments: [
        { word: 'ወ', index: 0, morpheme: 'prefix' },
        { word: 'ወሀበ', index: 1, morpheme: 'root' },
        { word: 'ቶ', index: 2, morpheme: 'suffix' }
      ], separator: ' ' },
      { segments: [
        { word: 'ሀበ', index: 3, morpheme: 'root' },
        { word: 'ቶ', index: 4, morpheme: 'suffix' }
      ] }
    ]);
  });

  it('does not let an overlapping contextual affix split a partial lexeme', () => {
    const patterns = metadataService.parsePattern({
      prefix: ['a'], suffix: [], lexeme: ['abc'],
      distinct: { segment: { bcd: { suffix: 'cd' } } }
    }, englishLanguage);
    expect(dataService.splitIntoMatrix(englishLanguage, patterns, 'aabcd')[0].segments).toEqual([
      { word: 'a', index: 0, morpheme: 'prefix' },
      { word: 'abc', index: 1, morpheme: 'root' },
      { word: 'd', index: 2, morpheme: 'root' }
    ]);
  });

  it('does not move a contextual prefix after the retained lexeme', () => {
    const patterns = metadataService.parsePattern({
      prefix: ['a', 'b', 'c'], suffix: [], lexeme: ['abc'],
      distinct: { segment: { de: { prefix: 'd' } } }
    }, englishLanguage);
    expect(dataService.splitIntoMatrix(englishLanguage, patterns, 'aabcde')[0].segments).toEqual([
      { word: 'a', index: 0, morpheme: 'prefix' },
      { word: 'abc', index: 1, morpheme: 'root' },
      { word: 'de', index: 2, morpheme: 'root' }
    ]);
  });

  it('still applies a contextual rule targeting the lexeme itself', () => {
    const patterns = metadataService.parsePattern({
      prefix: ['a'], suffix: [], lexeme: ['abc'],
      distinct: { segment: { abc: { prefix: 'a' } } }
    }, englishLanguage);
    expect(dataService.splitIntoMatrix(englishLanguage, patterns, 'aabcd')[0].segments).toEqual([
      { word: 'a', index: 0, morpheme: 'prefix' },
      { word: 'a', index: 1, morpheme: 'prefix' },
      { word: 'bc', index: 2, morpheme: 'root' },
      { word: 'd', index: 3, morpheme: 'root' }
    ]);
  });

  it('should group hebrew niqqud into prefixes and suffixes', () => {
    const hebrewWord = 'לְמִינֵ֑הוּ';
    const hebrewPatterns: PatternsSerialized = {
      prefix: ['ל', 'ו'],
      suffix: ['הו', 'ו'],
      lexeme: []
    };

    const result = dataService.splitIntoMatrix(
      hebrewLanguage, metadataService.parsePattern(hebrewPatterns, hebrewLanguage), hebrewWord
    );

    expect(result).toEqual([{
      segments: [{
        word: 'לְ',
        index: 0,
        morpheme: 'prefix'
      },
      {
        word: 'מִינֵ֑',
        index: 1,
        morpheme: 'root'
      },
      {
        word: 'הוּ',
        index: 2,
        morpheme: 'suffix'
      }]
    }]);
  });

  it('should apply a segment-specific prefix after global segmentation', () => {
    const result = dataService.splitIntoMatrix(
      hebrewLanguage,
      metadataService.parsePattern({
        distinct: { segment: { 'אֵחָבֵֽא': { prefix: 'א' } } },
        prefix: ['ו'],
        suffix: ['׃'],
        lexeme: []
      }, hebrewLanguage),
      'וָאֵחָבֵֽא׃'
    );

    expect(result).toEqual([{
      segments: [
        { word: 'וָ', index: 0, morpheme: 'prefix' },
        { word: 'אֵ', index: 1, morpheme: 'prefix' },
        { word: 'חָבֵֽא', index: 2, morpheme: 'root' },
        { word: '׃', index: 3, morpheme: 'suffix' }
      ]
    }]);
  });

  it('merges compatible normalized contexts and reports conflicting contexts while parsing', () => {
    const patterns: PatternsSerialized = {
      distinct: { segment: { 'לָהֶ֜ם': { prefix: 'ל' }, 'להם': { suffix: 'ם' } } },
      prefix: [], suffix: [], lexeme: []
    };
    expect(metadataService.parsePattern(patterns, hebrewLanguage).distinct.segment.get('להם'))
      .toEqual({ prefix: 'ל', suffix: 'ם' });
    patterns.distinct = { word: { 'לָהֶ֜ם': { prefix: 'ל' }, 'להם': { prefix: 'לה' } } };
    expect(() => metadataService.parsePattern(patterns, hebrewLanguage))
      .toThrowError(/Conflicting normalized distinct patterns/);
  });

  it('should apply segment-specific suffixes only to their matching roots', () => {
    const result = dataService.splitIntoMatrix(
      englishLanguage,
      metadataService.parsePattern({
        distinct: { segment: { careful: { suffix: 'ful' } } },
        prefix: [],
        suffix: [],
        lexeme: []
      }, englishLanguage),
      'careful care'
    );

    expect(result).toEqual([
      {
        segments: [
          { word: 'care', index: 0, morpheme: 'root' },
          { word: 'ful', index: 1, morpheme: 'suffix' }
        ],
        separator: ' '
      },
      {
        segments: [{ word: 'care', index: 2, morpheme: 'root' }]
      }
    ]);
  });

  it('classifies a whole-word suffix after multiple prefixes without affecting other words', () => {
    const patterns = metadataService.parsePattern({
      distinct: { word: { 'לָהֶ֜ם': { suffix: 'ם' } } },
      prefix: ['ל', 'ה'],
      suffix: [],
      lexeme: []
    }, hebrewLanguage);
    const result = dataService.splitIntoMatrix(hebrewLanguage, patterns, 'לָהֶ֜ם לָהֶ֜ן');
    expect(result).toEqual([
      { segments: [
        { word: 'לָ', index: 0, morpheme: 'prefix' },
        { word: 'הֶ֜', index: 1, morpheme: 'prefix' },
        { word: 'ם', index: 2, morpheme: 'suffix' }
      ], separator: ' ' },
      { segments: [
        { word: 'לָ', index: 3, morpheme: 'prefix' },
        { word: 'הֶ֜', index: 4, morpheme: 'prefix' },
        { word: 'ן', index: 5, morpheme: 'root' }
      ] }
    ]);
    expect(dataService.getLexical({ lexical: { 'ם': { value: 'general', suffix: 'them' } } },
      hebrewLanguage, result[0].segments[2].word, result[0].segments[2].morpheme))
      .toEqual({ config: 'suffix', value: 'them' });
  });

  it('applies legacy word and segment rules after migrating both scopes', () => {
    const serialized: PatternsSerialized = JSON.parse(JSON.stringify({
      distinct: { careful: { suffix: 'ful' } },
      wordDistinct: { abc: { suffix: 'c' } },
      prefix: ['a'], suffix: [], lexeme: []
    }));
    const parsed = metadataService.parsePattern(serialized, englishLanguage);
    expect(dataService.splitIntoMatrix(englishLanguage, parsed, 'careful abc')).toEqual([
      { segments: [
        { word: 'care', index: 0, morpheme: 'root' },
        { word: 'ful', index: 1, morpheme: 'suffix' }
      ], separator: ' ' },
      { segments: [
        { word: 'a', index: 2, morpheme: 'prefix' },
        { word: 'b', index: 3, morpheme: 'root' },
        { word: 'c', index: 4, morpheme: 'suffix' }
      ] }
    ]);
    expect(serialized.distinct).toEqual({
      segment: { careful: { suffix: 'ful' } },
      word: { abc: { suffix: 'c' } }
    });
  });

  it('applies whole-word edges over existing lexeme and segment splits', () => {
    const patterns = metadataService.parsePattern({
      distinct: { word: { abcdef: { prefix: 'ab', suffix: 'ef' } },
        segment: { abcdef: { prefix: 'a', suffix: 'f' } } },
      prefix: [], suffix: [], lexeme: ['abcdef']
    }, englishLanguage);
    expect(dataService.splitIntoMatrix(englishLanguage, patterns, 'abcdef')).toEqual([{
      segments: [
        { word: 'ab', index: 0, morpheme: 'prefix' },
        { word: 'cd', index: 1, morpheme: 'root' },
        { word: 'ef', index: 2, morpheme: 'suffix' }
      ]
    }]);
  });

  it('rejects overlapping or invalid whole-word patterns', () => {
    const patterns = metadataService.parsePattern({
      distinct: { word: { abcd: { prefix: 'abc', suffix: 'cd' } } },
      prefix: [], suffix: [], lexeme: []
    }, englishLanguage);
    expect(() => dataService.splitIntoMatrix(englishLanguage, patterns, 'abcd'))
      .toThrowError(/Invalid distinct pattern for word/);
  });

  it('should respect lexemes', () => {
    const hebrewWord = 'וּרְב֗וּ';
    const hebrewPatterns: PatternsSerialized = {
      prefix: ['ו'],
      suffix: ['בו', 'ו'],
      lexeme: ['רב']
    };

    const result = dataService.splitIntoMatrix(
      hebrewLanguage, metadataService.parsePattern(hebrewPatterns, hebrewLanguage), hebrewWord
    );

    expect(result).toEqual([{
      segments: [{
        word: 'וּ',
        index: 0,
        morpheme: 'prefix'
      },
      {
        word: 'רְב֗',
        index: 1,
        morpheme: 'root'
      },
      {
        word: 'וּ',
        index: 2,
        morpheme: 'suffix'
      }]
    }]);
  });

  it('should choose the larger suffixes first and then move on to the shorter ones', () => {
    const hebrewWord = 'אֱלֹהִים֩';
    const hebrewPatterns: PatternsSerialized = {
      prefix: ['י'],
      suffix: ['ים'],
      lexeme: ['אלה']
    };

    const result = dataService.splitIntoMatrix(
      hebrewLanguage, metadataService.parsePattern(hebrewPatterns, hebrewLanguage), hebrewWord
    );

    expect(result).toEqual([{
      segments: [{
        word: 'אֱלֹהִ',
        index: 0,
        morpheme: 'root'
      },
      {
        word: 'ים֩',
        index: 1,
        morpheme: 'suffix'
      }]
    }]);
  });

  it('should not define segment as prefix after root', () => {
    const hebrewWord = 'הַכּוֹכָבִֽים' + '׃';
    const hebrewPatterns: PatternsSerialized = {
      "prefix": [
        "ו",
        "ה",
        "י",
        "ב",
        "נ",
        "כ"
      ],
      "suffix": [
        "׃",
        "ים",
        "ה",
        "ת"
      ],
      "lexeme": [
        "כוכב"
      ]
    };

    const result = dataService.splitIntoMatrix(
      hebrewLanguage, metadataService.parsePattern(hebrewPatterns, hebrewLanguage), hebrewWord
    );

    expect(result).toEqual([{
      segments: [{
        word: 'הַ',
        index: 0,
        morpheme: 'prefix'
      },
      {
        word: 'כּוֹכָבִֽ',
        index: 1,
        morpheme: 'root'
      },
      {
        word: 'ים',
        index: 2,
        morpheme: 'suffix'
      },
      {
        word: '׃',
        index: 3,
        morpheme: 'suffix'
      }]
    }]);
  });

  it('should never define prefix after root', () => {
    const hebrewWord = 'כוכב' + 'ים';

    const hebrewPatterns: PatternsSerialized = {
      prefix: [
        'י'
      ],
      suffix: [
        'ים'
      ],
      lexeme: [
        'כוכב'
      ]
    };

    const result = dataService.splitIntoMatrix(
      hebrewLanguage,
      metadataService.parsePattern(
        hebrewPatterns,
        hebrewLanguage
      ),
      hebrewWord
    );

    expect(result).toEqual([{
      segments: [
        {
          word: 'כוכב',
          index: 0,
          morpheme: 'root'
        },
        {
          word: 'ים',
          index: 1,
          morpheme: 'suffix'
        }
      ]
    }]);
  });

  it('should never have a prefix in the end', () => {
    const hebrewWord = 'ב֖וֹ';
    const hebrewPatterns: PatternsSerialized = {
      prefix: ["ב", "ו"],
      suffix: ["ב", "ו"],
      lexeme: []
    };

    const result = dataService.splitIntoMatrix(
      hebrewLanguage, metadataService.parsePattern(hebrewPatterns, hebrewLanguage), hebrewWord
    );

    expect(result).toEqual([{
      segments: [{
        word: 'ב֖',
        index: 0,
        morpheme: 'prefix'
      },
      {
        word: 'וֹ',
        index: 1,
        morpheme: 'suffix'
      }]
    }]);
  });

  it('should never have a suffix in begin', () => {
    const word = "ababa";
    const patterns: PatternsSerialized = {
      prefix: [],
      suffix: ["a", "b"],
      lexeme: []
    };

    const result = dataService.splitIntoMatrix(
      englishLanguage, metadataService.parsePattern(patterns, englishLanguage), word
    );

    expect(result).toEqual([{
      segments: [{
        word: 'a',
        index: 0,
        morpheme: 'root'
      },
      {
        word: 'b',
        index: 1,
        morpheme: 'suffix'
      },
      {
        word: 'a',
        index: 2,
        morpheme: 'suffix'
      },
      {
        word: 'b',
        index: 3,
        morpheme: 'suffix'
      },
      {
        word: 'a',
        index: 4,
        morpheme: 'suffix'
      }]
    }]);
  });

  it('should check suffix to the end', () => {
    const hebrewWord = "לָהֶ֜ם";
    const hebrewPatterns: PatternsSerialized = {
      "prefix": [
        "ה",
        "ל",
        "כ"
      ],
      "suffix": [
        "הם",
        "ם"
      ],
      "lexeme": [
      ]
    };

    const result = dataService.splitIntoMatrix(
      hebrewLanguage, metadataService.parsePattern(hebrewPatterns, hebrewLanguage), hebrewWord
    );

    const shouldReturn: Word[] = [
      {
        "segments": [
          {
            "index": 0,
            "morpheme": "prefix",
            "word": "לָ"
          },
          {
            "index": 1,
            "morpheme": "prefix",
            "word": "הֶ֜"
          },
          {
            "index": 2,
            "morpheme": "suffix",
            "word": "ם"
          }
        ]
      }
    ];

    expect(result).toEqual(shouldReturn);
  });

  it('should identify suffix after prefix if there is no root', () => {
    const hebrewWord = "לָהֶ֜ם";
    const patterns: PatternsSerialized = {
      prefix: ["ל", "ה", "ת"],
      suffix: ["ם"],
      lexeme: []
    };

    const result = dataService.splitIntoMatrix(
      hebrewLanguage, metadataService.parsePattern(patterns, hebrewLanguage), hebrewWord
    );

    expect(result).toEqual([{
      segments: [{
        word: 'לָ',
        index: 0,
        morpheme: 'prefix'
      },
      {
        word: 'הֶ֜',
        index: 1,
        morpheme: 'prefix'
      },
      {
        word: 'ם',
        index: 2,
        morpheme: 'suffix'
      }]
    }]);
  });
});
