import { TestBed } from '@angular/core/testing';
import { PendingLexiconNavigationToolbox } from './pending-lexicon-navigation-toolbox';

describe('PendingLexiconNavigationToolbox', () => {
  it('opens the chapter report even when the current chapter has no pending fields', () => {
    const fixture = TestBed.createComponent(PendingLexiconNavigationToolbox);
    fixture.componentInstance.visible = true;
    spyOn(fixture.componentInstance.showChapterCounts, 'emit');
    fixture.detectChanges();
    const button: HTMLButtonElement = fixture.nativeElement.querySelector('.chapterCounts');
    expect(button.disabled).toBeFalse();
    button.click();
    expect(fixture.componentInstance.showChapterCounts.emit).toHaveBeenCalled();
  });
});
