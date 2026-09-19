import { Injectable, inject } from '@angular/core';
import { Meta, Title } from '@angular/platform-browser';
import { NavigationEnd, Router } from '@angular/router';
import { filter } from 'rxjs';

/** One entry of the route → description table. */
interface RouteDescription {
  match: RegExp;
  description: string;
}

/**
 * Per-page SEO metadata: meta description and Open Graph tags that follow
 * the route, with an override for dynamic pages (threads, profiles).
 *
 * The app is a SPA without SSR, so the goal is a correct, stable preview
 * (chats, embeds, crawlers that render JS) rather than keyword hunting.
 */
@Injectable({ providedIn: 'root' })
export class SeoService {
  private static readonly SITE_NAME = 'Serenity';
  private static readonly DEFAULT_DESCRIPTION =
    'Foro comunitario de salud mental: comparte, escucha y cuida tu bienestar con calma.';

  private readonly meta = inject(Meta);
  private readonly title = inject(Title);
  private readonly router = inject(Router);

  private static readonly ROUTES: RouteDescription[] = [
    { match: /^\/?$/, description: 'Árbol de foros de la comunidad: desahogo, ansiedad, hábitos y más, con calma.' },
    { match: /^\/novedades/, description: 'Todo lo nuevo desde tu última visita: hilos y mensajes recientes.' },
    { match: /^\/miembros/, description: 'Miembros de la comunidad Serenity: perfiles, firmas y estadísticas.' },
    { match: /^\/conectados/, description: 'Quién está conectado ahora mismo en Serenity.' },
    { match: /^\/etiquetas/, description: 'Explora el contenido por etiquetas: ansiedad, hábitos, sueño…' },
    { match: /^\/clasificacion/, description: 'Clasificación de miembros por puntos de trofeo.' },
    { match: /^\/trofeos/, description: 'Los trofeos que la comunidad puede conseguir.' },
    { match: /^\/moderacion/, description: 'Centro de moderación: denuncias, cuarentena, sanciones y auditoría.' },
    { match: /^\/admin/, description: 'Administración del foro: miembros, estructura, acceso y configuración.' },
    { match: /^\/mensajes/, description: 'Conversaciones privadas entre miembros.' },
    { match: /^\/ajustes/, description: 'Preferencias de tu cuenta: perfil, firma, notificaciones y privacidad.' },
    { match: /^\/c\/[^/]+\/nuevo/, description: 'Abre un hilo nuevo en la comunidad.' },
    { match: /^\/c\//, description: 'Hilos del foro, con prefijos, etiquetas y últimas respuestas.' },
    { match: /^\/t\/\d+/, description: 'Conversación de la comunidad Serenity.' },
    { match: /^\/register/, description: 'Únete a Serenity: un foro de salud mental sin juicios.' },
    { match: /^\/login/, description: 'Entra en Serenity con tu apodo o tu correo.' },
  ];

  /** Applies the default tags and follows the router from now on. */
  start(): void {
    this.router.events
      .pipe(filter((event) => event instanceof NavigationEnd))
      .subscribe((event) => {
        const url = (event as NavigationEnd).urlAfterRedirects;
        this.apply(this.describe(url));
      });
    this.apply(SeoService.DEFAULT_DESCRIPTION);
  }

  /**
   * Dynamic pages (thread, member content…) set their own description:
   * first paragraph, trimmed to a preview-safe length. The og:type matches
   * the page kind (a thread is an article, a member page a profile).
   */
  setDescription(text: string, ogType: 'website' | 'article' | 'profile' = 'website'): void {
    const clean = text.replace(/\s+/g, ' ').trim();
    if (clean.length === 0) {
      return;
    }
    // meta description cómoda: 160 con elipsis incluida
    this.apply(clean.length > 160 ? `${clean.slice(0, 159)}…` : clean, ogType);
  }

  private describe(url: string): string {
    return SeoService.ROUTES.find((route) => route.match.test(url))?.description
      ?? SeoService.DEFAULT_DESCRIPTION;
  }

  /** Origen vivo del despliegue (sin dominio fijado: el que sirva la app). */
  private static origin(): string {
    return typeof document !== 'undefined' && document.baseURI
      ? new URL(document.baseURI).origin
      : 'http://localhost';
  }

  private apply(description: string, ogType: string = 'website'): void {
    this.meta.updateTag({ name: 'description', content: description });
    this.meta.updateTag({ property: 'og:title', content: this.title.getTitle() });
    this.meta.updateTag({ property: 'og:description', content: description });
    this.meta.updateTag({ property: 'og:site_name', content: SeoService.SITE_NAME });
    this.meta.updateTag({ property: 'og:type', content: ogType });
    this.meta.updateTag({ property: 'og:url', content: this.router.url });
    // Tarjeta con la hoja de la casa (public/assets/og-default.png), origen vivo.
    this.meta.updateTag({
      property: 'og:image',
      content: new URL('/assets/og-default.png', SeoService.origin()).toString(),
    });
    this.meta.updateTag({ name: 'twitter:card', content: 'summary_large_image' });
    this.meta.updateTag({ name: 'twitter:description', content: description });
  }
}
