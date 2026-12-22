import { Directive, HostListener, Input } from '@angular/core';
import { BookMetadataTarget } from '@domain/book-metadata-target-model';
import { LanguageUnionType } from '@domain/language-union-type';
import { Word } from '@domain/word-model';
import { SourceBook } from '@domain/source-book-model';
import { AddPatternContextMenu } from './add-pattern-context-menu';

@Directive({
  selector: '[appAddPatternContextMenuTrigger]'
})
export class AddPatternContextMenuTrigger {

  @Input({ alias: 'appAddPatternContextMenuTrigger', required: true })
  contextMenu!: AddPatternContextMenu;

  @Input({ required: true })
  sourceLanguage!: LanguageUnionType;

  @Input({ required: true })
  bookTarget!: BookMetadataTarget;

  @Input({ required: true })
  patternWordMatrix!: Word[];

  @Input({ required: true })
  sourceBook!: SourceBook;

  @Input({ required: true })
  referenceSource!: string;

  @HostListener('contextmenu', ['$event'])
  onRightClick(event: MouseEvent) {
    event.preventDefault();
    const selection = window.getSelection();
    const selectedText = selection?.toString() ?? '';
    const trimmedSelection = selectedText.trim();

    if (trimmedSelection) {
      this.contextMenu.selectedWord = trimmedSelection;
      this.contextMenu.selectedText = selectedText;
      const target = event.target;
      const cell = target instanceof Element ? target.closest('td') : null;
      const segmentFromNode = (node: Node | null): Element | null => {
        const element = node instanceof Element ? node : node?.parentElement;
        return element?.closest('span') ?? null;
      };
      const selectedRange = selection?.rangeCount ? selection.getRangeAt(0) : null;
      const startSegment = segmentFromNode(selectedRange?.startContainer ?? null);
      const endSegment = segmentFromNode(selectedRange?.endContainer ?? null);
      const targetSegment = target instanceof Element ? target.closest('span') : null;
      const startWordIndex = startSegment?.getAttribute('data-pattern-word-index');
      const endWordIndex = endSegment?.getAttribute('data-pattern-word-index');
      const host = event.currentTarget instanceof Element ? event.currentTarget : null;
      const targetWordIndex = targetSegment?.getAttribute('data-pattern-word-index');
      const wordIndex = startWordIndex !== null && startWordIndex !== undefined
        && startWordIndex === endWordIndex && startWordIndex === targetWordIndex
        && !!startSegment && !!endSegment && !!host?.contains(startSegment) && host.contains(endSegment)
        ? Number(startWordIndex) : -1;
      this.contextMenu.selectedFullWord = this.patternWordMatrix[wordIndex]?.segments
        .map(item => item.word).join('') ?? '';
      this.contextMenu.selectedContext = { prefix: '', suffix: '' };
      this.contextMenu.selectionAtWordStart = false;
      this.contextMenu.selectionAtWordEnd = false;
      if (wordIndex >= 0 && selectedRange && host && startSegment && endSegment) {
        const spans = host.querySelectorAll(`[data-pattern-word-index="${wordIndex}"]`);
        const before = document.createRange();
        before.setStartBefore(spans[0]);
        before.setEnd(selectedRange.startContainer, selectedRange.startOffset);
        const after = document.createRange();
        after.setStart(selectedRange.endContainer, selectedRange.endOffset);
        after.setEndAfter(spans[spans.length - 1]);
        const beforeText = before.toString();
        const afterText = after.toString();
        this.contextMenu.selectionAtWordStart = beforeText.length === 0;
        this.contextMenu.selectionAtWordEnd = afterText.length === 0;

        const beforeSegment = document.createRange();
        beforeSegment.setStartBefore(startSegment);
        beforeSegment.setEnd(selectedRange.startContainer, selectedRange.startOffset);
        const afterSegment = document.createRange();
        afterSegment.setStart(selectedRange.endContainer, selectedRange.endOffset);
        afterSegment.setEndAfter(endSegment);
        const sameSegment = startSegment === endSegment;
        const segmentText = sameSegment ? startSegment.textContent ?? '' : '';
        const selectedPartOfSegment = sameSegment && selectedText.length < segmentText.length;
        if (!beforeSegment.toString().length) {
          this.contextMenu.selectedContext.prefix = selectedPartOfSegment
            ? segmentText : this.contextMenu.selectedFullWord.slice(beforeText.length);
        }
        if (!afterSegment.toString().length) {
          this.contextMenu.selectedContext.suffix = selectedPartOfSegment
            ? segmentText : this.contextMenu.selectedFullWord.slice(
              0, this.contextMenu.selectedFullWord.length - afterText.length
            );
        }
      }
      this.contextMenu.cellContent = cell?.textContent ?? '';
      this.contextMenu.x = event.clientX;
      this.contextMenu.y = event.clientY;
      this.contextMenu.visible = true;
      this.contextMenu.sourceLanguage = this.sourceLanguage;
      this.contextMenu.bookTarget = this.bookTarget;
      this.contextMenu.sourceBook = this.sourceBook;
      this.contextMenu.source = this.referenceSource;
    } else {
      this.contextMenu.visible = false;
    }
  }

  @HostListener('document:click')
  onDocumentClick() {
    if (this.contextMenu) {
      this.contextMenu.visible = false;
    }
  }
}
