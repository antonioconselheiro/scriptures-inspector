import { CdkDragDrop } from '@angular/cdk/drag-drop';
import { FormBuilder } from '@angular/forms';
import { TestBed } from '@angular/core/testing';
import { BookTranslationTarget } from '@domain/book-translation-target-model';
import { TranslationVariationConfigDialog } from './translation-variation-config-dialog';

describe('TranslationVariationConfigDialog', () => {
  it('should reorder variation keys on the book', () => {
    const dialog = new TranslationVariationConfigDialog(new FormBuilder());
    dialog.book = {
      variations: {
        first: { name: 'First' },
        second: { name: 'Second' },
        third: { name: 'Third' }
      },
      chapters: []
    } satisfies BookTranslationTarget;

    dialog.drop({ previousIndex: 0, currentIndex: 2 } as CdkDragDrop<BookTranslationTarget['variations']>);

    expect(Object.keys(dialog.book.variations)).toEqual(['second', 'third', 'first']);
    expect(dialog.book.variations).toEqual({
      second: { name: 'Second' },
      third: { name: 'Third' },
      first: { name: 'First' }
    });
  });

  it('manages multiple suggestions without losing them when renaming the variation', () => {
    const dialog = new TranslationVariationConfigDialog(new FormBuilder());
    dialog.book = { variations: { v: { name: 'Variation' } }, chapters: [] };
    dialog.openSuggestions('v');
    dialog.suggestionForm.setValue({ source: 'source', value: 'one' });
    dialog.addSuggestion();
    dialog.suggestionForm.setValue({ source: 'source', value: 'two' });
    dialog.addSuggestion();
    dialog.suggestionForm.setValue({ source: 'source', value: 'two' });
    dialog.addSuggestion();
    expect(dialog.suggestionError).toContain('already exists');
    dialog.onChangeVariantName('v', 'Renamed');
    expect(dialog.suggestions).toEqual([
      { source: 'source', value: 'one' }, { source: 'source', value: 'two' }
    ]);
    const input = document.createElement('input');
    input.value = 'three';
    dialog.updateSuggestion(dialog.suggestions[0], input);
    input.value = 'two';
    dialog.updateSuggestion(dialog.suggestions[0], input);
    expect(input.value).toBe('three');
    expect(dialog.suggestionError).toContain('unique');
    dialog.deleteSuggestion(dialog.suggestions[1]);
    expect(dialog.suggestions).toEqual([{ source: 'source', value: 'three' }]);
  });

  it('switches between the variation list and its suggestions', async () => {
    await TestBed.configureTestingModule({ imports: [TranslationVariationConfigDialog] }).compileComponents();
    const fixture = TestBed.createComponent(TranslationVariationConfigDialog);
    fixture.componentInstance.book = { variations: { v: { name: 'Variation' } }, chapters: [] };
    fixture.detectChanges();
    const host: HTMLElement = fixture.nativeElement;
    const button = host.querySelector<HTMLButtonElement>('[aria-label="Suggestions for Variation"]')!;
    const row = button.closest('tr')!;
    expect(row.querySelectorAll('td').length).toBe(4);
    expect(button.closest('td')).not.toBe(row.querySelector('[aria-label="Delete variation Variation"]')!.closest('td'));
    button.click();
    fixture.detectChanges();
    expect(host.querySelector('div')?.hidden).toBeTrue();
    expect(host.querySelector('section')?.hidden).toBeFalse();
    const back = host.querySelector<HTMLButtonElement>('section button')!;
    expect(back.textContent).toContain('<');
    const fields = host.querySelector<HTMLElement>('.suggestionFields')!;
    expect(getComputedStyle(fields).flexDirection).toBe('row');
    for (const field of Array.from(fields.children)) {
      expect(getComputedStyle(field).flexDirection).toBe('column');
    }
    back.click();
    fixture.detectChanges();
    expect(host.querySelector('div')?.hidden).toBeFalse();
    expect(host.querySelector('section')?.hidden).toBeTrue();
  });

  it('limits the suggestions table height and scrolls a long list', async () => {
    await TestBed.configureTestingModule({ imports: [TranslationVariationConfigDialog] }).compileComponents();
    const fixture = TestBed.createComponent(TranslationVariationConfigDialog);
    fixture.componentInstance.book = {
      variations: { v: { name: 'Variation', suggestions: Array.from({ length: 100 }, (_, i) =>
        ({ source: `source ${i}`, value: `value ${i}` })) } },
      chapters: []
    };
    fixture.componentInstance.openSuggestions('v');
    fixture.detectChanges();

    const wrapper = fixture.nativeElement.querySelector('.suggestionsWrapper') as HTMLElement;
    expect(getComputedStyle(wrapper).overflowY).toBe('auto');
    expect(getComputedStyle(wrapper).borderTop).toBe('1px solid rgb(0, 0, 0)');
    expect(wrapper.clientHeight).toBeLessThanOrEqual(Math.ceil(window.innerHeight * 0.7));
    expect(wrapper.scrollHeight).toBeGreaterThan(wrapper.clientHeight);
    wrapper.scrollTop = wrapper.scrollHeight;
    expect(wrapper.scrollTop).toBeGreaterThan(0);
  });

  it('sorts and searches suggestions without changing their stored order or targeting the wrong row', async () => {
    await TestBed.configureTestingModule({ imports: [TranslationVariationConfigDialog] }).compileComponents();
    const fixture = TestBed.createComponent(TranslationVariationConfigDialog);
    const dialog = fixture.componentInstance;
    dialog.book = {
      variations: { v: { name: 'Variation', suggestions: [
        { source: 'zeta', value: 'alpha' },
        { source: 'beta', value: 'zulu' },
        { source: 'alpha', value: 'beta' }
      ] } }, chapters: []
    };
    dialog.openSuggestions('v');
    fixture.detectChanges();
    await fixture.whenStable();
    const host: HTMLElement = fixture.nativeElement;
    const rows = () => Array.from(host.querySelectorAll<HTMLTableRowElement>('.suggestionsWrapper tbody tr'));
    const names = () => rows().map(row => row.cells[0].textContent?.trim());
    const search = host.querySelector<HTMLInputElement>('[aria-label="Search variation suggestions"]')!;
    const sort = host.querySelector<HTMLSelectElement>('[aria-label="Sort suggestions by"]')!;
    const searchFor = (value: string) => {
      search.value = value;
      search.dispatchEvent(new Event('input'));
      fixture.detectChanges();
    };

    expect(sort.value).toBe('source');
    expect(names()).toEqual(['alpha', 'beta', 'zeta']);
    expect(dialog.suggestions.map(item => item.source)).toEqual(['zeta', 'beta', 'alpha']);
    sort.value = 'value';
    sort.dispatchEvent(new Event('change'));
    fixture.detectChanges();
    expect(names()).toEqual(['zeta', 'alpha', 'beta']);
    searchFor('zu');
    expect(names()).toEqual(['beta']);
    const input = rows()[0].querySelector('input')!;
    input.value = 'new value';
    input.dispatchEvent(new Event('change'));
    fixture.detectChanges();
    expect(dialog.suggestions.find(item => item.source === 'beta')?.value).toBe('new value');
    searchFor('zt');
    expect(names()).toEqual(['zeta']);
    rows()[0].querySelector('button')!.click();
    fixture.detectChanges();
    expect(dialog.suggestions.map(item => item.source)).toEqual(['beta', 'alpha']);
    searchFor('no match');
    expect(names()).toEqual([]);
    searchFor('');
    expect(names()).toEqual(['alpha', 'beta']);
  });

  it('searches transliterations and normalizes search with the source language', () => {
    const dialog = new TranslationVariationConfigDialog(new FormBuilder());
    dialog.book = { variations: { v: { name: 'Variation', suggestions: [
      { source: 'θεός', value: 'Teos' }, { source: 'φῶς', value: 'fotoluz' }
    ] } }, chapters: [] };
    dialog.languageSource = 'greek';
    dialog.language = { name: 'Greek', label: 'Greek', normalizeFn: value => value.replace('!', '') };
    dialog.openSuggestions('v');
    dialog.search = 'theos!';
    expect(dialog.visibleSuggestions).toEqual([]);
    dialog.normalizeSearch();
    expect(dialog.visibleSuggestions.map(item => item.source)).toEqual(['θεός']);
    dialog.search = 'flz';
    expect(dialog.visibleSuggestions.map(item => item.source)).toEqual(['φῶς']);
  });
});
