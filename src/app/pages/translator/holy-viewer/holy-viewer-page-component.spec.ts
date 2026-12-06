import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { ActivatedRoute, convertToParamMap, Router } from '@angular/router';
import { Project } from '@domain/project-model';
import { ProjectUserSettingsStore } from '@shared/project/project-user-settings-store';
import { CollectionsStatefull } from '@shared/system/collections-statefull';
import { BehaviorSubject, of } from 'rxjs';
import { HolyViewerPageComponent } from './holy-viewer-page-component';

describe('HolyViewerPageComponent', () => {
  const originalApi = Object.getOwnPropertyDescriptor(window, 'api');
  let menuAction: (action: 'return-to-editor') => void;
  let removeMenuListener: jasmine.Spy;
  let setPreviewActive: jasmine.Spy;
  let userSettings: jasmine.SpyObj<ProjectUserSettingsStore>;

  beforeEach(() => {
    removeMenuListener = jasmine.createSpy('removeMenuListener');
    setPreviewActive = jasmine.createSpy('setPreviewActive').and.resolveTo();
    userSettings = jasmine.createSpyObj<ProjectUserSettingsStore>('ProjectUserSettingsStore', ['load', 'save']);
    userSettings.load.and.resolveTo(null);
    userSettings.save.and.resolveTo();
    Object.defineProperty(window, 'api', {
      configurable: true,
      value: {
        setPreviewActive,
        readOptionalJsonFile: jasmine.createSpy('readOptionalJsonFile').and.resolveTo(null),
        readJsonFile: jasmine.createSpy('readJsonFile'),
        onOpenProjectMenuAction: (callback: (action: 'return-to-editor') => void) => {
          menuAction = callback;
          return removeMenuListener;
        }
      }
    });
  });

  afterEach(() => {
    if (originalApi) {
      Object.defineProperty(window, 'api', originalApi);
    } else {
      Reflect.deleteProperty(window, 'api');
    }
  });

  it('renders the custom translation and combines selected variations instead of reference translations', async () => {
    const router = { navigateByUrl: jasmine.createSpy('navigateByUrl').and.resolveTo(true) };
    const project: Project = {
      name: 'Test',
      path: '/test',
      target: { language: 'portuguese' },
      structures: [{
        source: 'original',
        metadataTarget: 'original-metadata',
        customTranslationTarget: 'original-translation',
        interlinear: [{
          source: 'related',
          metadataTarget: 'related-metadata',
          interlinearTarget: 'related-interlinear',
          customTranslationTarget: 'related-translation'
        }, {
          source: 'geez',
          metadataTarget: 'geez-metadata',
          interlinearTarget: 'geez-interlinear'
        }]
      }, {
        source: 'another-chapter',
        metadataTarget: 'original-metadata'
      }],
      translationViewer: [
        { translation: 'portuguese', associatedTo: ['original'] },
        { translation: 'greek', associatedTo: ['original'] }
      ]
    };
    spyOn(sessionStorage, 'getItem').and.returnValue(JSON.stringify(project));
    const queryParamMap = new BehaviorSubject(convertToParamMap({ verse: '2' }));
    userSettings.load.and.resolveTo({
      holyViewer: {
        scope: 'chapter',
        displayMode: 'prismatic',
        variationMode: 'merge',
        codices: {}
      }
    });

    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        {
          provide: ActivatedRoute,
          useValue: {
            params: of({ book: 'GEN', chapter: '1' }),
            data: of({}),
            queryParamMap,
            queryParams: of({ verse: '2' }),
            snapshot: {
              paramMap: convertToParamMap({ book: 'GEN', chapter: '1' }),
              queryParamMap: convertToParamMap({ verse: '2' }),
              data: {
                sources: {
                  original: { chapters: [{ chapter: 1, verses: [
                    { verse: 1, text: 'אב' }, { verse: 2, text: 'גד־אב׀ה ו' }
                  ] }] },
                  related: { chapters: [{ chapter: 1, verses: [{ verse: 1, text: 'גד־אב' }] }] },
                  geez: { chapters: [{ chapter: 1, verses: [{ verse: 1, text: 'ቃል፡ ሰላም።' }] }] },
                  'another-chapter': { chapters: [{ chapter: 2, verses: [{ verse: 1, text: 'אב' }] }] },
                  portuguese: { chapters: [{ chapter: 1, verses: [{ verse: 1, text: 'Texto de referência' }] }] },
                  greek: { chapters: [{ chapter: 1, verses: [{ verse: 1, text: 'πατήρ' }] }] }
                },
                targets: {
                  'original-metadata': {
                    chapters: [{
                      chapter: 1,
                      verses: [{ verse: 1, metadata: { '0-אב': { segment: 'אב', isWordOfGod: true } } }]
                    }],
                    patterns: { distinct: { segment: { 'גד': { prefix: 'ג' } } }, prefix: [], suffix: [], lexeme: [] },
                    lexical: { 'אב': { value: 'Pai' } }
                  },
                  'related-metadata': {
                    chapters: [],
                    patterns: { prefix: [], suffix: [], lexeme: [] },
                    lexical: { 'גד': { value: 'relacionado' } }
                  },
                  'geez-metadata': {
                    chapters: [],
                    patterns: { prefix: [], suffix: [], lexeme: [] },
                    lexical: { 'ቃል': { value: 'palavra' } }
                  },
                  'geez-interlinear': {
                    original: {
                      chapters: [{
                        chapter: 1, origin: 1,
                        verses: [{
                          chapter: 1, verse: 1, originVerse: 1,
                          words: [{ originIndex: 0, originWord: 'אב', translationIndex: 0, translationWord: 'ቃል' }]
                        }]
                      }]
                    }
                  },
                  'related-interlinear': {
                    original: {
                      chapters: [{
                        chapter: 1, origin: 1,
                        verses: [{
                          chapter: 1, verse: 1, originVerse: 1,
                          words: [{ originIndex: 0, originWord: 'אב', translationIndex: 0, translationWord: 'גד' }]
                        }]
                      }]
                    }
                  },
                  'related-translation': {
                    variations: { singular: { name: 'Related variation' } },
                    chapters: [{
                      chapter: 1,
                      verses: [{
                        verse: 1, text: 'Ligado', metadata: [{ size: 6, value: '0-גד' }],
                        variations: { singular: { '0': { value: 'Unido' } } }
                      }]
                    }]
                  },
                  'original-translation': {
                    variations: {
                      singular: { name: 'Elohim no singular' },
                      arrow: { name: 'Aleph e Taw como ➜' },
                      transliteration: { name: 'Palavras-chave transliteradas' },
                      numbers: { name: 'Números como Algarismos' }
                    },
                    chapters: [{
                      chapter: 1,
                      verses: [{
                        verse: 1,
                        text: 'No princípio criou Divos AZ os céus e AZ a terra.',
                        metadata: [
                          { size: 2, value: '0-ב' },
                          { size: 9, value: '1-ראשית' },
                          { size: 5, value: '2-ברא' },
                          { size: 5, value: '3-אלהים' },
                          { size: 2, value: '4-את' },
                          { size: 2, value: '5-ה' },
                          { size: 4, value: '6-שמים' },
                          { size: 1, value: '7-ו' },
                          { size: 2, value: '8-את' },
                          { size: 1, value: '9-ה' },
                          { size: 5, value: '10-ארץ' },
                          { size: 1, value: '11-׃' }
                        ],
                        variations: {
                          singular: { '3': { value: 'Deus' } },
                          arrow: { '4': { value: '➜' }, '8': { value: '➜' } },
                          transliteration: { '3': { value: 'Elohim' } },
                          numbers: { '1': { trim: true }, '2': { empty: true } }
                        }
                      }]
                    }]
                  }
                }
              }
            },
            parent: {
              snapshot: {
                data: {
                  codex: {
                    original: { name: 'Original', language: 'hebrew' },
                    related: { name: 'Related', language: 'hebrew' },
                    geez: { name: 'Geez', language: 'geez' },
                    'another-chapter': { name: 'Other', language: 'hebrew' },
                    portuguese: { name: 'Português', language: 'portuguese' },
                    greek: { name: 'Grego', language: 'greek' }
                  }
                }
              }
            }
          }
        },
        { provide: Router, useValue: router },
        {
          provide: CollectionsStatefull,
          useValue: { currentValue: [], data$: of([]), update: jasmine.createSpy('update') }
        },
        { provide: ProjectUserSettingsStore, useValue: userSettings }
      ]
    });

    const fixture = TestBed.createComponent(HolyViewerPageComponent);
    fixture.detectChanges();
    await fixture.whenStable();

    const printRules = Array.from(document.querySelectorAll('style'))
      .flatMap(style => Array.from(style.sheet?.cssRules ?? []))
      .filter((rule): rule is CSSMediaRule => rule instanceof CSSMediaRule && rule.conditionText === 'print')
      .flatMap(rule => Array.from(rule.cssRules))
      .filter((rule): rule is CSSStyleRule => rule instanceof CSSStyleRule && rule.style.display === 'none');
    for (const selector of ['.returnToEditor', '.exportConfig', '.holyViewerToolbar', '.holyViewerDialogBackdrop', 'app-project-navigation-toolbox']) {
      expect(printRules.some(rule => rule.selectorText.includes(selector))).withContext(selector).toBeTrue();
    }

    expect(fixture.componentInstance.config.scope).toBe('chapter');
    expect(fixture.componentInstance.config.verse).toBe(2);
    expect(fixture.componentInstance.config.displayMode).toBe('prismatic');
    expect(fixture.componentInstance.config.fontSize).toBe(28);
    expect(fixture.componentInstance.config.textAlignment).toBe('center');
    expect(fixture.componentInstance.config.variationMode).toBe('merge');
    expect(fixture.nativeElement.querySelector('.holyViewer').style.textAlign).toBe('center');
    fixture.componentInstance.config = {
      ...fixture.componentInstance.config,
      scope: 'range',
      startVerse: 1,
      endVerse: 2
    };
    queryParamMap.next(convertToParamMap({ verse: '1' }));
    expect(fixture.componentInstance.config.scope).toBe('range');
    expect(fixture.componentInstance.config.startVerse).toBe(1);
    expect(fixture.componentInstance.config.endVerse).toBe(2);
    queryParamMap.next(convertToParamMap({ verse: '2' }));
    fixture.componentInstance.config = {
      ...fixture.componentInstance.config,
      scope: 'chapter',
      variationMode: 'overwrite',
      startVerse: 1,
      endVerse: 2
    };
    expect(setPreviewActive).toHaveBeenCalledOnceWith(true);
    menuAction('return-to-editor');
    expect(router.navigateByUrl).toHaveBeenCalledWith('/translator/book/GEN/chapter/1?verse=2');
    router.navigateByUrl.calls.reset();
    fixture.nativeElement.querySelector('.returnToEditor').click();
    expect(router.navigateByUrl).toHaveBeenCalledWith('/translator/book/GEN/chapter/1?verse=2');
    expect(fixture.nativeElement.querySelectorAll('.holyVerse').length).toBe(2);
    expect(fixture.nativeElement.querySelector('.passageTitle').textContent.trim()).toBe('GEN 1');
    expect(fixture.nativeElement.querySelector('.returnToEditor svg')).not.toBeNull();
    expect(fixture.nativeElement.querySelector('[aria-label="Configure Holy Viewer"] svg')).not.toBeNull();
    const verse = fixture.componentInstance.verses[0];
    expect(verse.lines.find(line => line.type === 'original')?.pieces.map(piece => piece.text).join('')).toBe('אב');
    expect(verse.lines.filter(line => line.type === 'customTranslation').length).toBe(2);
    const originalTranslation = verse.lines.find(line => line.type === 'customTranslation' && line.source === 'original');
    expect(originalTranslation?.pieces.find(piece => piece.text === 'princípio')?.variations?.['numbers'])
      .toEqual({ trim: true });
    expect(originalTranslation?.pieces.find(piece => piece.text === 'criou')?.variations?.['numbers'])
      .toEqual({ empty: true });
    expect(verse.lines.some(line => line.type === 'transliteration' && line.source === 'related')).toBeTrue();
    expect(verse.lines.some(line => line.type === 'numerology' && line.source === 'related')).toBeTrue();
    expect(verse.lines.find(line => line.type === 'spelling' && line.source === 'original')?.optionId)
      .toBe('hypothetical-paleo');
    expect(verse.lines.find(line => line.type === 'spelling' && line.source === 'original')?.pieces[0].title)
      .toBe('Pai');
    expect(verse.lines.find(line => line.type === 'spelling' && line.source === 'related')?.pieces[0].title)
      .toBe('relacionado');
    expect(verse.lines.find(line => line.type === 'numerology' && line.source === 'related')?.optionId)
      .toBe('gematria');
    expect(fixture.nativeElement.textContent).toContain('No princípio criou Divos AZ os céus e AZ a terra.');
    expect(fixture.nativeElement.textContent).not.toContain('Pai');
    expect(fixture.nativeElement.textContent).not.toContain('Texto de referência');
    expect(fixture.nativeElement.textContent).not.toContain('πατήρ');
    expect(fixture.nativeElement.textContent).not.toContain('No verses are available');
    const geezLine = fixture.nativeElement.querySelector('.holyLine [lang="geez"]') as HTMLElement;
    expect(geezLine.textContent).toBe('ቃል፡ ሰላም።');
    expect(Array.from(geezLine.children).map(child => child.textContent)).toEqual(['ቃል', 'ሰላም።']);
    expect(Array.from(geezLine.childNodes).some(node => node.nodeType === Node.TEXT_NODE && node.textContent === '፡ '))
      .toBeTrue();
    expect(geezLine.children[0].classList.contains('prisma1')).toBeTrue();
    expect(geezLine.children[0].getAttribute('title')).toBe('palavra');
    expect(geezLine.children[1].classList.contains('prisma')).toBeTrue();
    const hebrewLine = fixture.nativeElement.querySelectorAll('.holyVerse')[1]
      .querySelector('.holyLine [lang="hebrew"]') as HTMLElement;
    expect(hebrewLine.textContent).toBe('גד־אב׀ה ו');
    expect(Array.from(hebrewLine.children).map(child => child.textContent)).toEqual(['ג', 'ד', 'אב', 'ה', 'ו']);
    expect(Array.from(hebrewLine.childNodes).some(node => node.nodeType === Node.TEXT_NODE && node.textContent === '־'))
      .toBeTrue();
    const gematria = fixture.componentInstance.verses[1].lines.find(line => line.type === 'numerology');
    expect(gematria?.pieces.map(piece => piece.text).join('')).toBe('34 3 5 6');
    expect(gematria?.pieces.filter(piece => !piece.separator).map(piece => piece.color)).toEqual(['1', '2', '3', '4', '5']);
    const relatedGematria = verse.lines.find(line => line.type === 'numerology' && line.source === 'related');
    expect(relatedGematria?.pieces.map(piece => piece.text).join('')).toBe('7 3');
    expect(relatedGematria?.pieces.filter(piece => !piece.separator).map(piece => piece.color)).toEqual(['1', '']);

    const root: HTMLElement = fixture.nativeElement;
    root.querySelector<HTMLButtonElement>('[aria-label="Configure Holy Viewer"]')!.click();
    fixture.detectChanges();
    expect(Array.from(root.querySelectorAll('[role="tab"]')).map(tab => tab.textContent?.trim()))
      .toEqual(['original', 'related', 'geez']);
    expect(root.textContent).not.toContain('Lexical values');
    const selectVariation = (labelText: string, composition: 'overwrite' | 'merge' = 'overwrite'): void => {
      const checkboxLabel = Array.from(root.querySelectorAll('fieldset label'))
        .find(item => item.textContent?.includes(labelText) && item.querySelector('input[type="checkbox"]'));
      if (checkboxLabel) {
        checkboxLabel.querySelector<HTMLInputElement>('input')!.click();
      } else {
        const select = Array.from(root.querySelectorAll<HTMLSelectElement>('.variationSelector select'))
          .find(item => Array.from(item.options).some(option => option.textContent?.includes(labelText)));
        expect(select).toBeDefined();
        const option = Array.from(select!.options).find(item => item.textContent?.includes(labelText))!;
        select!.value = option.value;
        select!.dispatchEvent(new Event('change'));
        const mode = select!.parentElement!.querySelector<HTMLSelectElement>('[aria-label^="Composition mode"]')!;
        mode.value = composition;
        mode.dispatchEvent(new Event('change'));
        fixture.detectChanges();
        select!.parentElement!.querySelector<HTMLButtonElement>('button')!.click();
      }
      fixture.detectChanges();
    };
    selectVariation('Elohim no singular');
    selectVariation('Aleph e Taw como ➜');
    selectVariation('hypothetical paleo');
    selectVariation('gematria');
    const relatedTab = Array.from(root.querySelectorAll<HTMLButtonElement>('[role="tab"]'))
      .find(tab => tab.textContent?.trim() === 'related')!;
    relatedTab.click();
    fixture.detectChanges();
    await fixture.whenStable();
    const relatedTooltip = root.querySelector<HTMLInputElement>('input[name="showOriginalLexicalTooltip"]')!;
    expect(relatedTooltip.checked).toBeTrue();
    relatedTooltip.click();
    selectVariation('hypothetical paleo');
    selectVariation('Related variation', 'merge');
    const mode = root.querySelector<HTMLSelectElement>('select[name="displayMode"]')!;
    mode.value = 'prismatic';
    mode.dispatchEvent(new Event('change'));
    fixture.detectChanges();
    Array.from(root.querySelectorAll('button')).find(button => button.textContent?.trim() === 'Apply')!.click();
    fixture.detectChanges();
    await fixture.whenStable();
    expect(userSettings.save).toHaveBeenCalledWith(
      project,
      'holyViewer',
      jasmine.objectContaining({ variationMode: 'overwrite' })
    );
    expect(userSettings.save.calls.mostRecent().args[2]).toEqual(jasmine.objectContaining({
      codices: jasmine.objectContaining({
        related: jasmine.objectContaining({
          variationModes: { 'related-translation': { singular: 'merge' } }
        })
      })
    }));
    expect(root.querySelector('.settingsMessage')).toBeNull();
    const consoleError = spyOn(console, 'error');
    userSettings.save.and.rejectWith(new Error('Settings file unavailable'));
    jasmine.clock().install();
    try {
      await fixture.componentInstance.onConfigChange(fixture.componentInstance.config);
      fixture.detectChanges();
      expect(root.querySelector('.settingsMessage')?.textContent)
        .toContain('Unable to save preview settings');
      jasmine.clock().tick(9_999);
      fixture.detectChanges();
      expect(root.querySelector('.settingsMessage')).not.toBeNull();
      jasmine.clock().tick(1);
      fixture.detectChanges();
      expect(root.querySelector('.settingsMessage')).toBeNull();
    } finally {
      jasmine.clock().uninstall();
    }
    expect(consoleError).toHaveBeenCalledWith(
      'Unable to save project preview settings:',
      jasmine.any(Error)
    );
    expect(fixture.nativeElement.textContent).toContain('No princípio criou Deus ➜ os céus e ➜ a terra.');
    expect(fixture.nativeElement.textContent).toContain('Unido');
    expect(fixture.nativeElement.textContent).toContain('Ligado (Unido)');
    const secondVerse = root.querySelectorAll('.holyVerse')[1];
    const gematriaLine = Array.from(secondVerse.querySelectorAll('.holyLine'))
      .find(line => line.querySelector('.holyLineLabel')?.textContent?.trim() === 'gematria')!;
    expect(gematriaLine.querySelector('span:last-child')?.textContent).toBe('34 3 5 6');
    expect(gematriaLine.querySelectorAll('.prisma1, .prisma2, .prisma3, .prisma4').length).toBe(4);
    const originalText = Array.from(root.querySelectorAll('.holyVerse'))[0].querySelectorAll('[title="Pai"]');
    const relatedText = Array.from(root.querySelectorAll('[title="relacionado"]'));
    expect(originalText.length).toBe(2);
    expect(relatedText.length).toBe(0);
    const lines = Array.from(fixture.nativeElement.querySelectorAll('.holyLine')) as HTMLElement[];
    const translationLine = lines.find(line => line.textContent?.includes('No princípio'))!;
    const translatedSpans = Array.from(translationLine.querySelectorAll('span'));
    expect(translatedSpans.find(span => span.textContent === 'No')?.getAttribute('title')).toBe('אב');
    expect(translatedSpans.find(span => span.textContent === 'Deus')?.hasAttribute('title')).toBeFalse();
    expect(translatedSpans.find(span => span.textContent === 'Deus')?.classList.contains('prisma4')).toBeTrue();
    expect(translatedSpans.find(span => span.textContent === '➜')?.classList.contains('prisma5')).toBeTrue();
    expect(fixture.componentInstance.variationOptions.map(option => option.id))
      .toEqual(['singular', 'arrow', 'transliteration', 'numbers', 'singular']);
    const relatedLine = verse.lines.find(line => line.variationTarget === 'related-translation');
    expect(relatedLine?.pieces[0].wordOfGod).toBeTrue();
    expect(relatedLine?.pieces[0].color).toBe('1');
    expect(relatedLine?.pieces[0].associations).toContain('original:GEN:1:1:0');
    const relatedSourceLineData = verse.lines.find(line => line.type === 'interlinear' && line.source === 'related');
    expect(relatedSourceLineData?.pieces[0].associations).toContain('original:GEN:1:1:0');
    const relatedTranslation = lines.find(line => line.textContent?.includes('Unido'))!;
    expect(Array.from(relatedTranslation.querySelectorAll(':scope > span:last-child > span'))
      .find(span => span.textContent === 'Ligado (Unido)')?.getAttribute('title')).toBe('גד');
    const relatedSourceLineElement = lines.find(line => line.textContent?.includes('Interlinear · Related'))!;
    const relatedSegment = relatedSourceLineElement.querySelector('[lang="hebrew"] span') as HTMLElement;
    relatedSegment.dispatchEvent(new MouseEvent('mouseenter'));
    fixture.detectChanges();
    expect(relatedSegment.classList.contains('associationHover')).toBeTrue();
    const originalSegment = root.querySelector('.holyVerse .holyLine [lang="hebrew"] span') as HTMLElement;
    expect(originalSegment.classList.contains('associationHover')).toBeTrue();
    const associatedTranslation = lines.find(line => line.textContent?.includes('No princípio'))!
      .querySelector('[title="אב"]') as HTMLElement;
    expect(associatedTranslation.classList.contains('associationHover')).toBeTrue();
    const secondVerseElement = root.querySelectorAll<HTMLElement>('.holyVerse')[1];
    expect(secondVerseElement.querySelectorAll('.associationHover').length).toBe(0);
    fixture.componentInstance.config = { ...fixture.componentInstance.config, displayMode: 'wordOfGod' };
    fixture.changeDetectorRef.markForCheck();
    fixture.detectChanges();
    expect(geezLine.children[0].classList.contains('godsaid')).toBeTrue();
    expect(Array.from(geezLine.childNodes).some(node => node.nodeType === Node.TEXT_NODE && node.textContent === '፡ '))
      .toBeTrue();
    const writeText = jasmine.createSpy('writeText').and.resolveTo();
    const clipboardDescriptor = Object.getOwnPropertyDescriptor(navigator, 'clipboard');
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText } });
    try {
      const exportButton = root.querySelector<HTMLButtonElement>('.exportConfig')!;
      expect(exportButton.textContent?.trim()).toBe('Export config to clipboard as JSON');
      exportButton.click();
      await fixture.whenStable();
      fixture.detectChanges();
      expect(JSON.parse(writeText.calls.mostRecent().args[0])).toEqual(fixture.componentInstance.config);
      expect(root.querySelector('.clipboardMessage')?.textContent).toContain('Configuration copied');
      writeText.and.rejectWith(new Error('Clipboard unavailable'));
      exportButton.click();
      await fixture.whenStable();
      fixture.detectChanges();
      expect(root.querySelector('.clipboardMessage')?.textContent).toContain('Unable to copy');
      expect(console.error).toHaveBeenCalled();
    } finally {
      if (clipboardDescriptor) {
        Object.defineProperty(navigator, 'clipboard', clipboardDescriptor);
      } else {
        Reflect.deleteProperty(navigator, 'clipboard');
      }
    }
    fixture.componentInstance.onPassageDraftChange('2:1');
    expect(fixture.componentInstance.draftVerses?.map(item => item.chapter)).toEqual([2]);
    expect(fixture.componentInstance.verses.every(item => item.chapter === 1)).toBeTrue();
    await fixture.componentInstance.onConfigChange({ ...fixture.componentInstance.config, passage: '1:1; 2:1' });
    fixture.detectChanges();
    expect(fixture.componentInstance.verses.some(item => item.chapter === 2)).toBeTrue();
    expect(root.querySelector('.passageTitle')?.textContent).toContain('GEN 1:1; 2:1');
    expect(root.querySelectorAll('.passageOmission').length).toBe(1);
    expect(userSettings.save.calls.mostRecent().args[2]).toEqual(jasmine.objectContaining({ passageBook: 'GEN' }));
    queryParamMap.next(convertToParamMap({ passage: '1:2; 2:1' }));
    fixture.detectChanges();
    expect(root.querySelector('.passageTitle')?.textContent).toContain('GEN 1:2; 2:1');
    queryParamMap.next(convertToParamMap({ passage: '2:1; 1:1' }));
    fixture.detectChanges();
    expect(root.querySelector('.settingsMessage')?.textContent).toContain('Invalid passage');
    expect(fixture.componentInstance.config.passage).toBe('1:2; 2:1');
    menuAction('return-to-editor');
    expect(router.navigateByUrl).toHaveBeenCalledWith('/translator/book/GEN/chapter/1?verse=2');
    userSettings.save.and.resolveTo();
    const config = structuredClone(fixture.componentInstance.config);
    config.passage = '1:1';
    config.underlines = [{
      kind: 'original', book: 'GEN', chapter: 1, verse: 1, source: 'original',
      start: 0, end: 1, label: 'א', associations: ['original:GEN:1:1:0']
    }];
    config.codices['original'].showOriginal = false;
    config.codices['related'].showOriginal = true;
    await fixture.componentInstance.onConfigChange(config);
    fixture.detectChanges();
    const selectedVerse = root.querySelector('.holyVerse')!;
    const underlinedRelatedText = selectedVerse.querySelector<HTMLElement>('.holyLine [lang="hebrew"]')!;
    expect(underlinedRelatedText.textContent).toBe('גד־אב');
    expect(underlinedRelatedText.querySelector('.passageUnderline')?.textContent).toBe('גד');
    const relatedTranslatedLine = Array.from(selectedVerse.querySelectorAll('.holyLine'))
      .find(line => line.textContent?.includes('Ligado'))!;
    expect(relatedTranslatedLine.querySelector('.passageUnderline')).not.toBeNull();
    fixture.destroy();
    expect(removeMenuListener).toHaveBeenCalledTimes(1);
    expect(setPreviewActive).toHaveBeenCalledWith(false);
  });

  it('loads codex books for a draft and navigates only on apply, preserving the edited passage and settings', async () => {
    const project: Project = {
      name: 'Test', path: '/test', target: { language: 'portuguese' },
      structures: [{ source: 'original', metadataTarget: 'original-metadata' }]
    };
    spyOn(sessionStorage, 'getItem').and.returnValue(JSON.stringify(project));
    const codex = {
      original: { name: 'Original', language: 'hebrew', books: { GEN: { name: 'Genesis' }, EXO: { name: 'Exodus' } } }
    };
    const metadata = { chapters: [], patterns: { distinct: {}, prefix: [], suffix: [], lexeme: [] }, lexical: {} };
    const gen = { chapters: [{ chapter: 1, verses: [{ verse: 1, text: 'אב' }] }] };
    const exo = { chapters: [{ chapter: 2, verses: [{ verse: 1, text: 'גד' }, { verse: 2, text: 'אב' }] }] };
    const routeData = (source: typeof gen) => ({
      sources: { original: source }, targets: { 'original-metadata': metadata }
    });
    const params = new BehaviorSubject({ book: 'GEN', chapter: '1' });
    const data = new BehaviorSubject(routeData(gen));
    const queryParamMap = new BehaviorSubject(convertToParamMap({}));
    const snapshot = { data: routeData(gen), queryParamMap: convertToParamMap({}) };
    let navigationSucceeds = false;
    const navigateByUrl = jasmine.createSpy('navigateByUrl').and.callFake(async (url: string) => {
      expect(url).toBe('/translator/preview/book/EXO/chapter/2?passage=2%3A1%3B%202%3A2');
      if (!navigationSucceeds) return false;
      snapshot.data = routeData(exo);
      snapshot.queryParamMap = convertToParamMap({ passage: '2:1; 2:2' });
      params.next({ book: 'EXO', chapter: '2' });
      data.next(routeData(exo));
      queryParamMap.next(snapshot.queryParamMap);
      return true;
    });
    const api = window.api as unknown as { readJsonFile: jasmine.Spy };
    api.readJsonFile.and.resolveTo(exo);
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        {
          provide: ActivatedRoute,
          useValue: {
            params, data, queryParamMap, queryParams: of({}), snapshot,
            parent: { snapshot: { data: { codex } } }
          }
        },
        { provide: Router, useValue: { navigateByUrl } },
        { provide: CollectionsStatefull, useValue: { currentValue: [], data$: of([]), update: jasmine.createSpy('update') } },
        { provide: ProjectUserSettingsStore, useValue: userSettings }
      ]
    });
    const fixture = TestBed.createComponent(HolyViewerPageComponent);
    fixture.detectChanges();
    await fixture.whenStable();
    const root: HTMLElement = fixture.nativeElement;
    let finishLoad!: (value: typeof exo) => void;
    api.readJsonFile.and.returnValue(new Promise(resolve => finishLoad = resolve));
    const pending = fixture.componentInstance.onBookDraftChange('EXO');
    expect(fixture.componentInstance.draftBookLoading).toBeTrue();
    await fixture.componentInstance.onBookDraftChange('GEN');
    finishLoad(exo);
    await pending;
    expect(fixture.componentInstance.draftBookLoading).toBeFalse();
    expect(fixture.componentInstance.draftPassagePositions).toBeNull();
    spyOn(console, 'error');
    api.readJsonFile.and.rejectWith(new Error('Read failed'));
    await fixture.componentInstance.onBookDraftChange('EXO');
    expect(fixture.componentInstance.draftBookError).toContain('Unable to load');
    api.readJsonFile.and.resolveTo(exo);
    root.querySelector<HTMLButtonElement>('[aria-label="Configure Holy Viewer"]')!.click();
    fixture.detectChanges();
    await fixture.whenStable();
    const select = root.querySelector<HTMLSelectElement>('select[name="book"]')!;
    expect(Array.from(select.options).map(option => option.value)).toEqual(['GEN', 'EXO']);
    const size = root.querySelector<HTMLInputElement>('input[name="fontSize"]')!;
    size.value = '32';
    size.dispatchEvent(new Event('input'));
    api.readJsonFile.and.rejectWith(new Error('Read failed'));
    select.value = 'EXO';
    select.dispatchEvent(new Event('change'));
    fixture.detectChanges();
    await fixture.whenStable();
    await new Promise(resolve => setTimeout(resolve, 0));
    fixture.detectChanges();
    expect(root.querySelector('#passageError')?.textContent).toContain('Unable to load');
    api.readJsonFile.and.resolveTo(exo);
    Array.from(root.querySelectorAll('button')).find(button => button.textContent?.trim() === 'Retry loading book')!.click();
    await new Promise(resolve => setTimeout(resolve, 0));
    fixture.detectChanges();
    expect(navigateByUrl).not.toHaveBeenCalled();
    expect(root.querySelector('#passageError')?.textContent).toContain('Chapter 1');
    root.querySelector<HTMLButtonElement>('.dialogActions button')!.click();
    fixture.detectChanges();
    expect(navigateByUrl).not.toHaveBeenCalled();
    expect(fixture.componentInstance.config.fontSize).toBe(28);
    root.querySelector<HTMLButtonElement>('[aria-label="Configure Holy Viewer"]')!.click();
    fixture.detectChanges();
    await fixture.whenStable();
    const nextSelect = root.querySelector<HTMLSelectElement>('select[name="book"]')!;
    const nextSize = root.querySelector<HTMLInputElement>('input[name="fontSize"]')!;
    nextSize.value = '32';
    nextSize.dispatchEvent(new Event('input'));
    nextSelect.value = 'EXO';
    nextSelect.dispatchEvent(new Event('change'));
    fixture.detectChanges();
    await new Promise(resolve => setTimeout(resolve, 0));
    fixture.detectChanges();
    const nextPassage = root.querySelector<HTMLInputElement>('input[name="passage"]')!;
    nextPassage.value = '2:1; 2:2';
    nextPassage.dispatchEvent(new Event('input'));
    fixture.detectChanges();
    const apply = Array.from(root.querySelectorAll('button')).find(button => button.textContent?.trim() === 'Apply')!;
    expect(apply.disabled).toBeFalse();
    apply.click();
    await fixture.whenStable();
    await new Promise(resolve => setTimeout(resolve, 0));
    fixture.detectChanges();
    expect(navigateByUrl).toHaveBeenCalledTimes(1);
    expect(root.querySelector('[role="alert"]')?.textContent).toContain('Unable to open');
    expect(root.querySelector<HTMLInputElement>('input[name="passage"]')?.value).toBe('2:1; 2:2');
    expect(root.querySelector<HTMLInputElement>('input[name="fontSize"]')?.value).toBe('32');
    expect(userSettings.save).not.toHaveBeenCalled();
    navigationSucceeds = true;
    apply.click();
    await fixture.whenStable();
    await new Promise(resolve => setTimeout(resolve, 0));
    fixture.detectChanges();
    expect(navigateByUrl).toHaveBeenCalledTimes(2);
    expect(root.querySelector('.passageTitle')?.textContent).toContain('Exodus 2:1; 2:2');
    expect(fixture.componentInstance.config.fontSize).toBe(32);
    expect(userSettings.save.calls.mostRecent().args[2]).toEqual(jasmine.objectContaining({
      passageBook: 'EXO', passage: '2:1; 2:2', fontSize: 32
    }));
    fixture.destroy();
  });
});
