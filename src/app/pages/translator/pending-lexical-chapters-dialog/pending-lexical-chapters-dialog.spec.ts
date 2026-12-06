import { TestBed } from '@angular/core/testing';
import { Project } from '@domain/project-model';
import { PendingLexicalChaptersDialog } from './pending-lexical-chapters-dialog';
import { PendingLexicalService } from '../translation-editor/shared/project/pending-lexical-service';

describe('PendingLexicalChaptersDialog', () => {
  const project: Project = {
    name: 'Test',
    path: '',
    target: { language: 'english', books: { GEN: { name: 'Genesis' } } },
    structures: [
      {
        source: 'one', metadataTarget: 'one-metadata',
        interlinear: [{ source: 'two', metadataTarget: 'two-metadata', interlinearTarget: 'one-two-interlinear' }]
      }
    ]
  };
  const metadata = {
    chapters: [],
    patterns: { prefix: ['un'], suffix: [], lexeme: [] },
    lexical: { un: { value: 'not' }, known: { value: 'known' }, blank: { value: '  ' } }
  };
  const source = {
    chapters: [
      { chapter: 1, verses: [{ verse: 1, text: 'unknown' }] },
      { chapter: 2, verses: [{ verse: 1, text: 'unblank unblank' }] },
      { chapter: 4, verses: [] }
    ]
  };
  const data = {
    title: 'Pending',
    project,
    current: { book: 'GEN', chapter: 1 },
    codices: {
      one: { name: 'One', language: 'latim' as const, books: { GEN: { name: 'Genesis' } } },
      two: { name: 'Two', language: 'latim' as const, books: { GEN: { name: 'Genesis' } } }
    },
    sources: { one: source, two: source },
    targets: { 'one-metadata': metadata, 'two-metadata': metadata }
  };

  it('counts each source independently, excludes the current chapter, and renders zero counts', () => {
    const fixture = TestBed.createComponent(PendingLexicalChaptersDialog);
    fixture.componentInstance.onInjectData(data);
    fixture.detectChanges();
    expect(fixture.componentInstance.reports.map(report => report.chapters)).toEqual([
      [{ chapter: 2, pending: 2 }, { chapter: 4, pending: 0 }],
      [{ chapter: 2, pending: 2 }, { chapter: 4, pending: 0 }]
    ]);
    expect(fixture.nativeElement.querySelectorAll('tbody tr').length).toBe(4);
    expect(fixture.nativeElement.textContent).toContain('one-metadata');
    expect(fixture.nativeElement.textContent).toContain('two-metadata');
  });

  it('uses current in-memory lexical values when opened again', () => {
    const service = TestBed.inject(PendingLexicalService);
    const dialog = new PendingLexicalChaptersDialog(service);
    const changed = { ...metadata, lexical: { ...metadata.lexical, blank: { value: 'filled' } } };
    dialog.onInjectData({ ...data, targets: { ...data.targets, 'one-metadata': changed } });
    expect(dialog.reports[0].chapters[0].pending).toBe(0);
    expect(dialog.reports[1].chapters[0].pending).toBe(2);
  });

  it('reports missing book data instead of presenting incomplete counts', () => {
    spyOn(console, 'error');
    const fixture = TestBed.createComponent(PendingLexicalChaptersDialog);
    fixture.componentInstance.onInjectData({ ...data, sources: { one: source, two: undefined } });
    fixture.detectChanges();
    expect(fixture.componentInstance.reports).toEqual([]);
    expect(fixture.nativeElement.querySelector('[role="alert"]').textContent).toContain('two');
  });

  it('only reports sources configured for the current book', () => {
    const dialog = new PendingLexicalChaptersDialog(TestBed.inject(PendingLexicalService));
    dialog.onInjectData({ ...data, codices: { ...data.codices, two: { ...data.codices.two, books: {} } } });
    expect(dialog.reports.map(report => report.source)).toEqual(['one']);
  });
});
