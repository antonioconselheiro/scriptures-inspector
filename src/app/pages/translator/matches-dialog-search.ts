export function matchesDialogSearch(search: string, values: readonly string[]): boolean {
  const characters = Array.from(search.trim().normalize('NFC').toLocaleLowerCase());
  return !characters.length || values.some(value => {
    let index = 0;
    for (const character of value.normalize('NFC').toLocaleLowerCase()) {
      if (character === characters[index]) {
        index++;
        if (index === characters.length) {
          return true;
        }
      }
    }
    return false;
  });
}
