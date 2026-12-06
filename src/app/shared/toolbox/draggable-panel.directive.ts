import { Directive, ElementRef, HostListener } from '@angular/core';

@Directive({
  selector: '[appDraggablePanel]',
  exportAs: 'draggablePanel'
})
export class DraggablePanelDirective {
  position: { left: number; top: number } | null = null;
  private activePointerId: number | null = null;
  private dragOffset = { x: 0, y: 0 };

  constructor(private element: ElementRef<HTMLElement>) {}

  startDragging(event: PointerEvent): void {
    if (event.button !== 0 || (event.target instanceof Element && event.target.closest('button'))) {
      return;
    }

    const bounds = this.element.nativeElement.getBoundingClientRect();
    this.position = { left: bounds.left, top: bounds.top };
    this.dragOffset = { x: event.clientX - bounds.left, y: event.clientY - bounds.top };
    this.activePointerId = event.pointerId;
    event.preventDefault();
  }

  @HostListener('document:pointermove', ['$event'])
  move(event: PointerEvent): void {
    if (event.pointerId !== this.activePointerId) {
      return;
    }
    const bounds = this.element.nativeElement.getBoundingClientRect();
    this.position = {
      left: Math.max(0, Math.min(event.clientX - this.dragOffset.x, window.innerWidth - bounds.width)),
      top: Math.max(0, Math.min(event.clientY - this.dragOffset.y, window.innerHeight - bounds.height))
    };
  }

  @HostListener('document:pointerup', ['$event'])
  @HostListener('document:pointercancel', ['$event'])
  stopDragging(event: PointerEvent): void {
    if (event.pointerId === this.activePointerId) {
      this.activePointerId = null;
    }
  }
}
