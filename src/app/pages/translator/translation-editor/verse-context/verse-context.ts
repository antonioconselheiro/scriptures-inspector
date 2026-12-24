import { afterEveryRender, Component, HostListener, Input, OnDestroy, signal } from '@angular/core';

@Component({
  selector: 'app-verse-context',
  templateUrl: './verse-context.html',
  styleUrl: './verse-context.scss'
})
export class VerseContext implements OnDestroy {
  @Input({ required: true }) container!: HTMLElement;
  readonly title = signal('');
  readonly message = signal('');
  readonly copyFailed = signal(false);
  private timeout: ReturnType<typeof setTimeout> | null = null;
  private copyGeneration = 0;
  private destroyed = false;

  constructor() {
    afterEveryRender(() => this.updateContext());
  }

  @HostListener('window:scroll')
  @HostListener('window:resize')
  updateContext(): void {
    let current = '';
    for (const heading of this.container?.querySelectorAll<HTMLElement>('h2.verseTitle') ?? []) {
      const section = heading.nextElementSibling;
      if (heading.getBoundingClientRect().bottom <= 0 && section && section.getBoundingClientRect().bottom > 0) {
        current = heading.querySelector('.verseTitleText')?.textContent?.trim() ?? '';
      }
    }
    this.title.set(current);
  }

  async copyTitle(title: string): Promise<void> {
    const generation = ++this.copyGeneration;
    if (this.timeout !== null) {
      clearTimeout(this.timeout);
      this.timeout = null;
    }
    this.message.set('');
    try {
      await navigator.clipboard.writeText(title);
      if (!this.destroyed && generation === this.copyGeneration) {
        this.copyFailed.set(false);
        this.message.set('Verse title copied to clipboard.');
      }
    } catch (error) {
      console.error('Unable to copy the verse title to the clipboard:', error);
      if (!this.destroyed && generation === this.copyGeneration) {
        this.copyFailed.set(true);
        this.message.set('Unable to copy the verse title to the clipboard.');
      }
    }
    if (!this.destroyed && generation === this.copyGeneration) {
      this.timeout = setTimeout(() => {
        this.message.set('');
        this.timeout = null;
      }, 3000);
    }
  }

  ngOnDestroy(): void {
    this.destroyed = true;
    if (this.timeout !== null) {
      clearTimeout(this.timeout);
    }
  }
}
