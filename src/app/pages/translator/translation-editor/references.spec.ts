import { Project } from '@domain/project-model';
import { ProjectData } from '@domain/project-data-model';
import { SourceBook } from '@domain/source-book-model';
import { getProjectLanguageFn } from '@shared/language-metadata/get-project-language-fn';
import { findReferenceField, findReferences, mapReferenceDestinations } from './references';

describe('book references', () => {
  const project: Project = {
    name: 'Test', path: '/test', target: { language: 'portuguese' },
    normalization: { hebrew: ['demassoretify'] },
    structures: [{
      source: 'origin', metadataTarget: 'origin-metadata',
      interlinear: [{ source: 'hebrew', metadataTarget: 'hebrew-metadata', interlinearTarget: 'link-interlinear' }]
    }]
  };
  const normalize = getProjectLanguageFn(project, 'hebrew').normalizeFn!;
  const book: SourceBook = { chapters: [
    { chapter: 2, verses: [{ verse: 3, text: 'אָב אָב' }, { verse: 4, text: 'אָבָב' }] },
    { chapter: 4, verses: [{ verse: 1, text: 'אֲב' }] }
  ] };

  it('counts each overlapping occurrence across the selected book after project normalization', () => {
    expect(findReferences(book, 'אֲב', normalize).map(item => [item.chapter, item.verse, item.offset]))
      .toEqual([[2, 3, 0], [2, 3, 2], [2, 4, 0], [4, 1, 0]]);
    expect(findReferences(book, 'בָ', text => text).length).toBe(1);
    expect(findReferences(book, 'ָ', normalize)).toEqual([]);
    expect(findReferences({ chapters: [{ chapter: 1, verses: [{ verse: 1, text: 'aaa' }] }] },
      'aa', text => text).map(item => item.offset)).toEqual([0, 1]);
  });

  it('preserves original spelling and diacritics around each highlighted occurrence', () => {
    const references = findReferences(book, 'אב', normalize);
    expect(references.slice(0, 2).map(item => [item.before, item.match, item.after]))
      .toEqual([['', 'אָב', ' אָב'], ['אָב ', 'אָב', '']]);
    const unnormalized = findReferences(book, 'אָב', text => text);
    expect(unnormalized[0].match).toBe('אָב');
    const phrase = findReferences(book, 'אב אב', normalize)[0];
    expect(phrase.match).toBe('אָב אָב');
  });

  it('maps interlinear verses back to the editor and identifies unmapped references', () => {
    const origin: SourceBook = { chapters: [{ chapter: 1, verses: [{ verse: 7, text: 'origin' }] }] };
    const data: ProjectData = {
      'link-interlinear': { origin: { chapters: [{
        origin: 1, chapter: 2, verses: [{ originVerse: 7, chapter: 2, verse: 3, words: [] }]
      }] } }
    };
    const references = findReferences(book, 'אב', normalize);
    mapReferenceDestinations(references, 'hebrew', project, data, { origin, hebrew: book });
    expect(references[0].destination).toEqual({ chapter: 1, verse: 7 });
    expect(references[1].destination).toEqual({ chapter: 1, verse: 7 });
    expect(references[2].destination).toBeUndefined();
  });

  it('selects the correct repeated lexical field and ignores nested sources', () => {
    const root = document.createElement('div');
    root.innerHTML = `<app-scripture-metadata-component data-reference-source="hebrew"
      data-reference-chapter="2" data-reference-verse="3">
      <input name="fieldLexical0" placeholder="אָב">
      <input name="fieldLexical1" placeholder="אָב">
      <app-scripture-metadata-component data-reference-source="other">
        <input name="fieldLexical2" placeholder="אָב">
      </app-scripture-metadata-component>
    </app-scripture-metadata-component>`;
    const fields = root.querySelectorAll<HTMLInputElement>('input');
    expect(findReferenceField(root, 'hebrew', 2, 3, 2, 2, 'אָב אָב', normalize)).toBe(fields[1]);
    expect(findReferenceField(root, 'other', 2, 3, 0, 2, 'אָב אָב', normalize)).toBeNull();
  });
});
