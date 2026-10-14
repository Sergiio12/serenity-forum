import { HttpInterceptorFn } from '@angular/common/http';
import { inject } from '@angular/core';

import { I18nService } from './i18n/i18n.service';

/**
 * Tells the API which language the interface is showing, so the texts the
 * server writes —the detail of a problem response, a validation message—
 * arrive in the same language as the screen around them (ADR 0027).
 *
 * `Accept-Language` is the standard header for this; the browser already
 * sends its own, but that one says what the person's system prefers, not
 * what they chose in the footer. Only relative URLs are touched: a request
 * to another origin is not this API's business.
 */
export const languageInterceptor: HttpInterceptorFn = (request, next) => {
  if (/^[a-z][a-z0-9+.-]*:\/\//i.test(request.url)) {
    return next(request);
  }
  const lang = inject(I18nService).lang();
  return next(request.clone({ setHeaders: { 'Accept-Language': lang } }));
};
