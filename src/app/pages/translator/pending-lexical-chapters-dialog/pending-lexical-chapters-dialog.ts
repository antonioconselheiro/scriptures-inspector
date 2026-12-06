import { Component } from '@angular/core';
import { ModalableDirective } from '@belomonte/async-modal-ngx';
import { Codex } from '@domain/codex-model';
import { CurrentChapter } from '@domain/current-chapter-model';
import { LanguageUnionType } from '@domain/language-union-type';
import { ProjectData } from '@domain/project-data-model';
import { Project } from '@domain/project-model';
import { SourceBook } from '@domain/source-book-model';
import { getProjectLanguageFn } from '@shared/language-metadata/get-project-language-fn';
import { getBookTargetAssociationsFn } from '@shared/project/get-book-targets-fn';
import { Subject } from 'rxjs';
import { PendingLexicalService } from '../translation-editor/shared/project/pending-lexical-service';

interface DialogData {
  title: string;
  project: Project;
  current: CurrentChapter;
  codices: Record<string, Codex<LanguageUnionType>>;
  sources: Record<string, SourceBook | undefined>;
  targets: ProjectData;
}

@Component({
  selector: 'app-pending-lexical-chapters-dialog',
  templateUrl: './pending-lexical-chapters-dialog.html',
  styleUrl: './pending-lexical-chapters-dialog.scss'
})
export class PendingLexicalChaptersDialog extends ModalableDirective<DialogData, void> {
  override response = new Subject<void>();
  reports: Array<{
    source: string;
    target: string;
    chapters: Array<{ chapter: number; pending: number }>;
  }> = [];
  error = '';

  constructor(private pendingLexicalService: PendingLexicalService) {
    super();
  }

  override onInjectData(data: DialogData): void {
    this.reports = [];
    this.error = '';
    try {
      const seen = new Set<string>();
      for (const association of getBookTargetAssociationsFn(data.project.structures, 'metadata')) {
        const source = association.sources[0];
        const codex = data.codices[source];
        if (!codex?.books) throw new Error(`Missing book configuration for source "${source}"`);
        if (!Object.hasOwn(codex.books, data.current.book)) continue;
        const key = JSON.stringify([source, association.target]);
        if (seen.has(key)) continue;
        seen.add(key);
        const sourceBook = data.sources[source];
        const metadata = data.targets[association.target];
        if (!sourceBook || !metadata) throw new Error(`Book data not loaded for source "${source}" and target "${association.target}"`);
        this.reports.push({
          source,
          target: association.target,
          chapters: this.pendingLexicalService
            .countByChapter(sourceBook, metadata, getProjectLanguageFn(data.project, codex.language))
            .filter(chapter => chapter.chapter !== data.current.chapter)
        });
      }
    } catch (error) {
      console.error('Unable to count pending lexicals:', error);
      this.reports = [];
      this.error = error instanceof Error ? error.message : String(error);
    }
  }
}
