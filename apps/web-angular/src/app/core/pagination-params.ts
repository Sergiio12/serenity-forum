import { HttpParams } from '@angular/common/http';

/** Shared page/size query parameters for the member and moderation APIs. */
export function pageParams(page: number, size: number): HttpParams {
  return new HttpParams().set('page', page).set('size', size);
}
