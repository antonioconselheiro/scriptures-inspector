import { Component } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { HorizontalWheelScrollDirective } from './horizontal-wheel-scroll.directive';

@Component({
  imports: [HorizontalWheelScrollDirective],
  template: `
    <div class="tableMinifiable" appHorizontalWheelScroll>
      <div style="width: 200px; overflow: auto">
        <table style="width: 1000px; height: 50px"><tr><td>Wide table</td></tr></table>
      </div>
      <button type="button">Collapse</button>
    </div>
  `
})
class TestHostComponent {}

describe('HorizontalWheelScrollDirective', () => {
  let fixture: ComponentFixture<TestHostComponent>;
  let host: HTMLElement;
  let container: HTMLElement;
  let cell: HTMLElement;

  function wheel(deltaY: number, options: WheelEventInit = {}): WheelEvent {
    const event = new WheelEvent('wheel', { bubbles: true, cancelable: true, deltaY, ...options });
    cell.dispatchEvent(event);
    return event;
  }

  beforeEach(() => {
    fixture = TestBed.createComponent(TestHostComponent);
    fixture.detectChanges();
    host = fixture.nativeElement.querySelector('.tableMinifiable');
    container = host.querySelector('div')!;
    cell = container.querySelector('td')!;
  });

  it('scrolls the actual inner container horizontally from any table cell', () => {
    expect(wheel(100).defaultPrevented).toBeTrue();
    expect(container.scrollLeft).toBe(100);
    expect(container.scrollTop).toBe(0);
    expect(host.scrollLeft).toBe(0);
    expect(wheel(-40).defaultPrevented).toBeTrue();
    expect(container.scrollLeft).toBe(60);
  });

  it('converts line and page deltas to pixels', () => {
    wheel(2, { deltaMode: WheelEvent.DOM_DELTA_LINE });
    expect(container.scrollLeft).toBe(32);
    wheel(1, { deltaMode: WheelEvent.DOM_DELTA_PAGE });
    expect(container.scrollLeft).toBe(232);
  });

  it('clamps at both edges and allows page scrolling when no further movement is possible', () => {
    expect(wheel(-100).defaultPrevented).toBeFalse();
    expect(wheel(10000).defaultPrevented).toBeTrue();
    expect(container.scrollLeft).toBe(container.scrollWidth - container.clientWidth);
    expect(wheel(100).defaultPrevented).toBeFalse();
    expect(wheel(-10000).defaultPrevented).toBeTrue();
    expect(container.scrollLeft).toBe(0);
  });

  it('preserves native horizontal gestures and Ctrl+wheel zoom', () => {
    expect(wheel(0, { deltaX: 100 }).defaultPrevented).toBeFalse();
    expect(wheel(20, { deltaX: 100 }).defaultPrevented).toBeFalse();
    expect(wheel(100, { ctrlKey: true }).defaultPrevented).toBeFalse();
    expect(container.scrollLeft).toBe(0);
  });

  it('does not intercept wheel events on collapsed or narrow tables', () => {
    host.classList.add('minified');
    expect(wheel(100).defaultPrevented).toBeFalse();
    host.classList.remove('minified');
    container.querySelector('table')!.style.width = '100px';
    expect(wheel(100).defaultPrevented).toBeFalse();
    expect(container.scrollLeft).toBe(0);
  });

  it('does not handle already consumed or noncancelable events', () => {
    cell.addEventListener('wheel', event => event.preventDefault(), { once: true });
    wheel(100);
    expect(container.scrollLeft).toBe(0);
    expect(wheel(100, { cancelable: false }).defaultPrevented).toBeFalse();
    expect(container.scrollLeft).toBe(0);
  });

  it('supports right-to-left scroll containers', () => {
    container.style.direction = 'rtl';
    expect(wheel(-100).defaultPrevented).toBeTrue();
    expect(container.scrollLeft).toBe(-100);
    expect(wheel(100).defaultPrevented).toBeTrue();
    expect(container.scrollLeft).toBe(0);
    expect(wheel(100).defaultPrevented).toBeFalse();
  });

  it('handles wheel events over the outer collapse control too', () => {
    const event = new WheelEvent('wheel', { bubbles: true, cancelable: true, deltaY: 80 });
    host.querySelector('button')!.dispatchEvent(event);
    expect(event.defaultPrevented).toBeTrue();
    expect(container.scrollLeft).toBe(80);
  });
});
