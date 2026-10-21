import { Pipe, PipeTransform, inject } from '@angular/core';

import { I18nParams, I18nService } from './i18n.service';

/**
 * `{{ "Texto en español" | t }}` → the same text in the interface language,
 * `{{ "Hola, {name}" | t: { name } }}` with placeholders (the real templates
 * use single quotes; `tools/i18n-map` reads those). Impure on purpose:
 * the result depends on the language signal, not only on the input, and a
 * dictionary lookup per check is cheaper than tracking every binding.
 */
@Pipe({ name: 't', standalone: true, pure: false })
export class TPipe implements PipeTransform {
  private readonly i18n = inject(I18nService);

  transform(text: string, params?: I18nParams): string {
    return this.i18n.t(text, params);
  }
}
