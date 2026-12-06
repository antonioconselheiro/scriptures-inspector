import { provideZonelessChangeDetection } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Toolbox } from './toolbox';

describe('draggable toolbox', () => {
  it('moves within the viewport and stops when the pointer is cancelled', async () => {
    TestBed.configureTestingModule({ imports: [Toolbox], providers: [provideZonelessChangeDetection()] });
    const fixture = TestBed.createComponent(Toolbox);
    fixture.detectChanges();
    const panel = fixture.nativeElement.querySelector('.toolbox') as HTMLElement;
    const header = panel.querySelector('header')!;
    const initial = panel.getBoundingClientRect();
    header.dispatchEvent(new PointerEvent('pointerdown', {
      bubbles: true, pointerId: 7, button: 0, clientX: initial.left + 5, clientY: initial.top + 5
    }));
    document.dispatchEvent(new PointerEvent('pointermove', {
      bubbles: true, pointerId: 7, clientX: -10, clientY: -10
    }));
    await fixture.whenStable();
    expect(panel.style.left).toBe('0px');
    expect(panel.style.top).toBe('0px');
    document.dispatchEvent(new PointerEvent('pointercancel', { bubbles: true, pointerId: 7 }));
    document.dispatchEvent(new PointerEvent('pointermove', {
      bubbles: true, pointerId: 7, clientX: 100, clientY: 100
    }));
    await fixture.whenStable();
    expect(panel.style.left).toBe('0px');
  });
});
