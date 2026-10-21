import { HttpRequest, HttpResponse } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import { firstValueFrom, of } from 'rxjs';

import { I18nService } from './i18n/i18n.service';
import { languageInterceptor } from './language.interceptor';

describe('languageInterceptor — Accept-Language según el idioma elegido', () => {
  const headerSentFor = async (url: string): Promise<string | null> => {
    const request = new HttpRequest<never>('GET', url);
    let seen: HttpRequest<unknown> | undefined;
    const handler = (forwarded: HttpRequest<unknown>) => {
      seen = forwarded;
      return of(new HttpResponse({ status: 200 }));
    };
    await firstValueFrom(TestBed.runInInjectionContext(() => languageInterceptor(request, handler)));
    return seen?.headers.get('Accept-Language') ?? null;
  };

  afterEach(() => TestBed.inject(I18nService).set('es'));

  it('en español envía es, el idioma por defecto del servidor', async () => {
    expect(await headerSentFor('/api/threads')).toBe('es');
  });

  it('al cambiar a inglés la siguiente petición lleva en', async () => {
    await TestBed.inject(I18nService).set('en');
    expect(await headerSentFor('/api/threads')).toBe('en');
  });

  it('una URL absoluta de otro origen no recibe la cabecera', async () => {
    await TestBed.inject(I18nService).set('en');
    expect(await headerSentFor('https://example.org/feed.json')).toBeNull();
  });
});
