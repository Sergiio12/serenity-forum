import { ComponentFixture, TestBed } from '@angular/core/testing';
import { of, throwError } from 'rxjs';

import { ConfirmService } from '../../core/confirm.service';
import { FeedbackService } from '../../core/feedback.service';
import { ForumApi } from '../../core/forum-api.service';
import { ManagedTag } from '../../core/models/api.models';
import { ManagedTagsComponent } from './managed-tags.component';

const buildTag = (over: Partial<ManagedTag> = {}): ManagedTag => ({
  slug: 'salud-mental',
  title: 'Salud mental',
  useCount: 4,
  aliases: [],
  ...over,
});

/**
 * Vocabulario de etiquetas de la consola: sinónimos y fusiones. Las llamadas
 * se graban; el backend es autoridad sobre slugs reservados.
 */
describe('ManagedTagsComponent — vocabulario de etiquetas', () => {
  let fixture: ComponentFixture<ManagedTagsComponent>;
  let loads: string[];
  let loadFails: boolean;
  let aliasCalls: Array<{ slug: string; alias: string }>;
  let removeCalls: Array<{ slug: string; alias: string }>;
  let mergeCalls: Array<{ source: string; target: string }>;
  let confirmAnswer: boolean;
  let toasts: string[];

  const setup = (): ManagedTagsComponent => {
    TestBed.configureTestingModule({
      imports: [ManagedTagsComponent],
      providers: [
        {
          provide: ForumApi,
          useValue: {
            managedTags: (query: string) => {
              loads.push(query);
              return loadFails ? throwError(() => new Error('down')) : of([buildTag()]);
            },
            addTagAlias: (slug: string, alias: string) => {
              aliasCalls.push({ slug, alias });
              return of(buildTag({ aliases: ['crisis'] }));
            },
            removeTagAlias: (slug: string, alias: string) => {
              removeCalls.push({ slug, alias });
              return of(buildTag());
            },
            mergeTags: (source: string, target: string) => {
              mergeCalls.push({ source, target });
              return of(buildTag({ aliases: ['antiguo', source] }));
            },
          },
        },
        {
          provide: FeedbackService,
          useValue: {
            success: (message: string) => toasts.push('ok: ' + message),
            error: (message: string) => toasts.push('error: ' + message),
          },
        },
        { provide: ConfirmService, useValue: { confirm: async () => confirmAnswer } },
      ],
    });
    fixture = TestBed.createComponent(ManagedTagsComponent);
    fixture.detectChanges();
    return fixture.componentInstance;
  };

  beforeEach(() => {
    loads = [];
    loadFails = false;
    aliasCalls = [];
    removeCalls = [];
    mergeCalls = [];
    confirmAnswer = true;
    toasts = [];
  });

  it('carga el catálogo al abrir y vuelve a buscar con el filtro escrito', () => {
    const component = setup();
    expect(loads).toEqual(['']);
    expect(component.tags().map((tag) => tag.slug)).toEqual(['salud-mental']);

    component.query.set('ansiedad');
    component.load();
    expect(loads).toEqual(['', 'ansiedad']);
  });

  it('el catálogo que no llega ofrece reintento y no muestra un vacío falso', () => {
    loadFails = true;
    const component = setup();

    expect(component.failed()).toBe(true);
    const text = (fixture.nativeElement as HTMLElement).textContent ?? '';
    expect(text).toContain('No pudimos cargar las etiquetas');
    expect(text).not.toContain('No hay etiquetas que coincidan');
    expect(toasts).toContainEqual('error: No se pudo cargar el catálogo de etiquetas.');

    loadFails = false;
    component.load();
    fixture.detectChanges();
    expect(component.failed()).toBe(false);
    expect(component.loaded()).toBe(true);
  });

  it('añade y retira un sinónimo usando el slug canónico y refresca la tarjeta', () => {
    const component = setup();
    component.aliasTarget.set('salud-mental');
    component.newAlias.set('  crisis  ');
    component.addAlias();

    expect(aliasCalls).toEqual([{ slug: 'salud-mental', alias: 'crisis' }]);
    expect(component.tags()[0].aliases).toEqual(['crisis']);
    expect(component.newAlias()).toBe('');

    component.removeAlias(component.tags()[0], 'crisis');
    expect(removeCalls).toEqual([{ slug: 'salud-mental', alias: 'crisis' }]);
    expect(component.tags()[0].aliases).toEqual([]);
  });

  it('no añade sinónimos vacíos, sin destino o con una operación en vuelo', () => {
    const component = setup();

    component.newAlias.set('crisis');
    component.addAlias();

    component.aliasTarget.set('salud-mental');
    component.newAlias.set('   ');
    component.addAlias();

    component.operation.set('merge');
    component.newAlias.set('crisis');
    component.addAlias();

    expect(aliasCalls).toEqual([]);
  });

  it('no fusiona sin confirmación y, al aceptar, quita origen y conserva el alias', async () => {
    const component = setup();
    component.mergeSource.set('antiguo');
    component.mergeTarget.set('salud-mental');

    confirmAnswer = false;
    await component.merge();
    expect(mergeCalls).toEqual([]);

    confirmAnswer = true;
    await component.merge();
    expect(mergeCalls).toEqual([{ source: 'antiguo', target: 'salud-mental' }]);
    expect(component.tags()[0].aliases).toContain('antiguo');
    expect(component.mergeSource()).toBe('');
    expect(component.mergeTarget()).toBe('');
    expect(component.aliasTarget()).toBe('salud-mental');
  });

  it('no fusiona una etiqueta consigo misma', async () => {
    const component = setup();
    component.mergeSource.set('salud-mental');
    component.mergeTarget.set('salud-mental');
    await component.merge();
    expect(mergeCalls).toEqual([]);
  });
});
