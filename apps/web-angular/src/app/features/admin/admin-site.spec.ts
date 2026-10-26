import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { of, throwError } from 'rxjs';

import { SiteConfig, SiteConfigChanges } from '../../core/models/api.models';
import { AdminComponent } from './admin.component';
import { ForumApi } from '../../core/forum-api.service';
import { ModerationApi } from '../../core/moderation-api.service';
import { SafetyApi } from '../../core/safety-api.service';
import { AuthStore } from '../../core/auth-store';
import { FeedbackService } from '../../core/feedback.service';
import { ConfirmService } from '../../core/confirm.service';

const CONFIG: SiteConfig = {
  siteName: 'Serenity',
  tagline: 'foro de salud mental',
  registrationOpen: true,
  rulesText: 'Respeta. Escucha. Acompaña.',
  accessMode: 'PUBLIC',
};

describe('AdminComponent — pestaña de configuración del sitio', () => {
  let fixture: ComponentFixture<AdminComponent>;
  let memberCalls: number;
  let groupCalls: number;
  let siteCalls: number;
  let updateCalls: SiteConfigChanges[];
  let siteFails: boolean;
  let updateFails: boolean;
  let confirmAnswer: boolean;
  let toasts: string[];

  const boot = (): AdminComponent => {
    fixture = TestBed.createComponent(AdminComponent);
    fixture.detectChanges();
    return fixture.componentInstance;
  };

  beforeEach(() => {
    memberCalls = 0;
    groupCalls = 0;
    siteCalls = 0;
    updateCalls = [];
    siteFails = false;
    updateFails = false;
    confirmAnswer = true;
    toasts = [];

    TestBed.configureTestingModule({
      imports: [AdminComponent],
      providers: [
        provideRouter([]),
        { provide: SafetyApi, useValue: { terms: () => of([]) } },
        { provide: ModerationApi, useExisting: ForumApi },
        {
          provide: ForumApi,
          useValue: {
            members: () => {
              memberCalls += 1;
              return of({ items: [], page: 0, size: 30, totalElements: 0, totalPages: 0 });
            },
            search: () => {
              memberCalls += 1;
              return of({ members: { items: [], page: 0, size: 30, totalElements: 0, totalPages: 0 }, threads: [], posts: [] });
            },
            categories: () => {
              groupCalls += 1;
              return of([]);
            },
            site: () => {
              siteCalls += 1;
              return siteFails ? throwError(() => new Error('500')) : of(CONFIG);
            },
            updateSite: (config: SiteConfigChanges) => {
              updateCalls.push(config);
              return updateFails ? throwError(() => new Error('500')) : of({ ...CONFIG, ...config });
            },
          },
        },
        { provide: AuthStore, useValue: { isAdmin: () => true, isStaff: () => true, isAuthenticated: () => true, user: () => null } },
        { provide: FeedbackService, useValue: { error: (m: string) => toasts.push('error: ' + m), info: (m: string) => toasts.push('info: ' + m) } },
        {
          provide: ConfirmService,
          useValue: { confirm: () => Promise.resolve(confirmAnswer) },
        },
      ],
    }).compileComponents();
  });

  it('arranca pidiendo miembros, secciones y la configuración del sitio en sus campos', () => {
    const component = boot();

    expect(memberCalls).toBe(1);
    expect(groupCalls).toBe(1);
    expect(siteCalls).toBe(1);
    expect(component.siteName()).toBe('Serenity');
    expect(component.siteTagline()).toBe('foro de salud mental');
    expect(component.siteRules()).toBe('Respeta. Escucha. Acompaña.');
    expect(component.siteRegistrationOpen()).toBe(true);
    expect(component.siteAccessMode()).toBe('PUBLIC');
  });

  it('cancelar el guardado no toca el servidor y el botón queda libre', async () => {
    const component = boot();
    confirmAnswer = false;

    await component.saveSiteConfig();

    expect(updateCalls).toEqual([]);
    expect(component.savingSite()).toBe(false);
  });

  it('guardar recorta los textos y publica la configuración entera', async () => {
    const component = boot();
    component.siteName.set('  Serenity nueva  ');
    component.siteTagline.set('  cuidado mutuo  ');
    component.siteRules.set('  normas nuevas  ');
    component.siteRegistrationOpen.set(false);
    component.siteAccessMode.set('PRIVATE');
    component.siteContactEmail.set('  equipo@serenity.example  ');

    await component.saveSiteConfig();

    expect(updateCalls).toEqual([{
      siteName: 'Serenity nueva',
      tagline: 'cuidado mutuo',
      registrationOpen: false,
      rulesText: 'normas nuevas',
      accessMode: 'PRIVATE',
      contactEmail: 'equipo@serenity.example',
    }]);
    expect(component.siteConfig()!.siteName).toBe('Serenity nueva');
    expect(component.savingSite()).toBe(false);
    expect(toasts).toEqual(['info: Configuración del foro guardada.']);
  });

  it('«Aplicar modo de acceso» envía solo lo que edita: los textos que no mostró no viajan (S-49)', async () => {
    const component = boot();
    component.siteTagline.set('un lema que el formulario de acceso no muestra');
    component.siteAccessMode.set('PRIVATE');

    await component.saveSiteConfig('access');

    expect(updateCalls).toEqual([{ siteName: 'Serenity', registrationOpen: true, accessMode: 'PRIVATE' }]);
  });

  it('vaciar el correo de contacto lo envía como «» (el servidor conserva lo que se omite)', async () => {
    const component = boot();
    component.siteContactEmail.set('   ');

    await component.saveSiteConfig();

    expect(updateCalls[0].contactEmail).toBe('');
  });

  it('un fallo al guardar suelta el botón y avisa sin confundir', async () => {
    const component = boot();
    updateFails = true;

    await component.saveSiteConfig();

    expect(component.savingSite()).toBe(false);
    expect(toasts).toEqual(['error: No se pudo guardar la configuración.']);
    expect(component.siteConfig()!.siteName).toBe('Serenity'); // sin tocar lo visible
  });

  it('un fallo al cargar la configuración no bloquea el resto de la consola', () => {
    siteFails = true;
    const component = boot();

    expect(component.siteConfig()).toBeNull();
    expect(toasts).toEqual(['error: No se pudo cargar la configuración del foro.']);
    expect(memberCalls).toBe(1); // miembros y secciones sí cargaron
    expect(groupCalls).toBe(1);
  });
});
