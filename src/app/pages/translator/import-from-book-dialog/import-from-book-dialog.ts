import { Component, HostListener } from '@angular/core';
import { FormBuilder, FormGroup, FormsModule, ReactiveFormsModule, Validators } from '@angular/forms';
import { ModalableDirective } from '@belomonte/async-modal-ngx';
import { BookMetadataAttributes } from '@domain/book-metadata-attributes-model';
import { Book } from '@domain/book-model';
import { KeyMetadata } from '@domain/key-metadata-type';
import { KeyTranslation } from '@domain/key-translation-type';
import { ProjectData } from '@domain/project-data-model';
import { Project } from '@domain/project-model';
import { TargetMetadataDetail } from '@domain/target-metadata-detail-model';
import { targetsLoaderFn } from '@shared/project/targets-loader-fn';
import { Subject } from 'rxjs';
import { SegmentationChanges } from '../translation-editor/shared/segmentation-changes';
import { importBookMetadata, importBookVariations } from '../translation-editor/shared/project/import-book-config';

@Component({
  selector: 'app-import-from-book-dialog',
  imports: [
    FormsModule,
    ReactiveFormsModule
  ],
  templateUrl: './import-from-book-dialog.html',
  styleUrl: './import-from-book-dialog.scss',
})
export class ImportFromBookDialog extends ModalableDirective<{
  title: string,
  targetMetadataDetails: TargetMetadataDetail[],
  project: Project,
  projectData: ProjectData,
  book: string,
  save: () => Promise<void>
}, void> {

  book!: string;
  project!: Project;
  projectData!: ProjectData;
  targetMetadataDetails!: TargetMetadataDetail[];
  save!: () => Promise<void>;

  form!: FormGroup<any>;
  bookSearch = '';
  bookOptionsVisible = false;
  activeBookIndex = -1;

  override response = new Subject<void>();

  constructor(
    fb: FormBuilder,
    private segmentationChanges: SegmentationChanges
  ) {
    super();
    this.form = fb.group({
      selectedBook: ['', [Validators.required]],
      override: [false],
      variations: [true]
    });
  }

  override onInjectData(data: {
    title: string,
    targetMetadataDetails: TargetMetadataDetail[],
    project: Project,
    projectData: ProjectData,
    book: string,
    save: () => Promise<void>
  }): void {
    this.book = data.book;
    this.project = data.project;
    this.projectData = data.projectData;
    this.targetMetadataDetails = data.targetMetadataDetails;
    this.save = data.save;
  }

  listBookNames(): Array<{ key: string, name: string }> {
    const books = this.project.target.books || {};
    return Object.keys(books).map(book => {
      return {
        key: book,
        name: books[book].name
      };
    });
  }

  get filteredBookNames(): Array<{ key: string, name: string }> {
    const query = this.normalizeBookSearch(this.bookSearch);
    return this.listBookNames().filter(book => {
      if (!query) {
        return true;
      }

      const candidate = this.normalizeBookSearch(book.name);
      let queryIndex = 0;
      for (const character of candidate) {
        if (character === query[queryIndex] && ++queryIndex === query.length) {
          return true;
        }
      }
      return false;
    });
  }

  get selectedBookName(): string {
    const selectedBook = this.form.get('selectedBook')?.value;
    return this.listBookNames().find(book => book.key === selectedBook)?.name ?? '';
  }

  @HostListener('document:click', ['$event'])
  closeBookOptionsOutside(event: MouseEvent): void {
    const target = event.target;
    if (!(target instanceof Element) || !target.closest('.bookPicker')) {
      this.bookOptionsVisible = false;
      this.activeBookIndex = -1;
    }
  }

  showBookOptions(): void {
    this.bookOptionsVisible = true;
    this.activeBookIndex = -1;
  }

  onBookSearchChange(): void {
    this.activeBookIndex = -1;
    this.bookOptionsVisible = true;
    if (this.bookSearch) {
      this.form.get('selectedBook')?.setValue('');
    }
  }

  selectBook(key: string): void {
    this.form.get('selectedBook')?.setValue(key);
    this.form.get('selectedBook')?.markAsTouched();
    this.bookSearch = '';
    this.bookOptionsVisible = false;
    this.activeBookIndex = -1;
  }

  handleBookKeydown(event: KeyboardEvent): void {
    const options = this.filteredBookNames;
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      this.bookOptionsVisible = true;
      if (!options.length) {
        this.activeBookIndex = -1;
        return;
      }
      const direction = event.key === 'ArrowDown' ? 1 : -1;
      this.activeBookIndex = (this.activeBookIndex + direction + options.length) % options.length;
    } else if (event.key === 'Enter' && this.bookOptionsVisible) {
      event.preventDefault();
      const activeBook = options[this.activeBookIndex];
      if (activeBook) {
        this.selectBook(activeBook.key);
      }
    } else if (event.key === 'Escape') {
      this.bookOptionsVisible = false;
      this.activeBookIndex = -1;
    }
  }

  async onImportFromBookSubmit(): Promise<void> {
    if (this.form.valid) {
      const { selectedBook, override, variations } = this.form.value;
      const selectedBookName = this.listBookNames().find(book => book.key === selectedBook)?.name ?? selectedBook;

      if (confirm(`Are you sure you want to import ${override ? 'and override ' : ''}patterns and lexicals${variations ? ', and merge variations and suggestions,' : ''} from "${selectedBookName}"?`)) {
        try {
          const projectData = await targetsLoaderFn(selectedBook);
          this.joinProjectData(projectData, variations, override);
          await this.save();
          alert('Book configurations imported and saved.');
        } catch (e) {
          alert('Unable to import and save book configurations. Check the console for details.');
          console.error(e);
        }
      }

      this.form.reset({ selectedBook: '', override: false, variations: true });
      this.bookSearch = '';
    } else {
      this.form.markAllAsTouched();
    }
  }

  private normalizeBookSearch(value: string): string {
    return value.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLocaleLowerCase();
  }

  private joinProjectData(projectData: ProjectData, variations: boolean, override: boolean): void {
    Object.keys(projectData).forEach(target => {
      if (this.isMetadataKey(target)) {
        const importFromBook = projectData[target];
        const toBook = this.projectData[target];
        if (toBook && importFromBook && this.hasConfigs(toBook) && this.hasConfigs(importFromBook)) {
          this.importConfigs(toBook, importFromBook, override);
        }
      } else if (variations && this.isTranslationKey(target)) {
        const importFromBook = projectData[target];
        const toBook = this.projectData[target];
        if (toBook && importFromBook) {
          importBookVariations(toBook, importFromBook);
        }
      }
    });
  }

  private isMetadataKey(key: string): key is KeyMetadata {
    return /\-metadata$/.test(key);
  }

  private isTranslationKey(key: string): key is KeyTranslation {
    return /\-translation$/.test(key);
  }

  private hasConfigs(book: Book<object, object>): book is Book<BookMetadataAttributes> {
    return 'lexical' in book && 'patterns' in book;
  }

  private importConfigs(toBook: Book<BookMetadataAttributes>, importFromBook: Book<BookMetadataAttributes>, override: boolean) {
    importBookMetadata(toBook, importFromBook, override);
    this.segmentationChanges.lexicalChanged(toBook.lexical);
    this.segmentationChanges.patternsChanged();
  }
}
