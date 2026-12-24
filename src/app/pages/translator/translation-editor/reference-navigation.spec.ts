import { Location } from '@angular/common';
import { provideHttpClient } from '@angular/common/http';
import { provideZonelessChangeDetection } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, convertToParamMap, provideRouter, Router } from '@angular/router';
import { Project } from '@domain/project-model';
import { CollectionsStatefull } from '@shared/system/collections-statefull';
import { SystemService } from '@shared/system/system-service';
import { BehaviorSubject, Subject } from 'rxjs';
import { TranslationEditorComponent } from './translation-editor-component';

describe('reference navigation in the translation editor', () => {
  const originalApi = Object.getOwnPropertyDescriptor(window, 'api');
  const project: Project = {
    name: 'Test', path: '/test',
    target: { language: 'portuguese', books: { GEN: { name: 'Genesis' } } },
    normalization: { hebrew: ['demassoretify'] },
    structures: [{ source: 'hebrew', metadataTarget: 'hebrew-metadata' }]
  };
  const book = { chapters: [
    { chapter: 1, verses: [{ verse: 1, text: 'אָב אָב' }] },
    { chapter: 2, verses: [{ verse: 3, text: 'אֲב' }] }
  ] };
  const data = {
    sources: { hebrew: book },
    codex: { hebrew: { name: 'Hebrew', language: 'hebrew', books: { GEN: { name: 'Genesis' } } } },
    targets: { 'hebrew-metadata': {
      chapters: [], patterns: { prefix: [], suffix: [], lexeme: [] }, lexical: {}
    } }
  };
  const params = new BehaviorSubject({ book: 'GEN', chapter: '1' });
  const queryParams = new BehaviorSubject<Record<string, string>>({});
  const route = { params, queryParams, data: new BehaviorSubject(data),
    snapshot: { paramMap: convertToParamMap({ book: 'GEN', chapter: '1' }) } };

  beforeEach(() => {
    params.next({ book: 'GEN', chapter: '1' });
    queryParams.next({});
    route.snapshot.paramMap = convertToParamMap({ book: 'GEN', chapter: '1' });
    spyOn(sessionStorage, 'getItem').and.returnValue(JSON.stringify(project));
    Object.defineProperty(window, 'api', { configurable: true, value: {
      onOpenCodexConfig: () => () => {},
      onOpenProjectMenuAction: () => () => {},
      updateCodexConfigMenu: () => Promise.resolve()
    } });
    TestBed.configureTestingModule({
      imports: [TranslationEditorComponent],
      providers: [
        provideZonelessChangeDetection(), provideHttpClient(), provideRouter([]),
        { provide: ActivatedRoute, useValue: route },
        { provide: CollectionsStatefull, useValue: { currentValue: [], data$: new Subject(), update: () => {} } }
      ]
    });
  });

  afterEach(() => {
    TestBed.resetTestingModule();
    if (originalApi) Object.defineProperty(window, 'api', originalApi);
    else Reflect.deleteProperty(window, 'api');
  });

  it('copies the displayed verse title from the editor heading and the docked context', async () => {
    const clipboard = Object.getOwnPropertyDescriptor(navigator, 'clipboard');
    const writeText = jasmine.createSpy('writeText').and.returnValue(Promise.resolve());
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText } });
    const fixture = TestBed.createComponent(TranslationEditorComponent);
    try {
      fixture.detectChanges(false);
      await fixture.whenStable();
      const root: HTMLElement = fixture.nativeElement;
      const heading = root.querySelector<HTMLElement>('h2.verseTitle')!;
      const text = heading.querySelector('.verseTitleText')!.textContent!;
      expect(text).toBe('Genesis, 1:1');
      const copy = heading.querySelector('button')!;
      expect(copy.querySelector('svg')).not.toBeNull();
      expect(getComputedStyle(heading).justifyContent).toBe('center');
      expect(getComputedStyle(heading).textAlign).toBe('center');
      const headingBounds = heading.getBoundingClientRect();
      const titleBounds = heading.querySelector('.verseTitleText')!.getBoundingClientRect();
      const copyBounds = copy.getBoundingClientRect();
      expect(Math.abs((titleBounds.left + copyBounds.right) / 2
        - (headingBounds.left + headingBounds.right) / 2)).toBeLessThan(1);
      copy.click();
      await fixture.whenStable();
      expect(writeText).toHaveBeenCalledWith(text);
      expect(root.querySelector('.clipboardToast')?.textContent).toContain('copied');

      spyOn(heading, 'getBoundingClientRect').and.returnValue(new DOMRect(0, -100, 500, 30));
      spyOn(heading.nextElementSibling!, 'getBoundingClientRect').and.returnValue(new DOMRect(0, -70, 500, 1000));
      window.dispatchEvent(new Event('scroll'));
      await fixture.whenStable();
      expect(root.querySelector('.dockedVerseContext strong')?.textContent).toBe(text);
      root.querySelector<HTMLButtonElement>('.dockedVerseContext button')!.click();
      await fixture.whenStable();
      expect(writeText.calls.allArgs()).toEqual([[text], [text]]);
    } finally {
      fixture.destroy();
      if (clipboard) Object.defineProperty(navigator, 'clipboard', clipboard);
      else Reflect.deleteProperty(navigator, 'clipboard');
    }
  });

  it('opens the menu, lists normalized occurrences and focuses the selected repeated field', async () => {
    const fixture = TestBed.createComponent(TranslationEditorComponent);
    fixture.detectChanges(false);
    await fixture.whenStable();
    const root: HTMLElement = fixture.nativeElement;
    const text = root.querySelector<HTMLElement>('span[data-pattern-word-index="0"]')!.firstChild!;
    const selection = window.getSelection()!;
    const range = document.createRange();
    range.selectNodeContents(text);
    selection.removeAllRanges();
    selection.addRange(range);
    text.parentElement!.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true }));
    await fixture.whenStable();
    const option = Array.from(root.querySelectorAll('app-add-pattern-context-menu li'))
      .find(item => item.textContent?.trim() === 'Find references')!;
    option.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    selection.removeAllRanges();
    await fixture.whenStable();
    expect(root.querySelector('#referenceTitle')?.textContent).toContain('3 occurrences of אב');
    const links = root.querySelectorAll<HTMLAnchorElement>('.referencePopover a');
    expect(links.length).toBe(3);
    const matches = root.querySelectorAll<HTMLElement>('.referencePopover tbody strong');
    expect(Array.from(matches, match => match.textContent)).toEqual(['אָב', 'אָב', 'אֲב']);
    expect(matches[1].parentElement?.textContent).toBe('אָב אָב');
    const location = TestBed.inject(Location);
    expect(links[1].getAttribute('href')).toBe(location.prepareExternalUrl(fixture.componentInstance.referenceUrl(
      fixture.componentInstance.references!.items[1]
    )));
    const router = TestBed.inject(Router);
    spyOn(router, 'navigateByUrl').and.callFake(async url => {
      const tree = router.parseUrl(String(url));
      queryParams.next(tree.queryParams);
      return true;
    });

    links[1].click();
    await fixture.whenStable();
    await new Promise(resolve => setTimeout(resolve, 100));
    const fields = root.querySelectorAll<HTMLInputElement>('input[name^="fieldLexical"]');
    expect(document.activeElement).toBe(fields[1]);
    expect(fields[1].classList.contains('referenceFocus')).toBeTrue();
    fields[1].blur();
    expect(fields[1].classList.contains('referenceFocus')).toBeFalse();
    expect(root.querySelector('.referencePopover')).toBeNull();
  });

  it('drags the popover by its header without dragging when the close button is pressed', async () => {
    const fixture = TestBed.createComponent(TranslationEditorComponent);
    fixture.detectChanges(false);
    await fixture.whenStable();
    fixture.componentInstance.showReferences({ source: 'hebrew', book, language: 'hebrew', term: 'אב' });
    fixture.detectChanges(false);
    const root: HTMLElement = fixture.nativeElement;
    const panel = root.querySelector<HTMLElement>('.referencePopover')!;
    const header = panel.querySelector<HTMLElement>('header')!;
    const close = header.querySelector<HTMLButtonElement>('button')!;
    const initial = panel.getBoundingClientRect();
    close.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, pointerId: 1, button: 0 }));
    document.dispatchEvent(new PointerEvent('pointermove', { bubbles: true, pointerId: 1, clientX: 50, clientY: 50 }));
    await fixture.whenStable();
    expect(panel.style.left).toBe('');
    header.dispatchEvent(new PointerEvent('pointerdown', {
      bubbles: true, pointerId: 2, button: 0, clientX: initial.left + 10, clientY: initial.top + 10
    }));
    document.dispatchEvent(new PointerEvent('pointermove', {
      bubbles: true, pointerId: 2, clientX: 30, clientY: 40
    }));
    await fixture.whenStable();
    expect(panel.style.left).toBe('20px');
    expect(panel.style.top).toBe('30px');
    document.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, pointerId: 2 }));
    document.dispatchEvent(new PointerEvent('pointermove', { bubbles: true, pointerId: 2, clientX: 100, clientY: 100 }));
    await fixture.whenStable();
    expect(panel.style.left).toBe('20px');
    close.click();
    await fixture.whenStable();
    expect(root.querySelector('.referencePopover')).toBeNull();
  });

  it('saves before navigating to another chapter and retains reference query parameters', async () => {
    const fixture = TestBed.createComponent(TranslationEditorComponent);
    fixture.detectChanges(false);
    await fixture.whenStable();
    const component = fixture.componentInstance;
    component.showReferences({ source: 'hebrew', book, language: 'hebrew', term: 'אָב' });
    fixture.detectChanges(false);
    const save = spyOn(TestBed.inject(SystemService), 'saveCurrentPageImmediately').and.resolveTo();
    const router = TestBed.inject(Router);
    const navigate = spyOn(router, 'navigateByUrl').and.resolveTo(true);
    const link = fixture.nativeElement.querySelectorAll('.referencePopover a')[2] as HTMLAnchorElement;
    link.click();
    await fixture.whenStable();
    expect(save).toHaveBeenCalledBefore(navigate);
    const target = router.parseUrl(String(navigate.calls.mostRecent().args[0]));
    expect(target.queryParams['verse']).toBe('3');
    expect(target.queryParams['referenceTerm']).toBe('אב');
    expect(target.queryParams['referenceSource']).toBe('hebrew');
  });

  it('opens a direct reference query and expands a collapsed verse before focusing', async () => {
    const fixture = TestBed.createComponent(TranslationEditorComponent);
    fixture.detectChanges(false);
    await fixture.whenStable();
    const root: HTMLElement = fixture.nativeElement;
    const fieldset = root.querySelector<HTMLElement>('fieldset.fieldsetMinifiable')!;
    fieldset.querySelector<HTMLButtonElement>(':scope > button')!.click();
    await fixture.whenStable();
    expect(fieldset.classList.contains('minified')).toBeTrue();
    queryParams.next({
      verse: '1', referenceSource: 'hebrew', referenceChapter: '1', referenceVerse: '1',
      referenceOffset: '2', referenceTerm: 'אב'
    });
    fixture.changeDetectorRef.markForCheck();
    fixture.detectChanges(false);
    await fixture.whenStable();
    await new Promise(resolve => setTimeout(resolve, 100));
    const fields = root.querySelectorAll<HTMLInputElement>('input[name^="fieldLexical"]');
    expect(fieldset.classList.contains('minified')).toBeFalse();
    expect(document.activeElement).toBe(fields[1]);
    expect(fields[1].classList.contains('referenceFocus')).toBeTrue();
  });

  it('focuses the matching field after changing chapters', async () => {
    const fixture = TestBed.createComponent(TranslationEditorComponent);
    spyOnProperty(fixture.componentInstance, 'pendingLexicalFieldCount').and.returnValue(0);
    spyOnProperty(fixture.componentInstance, 'focusedLexicalFieldNumber').and.returnValue(0);
    fixture.detectChanges(false);
    await fixture.whenStable();
    fixture.componentInstance.showReferences({ source: 'hebrew', book, language: 'hebrew', term: 'אב' });
    fixture.detectChanges(false);
    spyOn(TestBed.inject(SystemService), 'saveCurrentPageImmediately').and.resolveTo();
    const router = TestBed.inject(Router);
    spyOn(router, 'navigateByUrl').and.callFake(async url => {
      const target = router.parseUrl(String(url));
      route.snapshot.paramMap = convertToParamMap({ book: 'GEN', chapter: '2' });
      queryParams.next(target.queryParams);
      params.next({ book: 'GEN', chapter: '2' });
      return true;
    });
    (fixture.nativeElement.querySelectorAll('.referencePopover a')[2] as HTMLAnchorElement).click();
    await fixture.whenStable();
    await new Promise(resolve => setTimeout(resolve, 100));
    const field = fixture.nativeElement.querySelector('input[name^="fieldLexical"]') as HTMLInputElement;
    expect(field.placeholder).toBe('אֲב');
    expect(document.activeElement).toBe(field);
    expect(field.classList.contains('referenceFocus')).toBeTrue();
  });
});
