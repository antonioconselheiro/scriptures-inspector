import { Component, provideZonelessChangeDetection, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { VerseContext } from './verse-context';

@Component({
  imports: [VerseContext],
  template: `
    <div #content>
      <app-verse-context #context [container]="content"></app-verse-context>
      @for (title of titles(); track $index) {
        <h2 class="verseTitle" [attr.data-verse]="$index + 1">
          <span class="verseTitleText">{{title}}</span>
          <button type="button" (click)="context.copyTitle(title)">Copy</button>
        </h2>
        <fieldset></fieldset>
      }
    </div>
  `
})
class TestHostComponent {
  titles = signal(['Genesis, 1:1', 'Genesis, 1:2', 'Genesis (Hebrew), 1:1']);
}

describe('VerseContext', () => {
  let fixture: ComponentFixture<TestHostComponent>;
  let root: HTMLElement;
  let headings: HTMLElement[];
  let sections: HTMLElement[];
  let writeText: jasmine.Spy;
  const clipboardDescriptor = Object.getOwnPropertyDescriptor(navigator, 'clipboard');

  function geometry(element: HTMLElement, top: number, bottom: number): void {
    spyOn(element, 'getBoundingClientRect').and.returnValue(new DOMRect(0, top, 500, bottom - top));
  }

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [provideZonelessChangeDetection()] });
    writeText = jasmine.createSpy('writeText').and.returnValue(Promise.resolve());
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText } });
    fixture = TestBed.createComponent(TestHostComponent);
    fixture.detectChanges();
    root = fixture.nativeElement;
    headings = Array.from(root.querySelectorAll('.verseTitle'));
    sections = Array.from(root.querySelectorAll('fieldset'));
  });

  afterEach(() => {
    fixture.destroy();
    if (clipboardDescriptor) {
      Object.defineProperty(navigator, 'clipboard', clipboardDescriptor);
    } else {
      Reflect.deleteProperty(navigator, 'clipboard');
    }
  });

  it('docks the title only after it leaves view and changes context across verses and sources', async () => {
    const headingRects = headings.map((heading, index) =>
      spyOn(heading, 'getBoundingClientRect').and.returnValue(new DOMRect(0, 100 + index * 1000, 500, 30))
    );
    const sectionRects = sections.map((section, index) =>
      spyOn(section, 'getBoundingClientRect').and.returnValue(new DOMRect(0, 130 + index * 1000, 500, 870))
    );
    await fixture.whenStable();
    expect(root.querySelector('.dockedVerseContext')).toBeNull();

    headingRects[0].and.returnValue(new DOMRect(0, -100, 500, 30));
    window.dispatchEvent(new Event('scroll'));
    await fixture.whenStable();
    expect(root.querySelector('.dockedVerseContext strong')?.textContent).toBe('Genesis, 1:1');

    sectionRects[0].and.returnValue(new DOMRect(0, -1000, 500, 870));
    headingRects[1].and.returnValue(new DOMRect(0, -100, 500, 30));
    window.dispatchEvent(new Event('scroll'));
    await fixture.whenStable();
    expect(root.querySelector('.dockedVerseContext strong')?.textContent).toBe('Genesis, 1:2');

    sectionRects[1].and.returnValue(new DOMRect(0, -1000, 500, 870));
    headingRects[2].and.returnValue(new DOMRect(0, -100, 500, 30));
    window.dispatchEvent(new Event('scroll'));
    await fixture.whenStable();
    expect(root.querySelector('.dockedVerseContext strong')?.textContent).toBe('Genesis (Hebrew), 1:1');

    headingRects[2].and.returnValue(new DOMRect(0, 10, 500, 30));
    window.dispatchEvent(new Event('scroll'));
    await fixture.whenStable();
    expect(root.querySelector('.dockedVerseContext')).toBeNull();
  });

  it('hides the dock after leaving the final section and recalculates on resize', async () => {
    headings.forEach(heading => geometry(heading, -50, -20));
    sections.forEach(section => geometry(section, -100, -10));
    window.dispatchEvent(new Event('resize'));
    await fixture.whenStable();
    expect(root.querySelector('.dockedVerseContext')).toBeNull();
  });

  it('copies the original and docked title without including button text', async () => {
    headings[0].querySelector('button')!.click();
    await fixture.whenStable();
    expect(writeText).toHaveBeenCalledWith('Genesis, 1:1');
    expect(root.querySelector('[role="status"]')?.textContent).toContain('copied to clipboard');

    geometry(headings[0], -100, -50);
    geometry(sections[0], -50, 500);
    window.dispatchEvent(new Event('scroll'));
    await fixture.whenStable();
    const copy = root.querySelector<HTMLButtonElement>('.dockedVerseContext button')!;
    expect(copy.getAttribute('aria-label')).toBe('Copy verse title: Genesis, 1:1');
    copy.click();
    await fixture.whenStable();
    expect(writeText).toHaveBeenCalledTimes(2);
    expect(writeText.calls.allArgs()).toEqual([['Genesis, 1:1'], ['Genesis, 1:1']]);
  });

  it('dismisses the toast after three seconds and restarts its duration for another copy', async () => {
    jasmine.clock().install();
    try {
      const context: VerseContext = fixture.debugElement.query(By.directive(VerseContext)).componentInstance;
      await context.copyTitle('Genesis, 1:1');
      fixture.detectChanges();
      expect(root.querySelector('.clipboardToast')).not.toBeNull();
      jasmine.clock().tick(2000);
      await context.copyTitle('Genesis, 1:2');
      fixture.detectChanges();
      jasmine.clock().tick(2999);
      fixture.detectChanges();
      expect(root.querySelector('.clipboardToast')).not.toBeNull();
      jasmine.clock().tick(1);
      fixture.detectChanges();
      expect(root.querySelector('.clipboardToast')).toBeNull();
    } finally {
      fixture.destroy();
      jasmine.clock().uninstall();
    }
  });

  it('ignores stale copy results and clears pending notifications when destroyed', async () => {
    const context: VerseContext = fixture.debugElement.query(By.directive(VerseContext)).componentInstance;
    let resolveCopy!: () => void;
    writeText.and.returnValue(new Promise<void>(resolve => { resolveCopy = resolve; }));
    const pendingCopy = context.copyTitle('Genesis, 1:1');
    writeText.and.returnValue(Promise.resolve());
    await context.copyTitle('Genesis, 1:2');
    const cancel = spyOn(window, 'clearTimeout').and.callThrough();
    fixture.destroy();
    expect(cancel).toHaveBeenCalled();
    resolveCopy();
    await pendingCopy;
    expect(context.message()).toBe('Verse title copied to clipboard.');
  });

  it('logs clipboard failures and shows an error rather than a success toast', async () => {
    const error = new Error('Clipboard permission denied');
    const log = spyOn(console, 'error');
    writeText.and.returnValue(Promise.reject(error));
    headings[0].querySelector('button')!.click();
    await fixture.whenStable();
    expect(log).toHaveBeenCalledWith('Unable to copy the verse title to the clipboard:', error);
    expect(root.querySelector('.clipboardToast.error')?.textContent).toContain('Unable to copy');
  });

  it('reports an unavailable clipboard explicitly', async () => {
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: undefined });
    const log = spyOn(console, 'error');
    headings[0].querySelector('button')!.click();
    await fixture.whenStable();
    expect(log).toHaveBeenCalled();
    expect(root.querySelector('.clipboardToast.error')?.textContent).toContain('Unable to copy');
  });

  it('updates the context when the rendered chapter changes without a scroll event', async () => {
    geometry(headings[0], -100, -50);
    geometry(sections[0], -50, 500);
    fixture.componentInstance.titles.set(['Exodus, 2:1', 'Exodus, 2:2', 'Exodus, 2:3']);
    await fixture.whenStable();
    expect(root.querySelector('.dockedVerseContext strong')?.textContent).toBe('Exodus, 2:1');
  });
});
