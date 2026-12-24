import { Directive, ElementRef, HostListener } from '@angular/core';

@Directive({
  selector: '[appHorizontalWheelScroll]'
})
export class HorizontalWheelScrollDirective {
  constructor(private readonly element: ElementRef<HTMLElement>) {}

  @HostListener('wheel', ['$event'])
  onWheel(event: WheelEvent): void {
    const host = this.element.nativeElement;
    if (event.defaultPrevented || event.ctrlKey || !event.cancelable || host.classList.contains('minified')
      || !event.deltaY || Math.abs(event.deltaX) >= Math.abs(event.deltaY)) {
      return;
    }

    const container = host.querySelector<HTMLElement>(':scope > div');
    if (!container || container.scrollWidth <= container.clientWidth) {
      return;
    }

    const scale = event.deltaMode === WheelEvent.DOM_DELTA_LINE
      ? 16
      : event.deltaMode === WheelEvent.DOM_DELTA_PAGE ? container.clientWidth : 1;
    const maximum = container.scrollWidth - container.clientWidth;
    const rtl = getComputedStyle(container).direction === 'rtl';
    const next = Math.max(rtl ? -maximum : 0, Math.min(rtl ? 0 : maximum, container.scrollLeft + event.deltaY * scale));
    if (next === container.scrollLeft) {
      return;
    }

    event.preventDefault();
    container.scrollLeft = next;
  }
}
