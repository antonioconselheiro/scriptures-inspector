import { FormBuilder } from '@angular/forms';
import { TestBed } from '@angular/core/testing';
import { PatternsSerialized } from '@domain/patterns-serialized-model';
import { languageMetadataRecord } from '@shared/language-metadata/language-metadata-record';
import { PatternsService } from '../patterns-service';
import { PatternsDialog } from './patterns-dialog';
import { SegmentationChanges } from '../translation-editor/shared/segmentation-changes';
import { TransliterationPipe } from '../transliteration-pipe';
import { getProjectLanguageFn } from '@shared/language-metadata/get-project-language-fn';
import { Project } from '@domain/project-model';

describe('PatternsDialog', () => {
  it('starts with Type and Prefix first and does not offer insertion sorting', async () => {
    const fixture = TestBed.createComponent(PatternsDialog);
    const dialog = fixture.componentInstance;
    dialog.language = 'greek';
    dialog.languageMetadata = languageMetadataRecord.greek;
    dialog.patterns = {
      prefix: ['un'], suffix: ['ing'], lexeme: ['run'],
      distinct: { word: { redo: { prefix: 're' } } }
    };
    dialog.ngOnChanges();
    fixture.detectChanges();
    await fixture.whenStable();

    const sortBy = fixture.nativeElement.querySelector('[aria-label="Sort patterns by"]') as HTMLSelectElement;
    const sortOrder = fixture.nativeElement.querySelector('[aria-label="Pattern sort order"]') as HTMLSelectElement;
    expect(sortBy.value).toBe('type');
    expect(sortOrder.value).toBe('prefix-first');
    expect(Array.from(sortBy.options, option => option.value)).toEqual(['type', 'pattern']);
    expect(Array.from(sortOrder.options, option => option.value)).toEqual([
      'prefix-first', 'suffix-first', 'lexeme-first'
    ]);
    expect(dialog.sortedPatterns.map(item => item.type)).toEqual(['prefix', 'prefix', 'suffix', 'lexeme']);

    dialog.onSortByChange('pattern');
    expect(dialog.sortOrder).toBe('alphabetical-asc');
    dialog.onSortByChange('type');
    expect(dialog.sortOrder).toBe('prefix-first');
    expect(dialog.sortedPatterns.map(item => item.type)).toEqual(['prefix', 'prefix', 'suffix', 'lexeme']);
  });

  it('filters Pattern and Only in context with ordered characters and respects project normalization', async () => {
    const fixture = TestBed.createComponent(PatternsDialog);
    const dialog = fixture.componentInstance;
    dialog.language = 'hebrew';
    dialog.languageMetadata = getProjectLanguageFn({ normalization: { hebrew: ['demassoretify'] } } as Project, 'hebrew');
    dialog.patterns = {
      prefix: ['(d)o(s)', 'למינהו'], suffix: [], lexeme: [],
      distinct: { word: { '(d)o(s)': { suffix: 's' } } }
    };
    dialog.ngOnChanges();
    fixture.detectChanges();
    await fixture.whenStable();
    const rows = Array.from(fixture.nativeElement.querySelectorAll('tbody tr')).slice(1) as HTMLTableRowElement[];
    const search = fixture.nativeElement.querySelector('input[type="search"]') as HTMLInputElement;
    const normalize = fixture.nativeElement.querySelector('.searchControl button') as HTMLButtonElement;
    const setSearch = (value: string): void => {
      search.value = value;
      search.dispatchEvent(new Event('input'));
      fixture.detectChanges();
    };
    setSearch('DO');
    expect(rows.map(row => row.style.display)).toEqual(['', 'none', '']);
    setSearch('od');
    expect(rows.every(row => row.style.display === 'none')).toBeTrue();
    setSearch('לְמִינֵ֔הוּ');
    expect(rows.every(row => row.style.display === 'none')).toBeTrue();
    normalize.click();
    fixture.detectChanges();
    await fixture.whenStable();
    expect(dialog.search).toBe('למינהו');
    expect(search.value).toBe('למינהו');
    expect(rows.map(row => row.style.display)).toEqual(['none', '', 'none']);

    dialog.languageMetadata = getProjectLanguageFn({} as Project, 'hebrew');
    setSearch('לְמִינֵ֔הוּ');
    normalize.click();
    fixture.detectChanges();
    await fixture.whenStable();
    expect(search.value).toBe('לְמִינֵ֔הוּ');
    setSearch('');
    expect(rows.every(row => row.style.display !== 'none')).toBeTrue();
    expect(dialog.patterns.prefix).toEqual(['(d)o(s)', 'למינהו']);
  });

  it('shows centralized transliterations immediately after the pattern and context', () => {
    const fixture = TestBed.createComponent(PatternsDialog);
    const dialog = fixture.componentInstance;
    dialog.language = 'greek';
    dialog.languageMetadata = { ...languageMetadataRecord.greek, transliteration: () => 'incorrect' };
    dialog.patterns = {
      prefix: ['λογ'], suffix: [], lexeme: [],
      distinct: { word: { λογος: { suffix: 'ος' } } }
    };
    dialog.ngOnChanges();
    fixture.detectChanges();

    const headers = Array.from(fixture.nativeElement.querySelectorAll('thead th')) as HTMLTableCellElement[];
    expect(headers.map(header => header.textContent?.trim())).toEqual([
      'Type', 'Pattern', 'Transliteration', 'Only in context', 'Transliteration', ''
    ]);
    expect((fixture.nativeElement.querySelector('tbody th') as HTMLTableCellElement).colSpan).toBe(6);
    const rows = fixture.nativeElement.querySelectorAll('tbody tr') as NodeListOf<HTMLTableRowElement>;
    const pipe = new TransliterationPipe();
    expect(rows[1].cells[2].textContent?.trim()).toBe(pipe.transform('λογ', 'greek'));
    expect(rows[1].cells[3].textContent?.trim()).toBe('—');
    expect(rows[1].cells[4].textContent?.trim()).toBe('—');
    expect(rows[1].cells[4].classList.contains('emptyContext')).toBeTrue();
    expect(rows[2].cells[2].textContent?.trim()).toBe(pipe.transform('ος', 'greek'));
    expect(rows[2].cells[3].textContent).toContain('(whole word)');
    expect(rows[2].cells[4].textContent?.trim()).toBe(pipe.transform('λογος', 'greek'));

    fixture.componentRef.setInput('language', 'samaritan');
    fixture.componentRef.setInput('languageMetadata', languageMetadataRecord.samaritan);
    fixture.detectChanges();
    expect(rows[2].cells[2].textContent?.trim()).toBe(pipe.transform('ος', 'samaritan'));
    expect(rows[2].cells[4].textContent?.trim()).toBe(pipe.transform('λογος', 'samaritan'));
  });

  it('uses the Hebrew pipe output for both pattern and context', () => {
    const fixture = TestBed.createComponent(PatternsDialog);
    fixture.componentInstance.language = 'hebrew';
    fixture.componentInstance.languageMetadata = languageMetadataRecord.hebrew;
    fixture.componentInstance.patterns = {
      prefix: [], suffix: [], lexeme: [],
      distinct: { word: { 'בְּרֵאשִׁית': { prefix: 'בְּ' } } }
    };
    fixture.componentInstance.ngOnChanges();
    fixture.detectChanges();
    const cells = (fixture.nativeElement.querySelectorAll('tbody tr')[1] as HTMLTableRowElement).cells;
    const pipe = new TransliterationPipe();
    expect(cells[2].textContent?.trim()).toBe(pipe.transform('בְּ', 'hebrew'));
    expect(cells[4].textContent?.trim()).toBe(pipe.transform('בְּרֵאשִׁית', 'hebrew'));
  });

  it('should populate the table patterns when its inputs change', () => {
    const dialog = new PatternsDialog(new FormBuilder(), new PatternsService(new SegmentationChanges()));
    dialog.patterns = {
      prefix: ['un'],
      suffix: ['ing'],
      lexeme: ['run']
    } satisfies PatternsSerialized;

    dialog.ngOnChanges();

    expect(dialog.sortedPatterns).toEqual([
      { type: 'prefix', pattern: 'un', index: 0 },
      { type: 'suffix', pattern: 'ing', index: 0 },
      { type: 'lexeme', pattern: 'run', index: 0 }
    ]);
  });

  it('should list and remove distinct segment definitions', () => {
    const confirmation = spyOn(window, 'confirm').and.returnValue(false);
    const dialog = new PatternsDialog(new FormBuilder(), new PatternsService(new SegmentationChanges()));
    dialog.patterns = {
      distinct: { segment: { careful: { suffix: 'ful' } } },
      prefix: [],
      suffix: [],
      lexeme: []
    };

    dialog.ngOnChanges();

    expect(dialog.sortedPatterns).toEqual([
      {
        type: 'suffix',
        pattern: 'ful',
        index: 0,
        onlyInContext: 'careful'
      }
    ]);
    dialog.sortBy = 'type';
    dialog.sortOrder = 'suffix-first';
    dialog.sortPatterns();
    expect(dialog.sortedPatterns[0].type).toBe('suffix');
    dialog.deletePattern(dialog.sortedPatterns[0]);
    expect(confirmation).toHaveBeenCalledWith('Delete the suffix pattern "ful" in the context "careful"?');
    expect(dialog.patterns.distinct).toEqual({ segment: { careful: { suffix: 'ful' } } });
    expect(dialog.sortedPatterns.length).toBe(1);
    confirmation.and.returnValue(true);
    dialog.deletePattern(dialog.sortedPatterns[0]);
    expect(dialog.patterns.distinct).toEqual({});
  });

  it('only removes a regular pattern after confirmation', () => {
    const confirmation = spyOn(window, 'confirm').and.returnValue(false);
    const dialog = new PatternsDialog(new FormBuilder(), new PatternsService(new SegmentationChanges()));
    dialog.patterns = { prefix: ['un', 're'], suffix: [], lexeme: [] };
    dialog.ngOnChanges();
    dialog.deletePattern(dialog.sortedPatterns[0]);
    expect(confirmation).toHaveBeenCalledWith('Delete the prefix pattern "un"?');
    expect(dialog.patterns.prefix).toEqual(['un', 're']);
    confirmation.and.returnValue(true);
    dialog.deletePattern(dialog.sortedPatterns[0]);
    expect(dialog.patterns.prefix).toEqual(['re']);
  });

  it('lists and deletes whole-word rules without deleting segment rules', () => {
    spyOn(window, 'confirm').and.returnValue(true);
    const dialog = new PatternsDialog(new FormBuilder(), new PatternsService(new SegmentationChanges()));
    dialog.patterns = {
      distinct: { segment: { careful: { suffix: 'ful' } }, word: { careful: { suffix: 'ful' } } },
      prefix: [], suffix: [], lexeme: []
    };
    dialog.ngOnChanges();
    expect(dialog.sortedPatterns.length).toBe(2);
    const wordRule = dialog.sortedPatterns.find(item => item.contextScope === 'word');
    expect(wordRule).toBeDefined();
    if (!wordRule) return;
    dialog.deletePattern(wordRule);
    expect(dialog.patterns.distinct?.word).toBeUndefined();
    expect(dialog.patterns.distinct?.segment).toEqual({ careful: { suffix: 'ful' } });
  });

  it('lists word rules once even when there are no segment rules', () => {
    const dialog = new PatternsDialog(new FormBuilder(), new PatternsService(new SegmentationChanges()));
    dialog.patterns = { distinct: { word: { careful: { suffix: 'ful' } } }, prefix: [], suffix: [], lexeme: [] };
    dialog.ngOnChanges();
    expect(dialog.sortedPatterns.length).toBe(1);
    expect(dialog.sortedPatterns[0].contextScope).toBe('word');
  });
});
