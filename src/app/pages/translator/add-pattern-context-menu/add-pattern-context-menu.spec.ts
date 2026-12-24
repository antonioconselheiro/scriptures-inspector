import { BookMetadataTarget } from '@domain/book-metadata-target-model';
import { CurrentChapter } from '@domain/current-chapter-model';
import { Project } from '@domain/project-model';
import { PatternsSerialized } from '@domain/patterns-serialized-model';
import { getProjectLanguageFn } from '@shared/language-metadata/get-project-language-fn';
import { SystemService } from '@shared/system/system-service';
import { PatternsService } from '../patterns-service';
import { AddPatternContextMenu } from './add-pattern-context-menu';
import { SegmentationChanges } from '../translation-editor/shared/segmentation-changes';

describe('AddPatternContextMenu', () => {
  it('adds a valid segment-specific suffix and saves the affected metadata', () => {
    const patterns: BookMetadataTarget = {
      chapters: [],
      patterns: { distinct: {}, prefix: [], suffix: [], lexeme: [] },
      lexical: {}
    };
    const current: CurrentChapter = { book: 'GEN', chapter: 3 };
    const project: Project = {
      name: 'Test',
      path: '/test',
      target: { language: 'portuguese' },
      normalization: { hebrew: ['demassoretify'] },
      structures: []
    };
    const systemService = jasmine.createSpyObj<SystemService>(
      'SystemService',
      ['triggerSaveCurrentBookMetadata', 'triggerSaveCurrentBookInterlinear']
    );
    const menu = new AddPatternContextMenu(new PatternsService(new SegmentationChanges()), systemService);
    menu.bookTarget = patterns;
    menu.current = current;
    menu.project = project;
    menu.sourceLanguage = 'hebrew';
    menu.selectedWord = 'גד';
    menu.selectedContext = { prefix: 'אבגד', suffix: 'אבגד' };

    expect(menu.canDefineDistinct('prefix')).toBeFalse();
    expect(menu.canDefineDistinct('suffix')).toBeTrue();
    menu.onAddDistinctPattern('suffix');

    expect(patterns.patterns.distinct).toEqual({
      segment: { 'אבגד': { suffix: 'גד' } }
    });
    expect(systemService.triggerSaveCurrentBookMetadata).toHaveBeenCalledOnceWith(current);
    expect(systemService.triggerSaveCurrentBookInterlinear).toHaveBeenCalledOnceWith(current);
  });

  it('defines whole-word rules independently and rejects overlapping edges', () => {
    const patterns: BookMetadataTarget = {
      chapters: [], patterns: { distinct: {}, prefix: [], suffix: [], lexeme: [] }, lexical: {}
    };
    const system = jasmine.createSpyObj<SystemService>('SystemService',
      ['triggerSaveCurrentBookMetadata', 'triggerSaveCurrentBookInterlinear']);
    const service = new PatternsService(new SegmentationChanges());
    const menu = new AddPatternContextMenu(service, system);
    menu.bookTarget = patterns;
    menu.current = { book: 'GEN', chapter: 1 };
    menu.project = {
      name: 'Test', path: '/test', target: { language: 'portuguese' },
      normalization: { hebrew: ['demassoretify'] }, structures: []
    };
    menu.sourceLanguage = 'hebrew';
    menu.selectedContext = { prefix: 'ם', suffix: 'ם' };
    menu.selectedFullWord = 'לָהֶ֜ם';
    menu.selectedWord = 'ם';
    menu.selectionAtWordEnd = true;
    expect(menu.canDefineDistinct('suffix')).toBeFalse();
    expect(menu.canDefineDistinct('suffix', 'word')).toBeTrue();
    menu.onAddDistinctPattern('suffix', 'word');
    expect(patterns.patterns.distinct).toEqual({ word: { 'להם': { suffix: 'ם' } } });
    expect(system.triggerSaveCurrentBookMetadata).toHaveBeenCalledOnceWith(menu.current);
    expect(system.triggerSaveCurrentBookInterlinear).toHaveBeenCalledOnceWith(menu.current);
    expect(() => service.addDistinctPattern(patterns.patterns, 'prefix',
      { name: 'Hebrew', label: 'hebrew' }, 'לָהֶ֜ם', 'לָהֶ֜ם', 'word'))
      .toThrowError();
  });

  it('preserves context marks when normalization is not configured', () => {
    const service = new PatternsService(new SegmentationChanges());
    const patterns = { distinct: {}, prefix: [], suffix: [], lexeme: [] };
    service.addDistinctPattern(patterns, 'suffix', { name: 'Hebrew', label: 'hebrew' }, 'לָהֶ֜ם', 'ם', 'word');
    expect(patterns.distinct).toEqual({ word: { 'לָהֶ֜ם': { suffix: 'ם' } } });
  });

  it('updates a legacy marked context using its normalized key', () => {
    const service = new PatternsService(new SegmentationChanges());
    const patterns: PatternsSerialized = {
      distinct: { segment: { 'לָהֶ֜ם': { suffix: 'ם' } } },
      prefix: [], suffix: [], lexeme: []
    };
    const project: Project = {
      name: 'Test', path: '/test', target: { language: 'portuguese' },
      normalization: { hebrew: ['demassoretify'] }, structures: []
    };
    const language = getProjectLanguageFn(project, 'hebrew');
    service.addDistinctPattern(patterns, 'prefix', language, 'לָהֶ֜ם', 'לָ');
    expect(patterns.distinct).toEqual({ segment: { 'להם': { prefix: 'ל', suffix: 'ם' } } });
  });

  it('does not overwrite conflicting legacy contexts', () => {
    const service = new PatternsService(new SegmentationChanges());
    const patterns = {
      distinct: { word: { 'לָהֶ֜ם': { prefix: 'ל' }, 'להם': { prefix: 'לה' } } },
      prefix: [], suffix: [], lexeme: []
    };
    const project: Project = {
      name: 'Test', path: '/test', target: { language: 'portuguese' },
      normalization: { hebrew: ['demassoretify'] }, structures: []
    };
    const original = JSON.stringify(patterns);
    expect(() => service.addDistinctPattern(patterns, 'suffix', getProjectLanguageFn(project, 'hebrew'),
      'לָהֶ֜ם', 'ם', 'word')).toThrowError(/Conflicting normalized distinct patterns/);
    expect(JSON.stringify(patterns)).toBe(original);
  });
});
