import { FormBuilder } from '@angular/forms';
import { Book } from '@domain/book-model';
import { BookMetadataAttributes } from '@domain/book-metadata-attributes-model';
import { ImportFromBookDialog } from './import-from-book-dialog';
import { SegmentationChanges } from '../translation-editor/shared/segmentation-changes';
import { ProjectData } from '@domain/project-data-model';
import { Project } from '@domain/project-model';

describe('ImportFromBookDialog', () => {
  it('imports distinct patterns and applies override rules per context and morpheme', () => {
    const dialog = new ImportFromBookDialog(new FormBuilder(), new SegmentationChanges());
    const current: Book<BookMetadataAttributes> = {
      chapters: [],
      lexical: {},
      patterns: {
        distinct: {
          segment: { word: { prefix: 'pre', suffix: 'ing' } },
          word: { word: { suffix: 'ing' } }
        },
        prefix: [],
        suffix: [],
        lexeme: []
      }
    };
    const imported: Book<BookMetadataAttributes> = {
      chapters: [],
      lexical: {},
      patterns: {
        distinct: {
          segment: { word: { prefix: 're' }, other: { suffix: 'ed' } },
          word: { word: { prefix: 're' }, other: { suffix: 'ed' } }
        },
        prefix: [],
        suffix: [],
        lexeme: []
      }
    };
    const importConfigs = Reflect.get(dialog, 'importConfigs') as (
      destination: Book<BookMetadataAttributes>,
      source: Book<BookMetadataAttributes>,
      override: boolean
    ) => void;

    importConfigs.call(dialog, current, imported, false);
    expect(current.patterns.distinct?.segment).toEqual({
      word: { prefix: 'pre', suffix: 'ing' },
      other: { suffix: 'ed' }
    });
    expect(current.patterns.distinct?.word).toEqual({
      word: { prefix: 're', suffix: 'ing' }, other: { suffix: 'ed' }
    });

    importConfigs.call(dialog, current, imported, true);
    expect(current.patterns.distinct?.segment).toEqual({
      word: { prefix: 're' },
      other: { suffix: 'ed' }
    });
    expect(current.patterns.distinct?.word).toEqual({
      word: { prefix: 're' }, other: { suffix: 'ed' }
    });
  });

  it('imports metadata and merges independent variation suggestions without changing verses', () => {
      const dialog = new ImportFromBookDialog(new FormBuilder(), new SegmentationChanges());
      const metadata = () => ({ chapters: [], lexical: {}, patterns: { prefix: [], suffix: [], lexeme: [] } });
      const destination: ProjectData = {
        'example-metadata': metadata(),
        'example-translation': {
          chapters: [{ chapter: 1, verses: [{ verse: 1, text: 'base', metadata: [], variations: { v: { '0': { value: 'override' } } } }] }],
          variations: { v: { name: 'Destination', suggestions: [{ source: 'a', value: 'one' }] } }
        }
      };
      const source: ProjectData = {
        'example-metadata': { ...metadata(), lexical: { word: { value: 'imported' } } },
        'example-translation': {
          chapters: [],
          variations: {
            v: { name: 'Source', suggestions: [{ source: 'a', value: 'one' }, { source: 'a', value: 'two' }] },
            new: { name: 'New', suggestions: [{ source: 'b', value: 'three' }] }
          }
        }
      };
      dialog.projectData = destination;
      const join = Reflect.get(dialog, 'joinProjectData') as (data: ProjectData, variations: boolean, override: boolean) => void;
      join.call(dialog, source, true, false);
      join.call(dialog, source, true, false);
      expect(destination['example-metadata'].lexical['word'].value).toBe('imported');
      const translation = destination['example-translation'];
      expect(translation.variations['v']).toEqual({ name: 'Destination', suggestions: [
        { source: 'a', value: 'one' }, { source: 'a', value: 'two' }
      ] });
      expect(translation.chapters[0].verses[0].variations['v']['0']).toEqual({ value: 'override' });
      translation.variations['new'].suggestions![0].value = 'changed';
      expect(source['example-translation'].variations['new'].suggestions![0].value).toBe('three');

      const noVariations = structuredClone(source);
      noVariations['example-translation'].variations['other'] = { name: 'Ignored' };
      join.call(dialog, noVariations, false, false);
      expect(translation.variations['other']).toBeUndefined();
  });

  it('saves the imported translation before reporting success', async () => {
    let finishSave!: () => void;
    const save = jasmine.createSpy('save').and.returnValue(new Promise<void>(resolve => { finishSave = resolve; }));
    const dialog = new ImportFromBookDialog(new FormBuilder(), new SegmentationChanges());
    dialog.save = save;
    const project: Project = {
      name: 'Test', path: '/test', target: { language: 'portuguese', books: { EXO: { name: 'Exodus' } } },
      structures: [{ source: 'example', metadataTarget: 'example-metadata', customTranslationTarget: 'example-translation' }]
    };
    spyOn(sessionStorage, 'getItem').and.returnValue(JSON.stringify(project));
    spyOn(window, 'confirm').and.returnValue(true);
    const alertSpy = spyOn(window, 'alert');
    const originalApi = Object.getOwnPropertyDescriptor(window, 'api');
    const metadata = { chapters: [], lexical: {}, patterns: { prefix: [], suffix: [], lexeme: [] } };
    const translation = { chapters: [], variations: { v: { name: 'V', suggestions: [{ source: 'a', value: 'b' }] } } };
    Object.defineProperty(window, 'api', {
      configurable: true,
      value: { readJsonFile: async (path: string) => path.includes('-translation/') ? translation : metadata }
    });
    try {
      dialog.project = project;
      dialog.book = 'GEN';
      dialog.projectData = {
        'example-metadata': structuredClone(metadata),
        'example-translation': { chapters: [], variations: {} }
      };
      dialog.form.setValue({ selectedBook: 'EXO', override: false, variations: true });
      const importing = dialog.onImportFromBookSubmit();
      await new Promise(resolve => setTimeout(resolve, 0));
      expect(save).toHaveBeenCalled();
      expect(alertSpy).not.toHaveBeenCalled();
      finishSave();
      await importing;
      expect(dialog.projectData['example-translation'].variations['v'].suggestions).toEqual([{ source: 'a', value: 'b' }]);
      expect(alertSpy).toHaveBeenCalledWith('Book configurations imported and saved.');
      const error = new Error('save failed');
      const logged = spyOn(console, 'error');
      save.and.rejectWith(error);
      alertSpy.calls.reset();
      dialog.form.setValue({ selectedBook: 'EXO', override: false, variations: true });
      await dialog.onImportFromBookSubmit();
      expect(alertSpy).toHaveBeenCalledWith('Unable to import and save book configurations. Check the console for details.');
      expect(logged).toHaveBeenCalledWith(error);
    } finally {
      if (originalApi) Object.defineProperty(window, 'api', originalApi);
      else Reflect.deleteProperty(window, 'api');
    }
  });
});
