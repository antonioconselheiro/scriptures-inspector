import { Pipe, PipeTransform } from '@angular/core';
import { LanguageUnionType } from '@domain/language-union-type';
import { transliterate as hebrewTransliterate } from 'hebrew-transliteration';
import { transliterate } from 'transliteration';

@Pipe({
  name: 'transliteration'
})
export class TransliterationPipe implements PipeTransform {

  transform(word: string, language: LanguageUnionType): string {
    return language === 'hebrew' ? hebrewTransliterate(word) : transliterate(word);
  }

}
