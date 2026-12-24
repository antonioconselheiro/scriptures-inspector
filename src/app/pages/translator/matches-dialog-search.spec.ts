import { matchesDialogSearch } from './matches-dialog-search';

describe('matchesDialogSearch', () => {
  it('matches separated characters in order, ignoring case and surrounding whitespace', () => {
    expect(matchesDialogSearch(' DO ', ['(d)o(s)'])).toBeTrue();
    expect(matchesDialogSearch('do', ['doing'])).toBeTrue();
    expect(matchesDialogSearch('do', ['odd'])).toBeFalse();
    expect(matchesDialogSearch('dd', ['(d)o(s)'])).toBeFalse();
  });

  it('requires the whole search to match a single column', () => {
    expect(matchesDialogSearch('do', ['day', 'one'])).toBeFalse();
    expect(matchesDialogSearch('do', ['day', '(d)o(s)'])).toBeTrue();
  });

  it('handles empty searches, canonical Unicode and supplementary characters', () => {
    expect(matchesDialogSearch('  ', [])).toBeTrue();
    expect(matchesDialogSearch('é', ['e\u0301'])).toBeTrue();
    expect(matchesDialogSearch('𐎀𐎁', ['𐎀(x)𐎁'])).toBeTrue();
    expect(matchesDialogSearch('x', [''])).toBeFalse();
  });
});
