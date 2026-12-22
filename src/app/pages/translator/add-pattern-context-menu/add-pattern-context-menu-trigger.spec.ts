import { Component, provideZonelessChangeDetection } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { BookMetadataTarget } from '@domain/book-metadata-target-model';
import { Project } from '@domain/project-model';
import { SourceBook } from '@domain/source-book-model';
import { Word } from '@domain/word-model';
import { getProjectLanguageFn } from '@shared/language-metadata/get-project-language-fn';
import { SystemService } from '@shared/system/system-service';
import { ProjectDataService } from '../translation-editor/shared/project/project-data-service';
import { ProjectMetadataService } from '../translation-editor/shared/project/project-metadata-service';
import { AddPatternContextMenuTrigger } from './add-pattern-context-menu-trigger';
import { AddPatternContextMenu } from './add-pattern-context-menu';

@Component({
  imports: [AddPatternContextMenu, AddPatternContextMenuTrigger],
  template: `
    <app-add-pattern-context-menu #menu [current]="current" [project]="project" />
    <table><tr><td [appAddPatternContextMenuTrigger]="menu" [sourceLanguage]="'hebrew'"
      [bookTarget]="metadata" [patternWordMatrix]="words" [sourceBook]="source" [referenceSource]="'hebrew'">
      @for (word of words; track $index; let wordIndex = $index) {
        @for (segment of word.segments; track segment.index) {
          <span [attr.data-pattern-word-index]="wordIndex">{{ segment.word }}</span>
        }
        @if (word.separator) {{{word.separator}}}
      }
    </td></tr></table>
  `
})
class SelectionHost {
  current = { book: 'GEN', chapter: 3 };
  project: Project = {
    name: 'Test', path: '/test', target: { language: 'portuguese' },
    normalization: { hebrew: ['demassoretify'] }, structures: []
  };
  source: SourceBook = { chapters: [] };
  metadata: BookMetadataTarget = {
    chapters: [], lexical: {}, patterns: { prefix: ['ו', 'י'], suffix: [], lexeme: [] }
  };
  words: Word[] = [{
    segments: [
      { word: 'וַ', index: 0, morpheme: 'prefix' },
      { word: 'יִּ', index: 1, morpheme: 'prefix' },
      { word: 'תְחַבֵּ֨א', index: 2, morpheme: 'root' }
    ]
  }];
}

