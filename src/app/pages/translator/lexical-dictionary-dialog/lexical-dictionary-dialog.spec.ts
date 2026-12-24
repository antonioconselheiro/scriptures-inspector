import { TestBed } from '@angular/core/testing';
import { ProjectDataService } from '../translation-editor/shared/project/project-data-service';
import { ProjectMetadataService } from '../translation-editor/shared/project/project-metadata-service';
import { SegmentationChanges } from '../translation-editor/shared/segmentation-changes';
import { languageMetadataRecord } from '@shared/language-metadata/language-metadata-record';
import { LexicalDictionaryDialog } from './lexical-dictionary-dialog';
import { TransliterationPipe } from '../transliteration-pipe';
import { getProjectLanguageFn } from '@shared/language-metadata/get-project-language-fn';
import { Project } from '@domain/project-model';

describe('LexicalDictionaryDialog', () => {
  it('filters separated characters in Word and Lexical and normalizes only on request', async () => {
    TestBed.configureTestingModule({
      providers: [
        { provide: ProjectDataService, useValue: {} },
        { provide: ProjectMetadataService, useValue: {} },
        { provide: SegmentationChanges, useValue: new SegmentationChanges() }
      ]
    });
    const fixture = TestBed.createComponent(LexicalDictionaryDialog);
    const dialog = fixture.componentInstance;
    dialog.languageSource = 'hebrew';
    dialog.language = getProjectLanguageFn({ normalization: { hebrew: ['demassoretify'] } } as Project, 'hebrew');
    dialog.bookMetadata = {
      chapters: [], patterns: { prefix: [], suffix: [], lexeme: [] },
      lexical: { '(d)o(s)': { value: 'first' }, second: { value: '(d)o(s)' }, למינהו: { value: 'third' } }
    };
    fixture.detectChanges();
    await fixture.whenStable();
    const rows = Array.from(fixture.nativeElement.querySelectorAll('tbody tr')) as HTMLTableRowElement[];
    const search = fixture.nativeElement.querySelector('input[type="search"]') as HTMLInputElement;
    const normalize = fixture.nativeElement.querySelector('.searchControl button') as HTMLButtonElement;
    const setSearch = (value: string): void => {
      search.value = value;
      search.dispatchEvent(new Event('input'));
      fixture.detectChanges();
    };
    setSearch('DO');
    expect(rows.map(row => row.style.display)).toEqual(['', '', 'none']);
    setSearch('לְמִינֵ֔הוּ');
    expect(rows.every(row => row.style.display === 'none')).toBeTrue();
    expect(dialog.search).toBe('לְמִינֵ֔הוּ');
    normalize.click();
    fixture.detectChanges();
    await fixture.whenStable();
    expect(dialog.search).toBe('למינהו');
    expect(search.value).toBe('למינהו');
    expect(rows.map(row => row.style.display)).toEqual(['none', 'none', '']);

    dialog.language = getProjectLanguageFn({} as Project, 'hebrew');
    setSearch('לְמִינֵ֔הוּ');
    normalize.click();
    fixture.detectChanges();
    await fixture.whenStable();
    expect(search.value).toBe('לְמִינֵ֔הוּ');
    setSearch('');
    expect(rows.every(row => row.style.display !== 'none')).toBeTrue();
    expect(dialog.bookMetadata.lexical['(d)o(s)'].value).toBe('first');
  });

  it('filters by transliteration, lexical value and word without removing table cells', () => {
    const metadataService = { updateLexical: jasmine.createSpy('updateLexical') };
    TestBed.configureTestingModule({
      providers: [
        { provide: ProjectDataService, useValue: {} },
        { provide: ProjectMetadataService, useValue: metadataService },
        { provide: SegmentationChanges, useValue: new SegmentationChanges() }
      ]
    });
    const fixture = TestBed.createComponent(LexicalDictionaryDialog);
    const dialog = fixture.componentInstance;
    dialog.language = { ...languageMetadataRecord.greek, transliteration: () => 'incorrect' };
    dialog.languageSource = 'greek';
    dialog.currentBook = { book: 'test' };
    dialog.bookMetadata = {
      chapters: [],
      patterns: { prefix: [], suffix: [], lexeme: [] },
      lexical: { λογος: { value: 'Word' }, θεος: { value: 'God' } }
    };
    fixture.detectChanges();

    const search = fixture.nativeElement.querySelector('input[type="search"]') as HTMLInputElement;
    const rows = Array.from(fixture.nativeElement.querySelectorAll('tbody tr')) as HTMLTableRowElement[];
    const cells = rows.map(row => Array.from(row.cells));
    const setSearch = (value: string): void => {
      search.value = value;
      search.dispatchEvent(new Event('input'));
      fixture.detectChanges();
    };
    expect(search.placeholder).toBe('search');
    const transliteration = new TransliterationPipe().transform('λογος', 'greek');
    expect(rows[0].cells[1].textContent?.trim()).toBe(transliteration);

    setSearch(transliteration.toUpperCase());
    expect(rows[0].style.display).not.toBe('none');
    expect(rows[1].style.display).toBe('none');
    setSearch('GOD');
    expect(rows[0].style.display).toBe('none');
    expect(rows[1].style.display).not.toBe('none');
    setSearch('λογ');
    expect(rows[0].style.display).not.toBe('none');
    expect(rows[1].style.display).toBe('none');

    setSearch('');
    expect(rows.every(row => row.style.display !== 'none')).toBeTrue();
    expect(Array.from(fixture.nativeElement.querySelectorAll('tbody tr'))).toEqual(rows);
    rows.forEach((row, index) => expect(Array.from(row.cells)).toEqual(cells[index]));

    const lexicalInput = rows[0].querySelector('input')!;
    lexicalInput.value = 'Updated';
    lexicalInput.dispatchEvent(new Event('input'));
    fixture.detectChanges();
    setSearch('updated');
    expect(rows[0].style.display).not.toBe('none');
    expect(rows[1].style.display).toBe('none');
    expect(metadataService.updateLexical).toHaveBeenCalled();
  });

  it('uses the pipe for languages without metadata transliteration', () => {
    TestBed.configureTestingModule({
      providers: [
        { provide: ProjectDataService, useValue: {} },
        { provide: ProjectMetadataService, useValue: {} },
        { provide: SegmentationChanges, useValue: new SegmentationChanges() }
      ]
    });
    const fixture = TestBed.createComponent(LexicalDictionaryDialog);
    fixture.componentInstance.language = languageMetadataRecord.samaritan;
    fixture.componentInstance.languageSource = 'samaritan';
    fixture.componentInstance.bookMetadata = {
      chapters: [], patterns: { prefix: [], suffix: [], lexeme: [] },
      lexical: { first: { value: 'one' }, λογος: { value: 'two' } }
    };
    fixture.detectChanges();
    const search = fixture.nativeElement.querySelector('input[type="search"]') as HTMLInputElement;
    const transliteration = new TransliterationPipe().transform('λογος', 'samaritan');
    search.value = transliteration;
    search.dispatchEvent(new Event('input'));
    fixture.detectChanges();
    const rows = fixture.nativeElement.querySelectorAll('tbody tr') as NodeListOf<HTMLTableRowElement>;
    expect(rows[0].style.display).toBe('none');
    expect(rows[1].style.display).not.toBe('none');
    expect(rows[1].cells.length).toBe(5);
    expect(rows[1].cells[1].textContent?.trim()).toBe(transliteration);
  });

  it('uses the Hebrew pipe output for both display and search', () => {
    TestBed.configureTestingModule({
      providers: [
        { provide: ProjectDataService, useValue: {} },
        { provide: ProjectMetadataService, useValue: {} },
        { provide: SegmentationChanges, useValue: new SegmentationChanges() }
      ]
    });
    const fixture = TestBed.createComponent(LexicalDictionaryDialog);
    fixture.componentInstance.language = { ...languageMetadataRecord.hebrew, transliteration: () => 'incorrect' };
    fixture.componentInstance.languageSource = 'hebrew';
    fixture.componentInstance.bookMetadata = {
      chapters: [], patterns: { prefix: [], suffix: [], lexeme: [] },
      lexical: { 'בְּרֵאשִׁית': { value: 'beginning' }, 'שָׁלוֹם': { value: 'peace' } }
    };
    fixture.detectChanges();

    const rows = fixture.nativeElement.querySelectorAll('tbody tr') as NodeListOf<HTMLTableRowElement>;
    const transliteration = new TransliterationPipe().transform('בְּרֵאשִׁית', 'hebrew');
    expect(rows[0].cells[1].textContent?.trim()).toBe(transliteration);
    const search = fixture.nativeElement.querySelector('input[type="search"]') as HTMLInputElement;
    search.value = transliteration;
    search.dispatchEvent(new Event('input'));
    fixture.detectChanges();
    expect(rows[0].style.display).not.toBe('none');
    expect(rows[1].style.display).toBe('none');
  });

  it('confirms the specific lexical entry before deleting and refreshing it', () => {
    const confirmation = spyOn(window, 'confirm').and.returnValue(false);
    const changes = new SegmentationChanges();
    const changed = spyOn(changes, 'lexicalChanged').and.callThrough();
    TestBed.configureTestingModule({
      providers: [
        { provide: ProjectDataService, useValue: {} },
        { provide: ProjectMetadataService, useValue: {} },
        { provide: SegmentationChanges, useValue: changes }
      ]
    });
    const fixture = TestBed.createComponent(LexicalDictionaryDialog);
    const dialog = fixture.componentInstance;
    dialog.languageSource = 'greek';
    dialog.bookMetadata = {
      chapters: [],
      patterns: { prefix: [], suffix: [], lexeme: [] },
      lexical: { first: { value: 'one', prefix: 'pre' }, second: { value: 'two' } }
    };
    fixture.detectChanges();

    const button = fixture.nativeElement.querySelector('[aria-label="Delete lexical for first"]') as HTMLButtonElement;
    button.click();
    expect(confirmation).toHaveBeenCalledWith('Delete the root lexical entry for "first"?');
    expect(dialog.bookMetadata.lexical['first'].value).toBe('one');
    expect(dialog.lexicals.length).toBe(3);
    expect(changed).not.toHaveBeenCalled();

    confirmation.and.returnValue(true);
    button.click();
    expect(dialog.bookMetadata.lexical['first'].value).toBe('pre');
    expect(dialog.bookMetadata.lexical['second'].value).toBe('two');
    expect(changed).toHaveBeenCalledOnceWith(dialog.bookMetadata.lexical);
    expect(dialog.lexicals.length).toBe(3);
  });
});