describe('pattern menu selections across segments', () => {
  let fixture: ComponentFixture<SelectionHost>;
  let host: SelectionHost;
  let root: HTMLElement;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [SelectionHost],
      providers: [
        provideZonelessChangeDetection(),
        { provide: SystemService, useValue: jasmine.createSpyObj('SystemService',
          ['triggerSaveCurrentBookMetadata', 'triggerSaveCurrentBookInterlinear']) }
      ]
    }).compileComponents();
    fixture = TestBed.createComponent(SelectionHost);
    host = fixture.componentInstance;
    root = fixture.nativeElement;
    fixture.detectChanges();
    await fixture.whenStable();
  });

  afterEach(() => window.getSelection()?.removeAllRanges());

  async function select(start: number, startOffset: number, end: number, endOffset: number, backwards = false) {
    const spans = root.querySelectorAll<HTMLSpanElement>('td span');
    const first = spans[start].firstChild!;
    const last = spans[end].firstChild!;
    const selection = window.getSelection()!;
    selection.removeAllRanges();
    if (backwards) {
      selection.setBaseAndExtent(last, endOffset, first, startOffset);
    } else {
      const range = document.createRange();
      range.setStart(first, startOffset);
      range.setEnd(last, endOffset);
      selection.addRange(range);
    }
    spans[start].dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true }));
    await fixture.whenStable();
  }

  function option(label: string): HTMLLIElement | undefined {
    return Array.from(root.querySelectorAll<HTMLLIElement>('app-add-pattern-context-menu li'))
      .find(item => item.textContent?.trim() === label);
  }

  function segment(word: string) {
    const language = getProjectLanguageFn(host.project, 'hebrew');
    const patterns = TestBed.inject(ProjectMetadataService).parsePattern(host.metadata.patterns, language);
    return TestBed.inject(ProjectDataService).splitIntoMatrix(language, patterns, word)[0].segments
      .map(item => [item.word, item.morpheme]);
  }

  it('creates a contextual prefix across existing Hebrew segments', async () => {
    await select(1, 0, 2, 'תְ'.length, true);
    expect(option('define יִּתְ as prefix')).toBeDefined();
    expect(option('define יִּתְ as suffix')).toBeDefined();
    const contextual = option('define יִּתְ as prefix for יִּתְחַבֵּ֨א');
    expect(contextual).toBeDefined();
    expect(root.querySelector('app-add-pattern-context-menu')?.textContent).not.toContain('for whole word');
    contextual?.click();
    await fixture.whenStable();
    expect(host.metadata.patterns.distinct?.segment?.['יִּתְחַבֵּ֨א']?.prefix).toBe('ית');
    expect(segment('וַיִּתְחַבֵּ֨א')).toEqual([
      ['וַ', 'prefix'], ['יִּתְ', 'prefix'], ['חַבֵּ֨א', 'root']
    ]);
  });

  it('creates a global prefix from the same multi-segment selection', async () => {
    await select(1, 0, 2, 'תְ'.length);
    option('define יִּתְ as prefix')?.click();
    await fixture.whenStable();
    expect(host.metadata.patterns.prefix).toContain('ית');
    expect(segment('וַיִּתְחַבֵּ֨א')).toEqual([
      ['וַ', 'prefix'], ['יִּתְ', 'prefix'], ['חַבֵּ֨א', 'root']
    ]);
  });

  it('creates a contextual suffix across existing segments', async () => {
    host.words = [{ segments: [
      { word: 'אבגד', index: 0, morpheme: 'root' },
      { word: 'ה', index: 1, morpheme: 'suffix' }
    ] }];
    host.metadata.patterns = { prefix: [], suffix: ['ה'], lexeme: [] };
    fixture.changeDetectorRef.markForCheck();
    fixture.detectChanges();
    await select(0, 2, 1, 1);
    expect(option('define גדה as suffix')).toBeDefined();
    const contextual = option('define גדה as suffix for אבגדה');
    expect(contextual).toBeDefined();
    contextual?.click();
    await fixture.whenStable();
    expect(segment('אבגדה')).toEqual([['אב', 'root'], ['גדה', 'suffix']]);
  });

  it('creates a global suffix from a multi-segment selection', async () => {
    host.words = [{ segments: [
      { word: 'אבגד', index: 0, morpheme: 'root' },
      { word: 'ה', index: 1, morpheme: 'suffix' }
    ] }];
    host.metadata.patterns = { prefix: [], suffix: ['ה'], lexeme: [] };
    fixture.changeDetectorRef.markForCheck();
    fixture.detectChanges();
    await select(0, 2, 1, 1, true);
    option('define גדה as suffix')?.click();
    await fixture.whenStable();
    expect(host.metadata.patterns.suffix).toContain('גדה');
    expect(segment('אבגדה')).toEqual([['אב', 'root'], ['גדה', 'suffix']]);
  });

  it('preserves the smaller context for a selection within one segment', async () => {
    await select(2, 0, 2, 'תְ'.length);
    expect(option('define תְ as prefix for תְחַבֵּ֨א')).toBeDefined();
  });

  it('does not use a repeated substring at the wrong edge of a segment', async () => {
    host.words = [{ segments: [{ word: 'אבאגא', index: 0, morpheme: 'root' }] }];
    fixture.changeDetectorRef.markForCheck();
    fixture.detectChanges();
    await select(0, 2, 0, 3);
    expect(option('define א as prefix')).toBeDefined();
    expect(option('define א as suffix')).toBeDefined();
    expect(root.querySelector('app-add-pattern-context-menu')?.textContent).not.toContain(' for ');
  });

  it('never offers contextual rules for a selection across words', async () => {
    host.words = [
      { segments: [{ word: 'אב', index: 0, morpheme: 'root' }], separator: ' ' },
      { segments: [{ word: 'גד', index: 1, morpheme: 'root' }] }
    ];
    fixture.changeDetectorRef.markForCheck();
    fixture.detectChanges();
    await select(0, 0, 1, 2);
    expect(root.querySelector('app-add-pattern-context-menu')?.textContent).not.toContain(' for ');
  });
});
