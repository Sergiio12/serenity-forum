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
  let renameCalls: Array<{ slug: string; title: string }>;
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
            renameTag: (slug: string, title: string) => {
              renameCalls.push({ slug, title });
              return of({ slug, title, useCount: 4 });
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
    renameCalls = [];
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

  it('busca etiquetas con un formulario, sin ejecutar el keyup de confirmación del IME', () => {
    const component = setup();
    component.query.set('calma'); fixture.detectChanges();
    const field = fixture.nativeElement.querySelector('.tag-search input') as HTMLInputElement;
    field.dispatchEvent(new KeyboardEvent('keyup', { key: 'Enter', bubbles: true }));
    expect(loads).toEqual(['']);
    const form = field.closest('form')!;
    expect(form.querySelector('button[type="submit"]')).not.toBeNull();
    const submit = new Event('submit', { bubbles: true, cancelable: true });
    form.dispatchEvent(submit);
    expect(submit.defaultPrevented).toBe(true);
    expect(loads).toEqual(['', 'calma']);
  });

  it('no renombra al confirmar una composición, y Escape del IME conserva el borrador', () => {
    const component = setup();
    component.startRename(component.tags()[0]); component.renameDraft.set('Nuevo nombre'); fixture.detectChanges();
    const field = fixture.nativeElement.querySelector('.managed-tag-rename-form input') as HTMLInputElement;
    field.dispatchEvent(new KeyboardEvent('keyup', { key: 'Enter', bubbles: true }));
    field.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', isComposing: true, bubbles: true }));
    field.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', keyCode: 229, bubbles: true }));
    expect(renameCalls).toEqual([]);
    expect(component.renameTarget()).toBe('salud-mental');
    expect(component.renameDraft()).toBe('Nuevo nombre');
    field.closest('form')!.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
    expect(renameCalls).toEqual([{ slug: 'salud-mental', title: 'Nuevo nombre' }]);
  });

  it('el sinónimo conserva Escape durante la composición y se añade solo al enviar el formulario', () => {
    const component = setup();
    component.aliasTarget.set('salud-mental'); component.newAlias.set('crisis'); fixture.detectChanges();
    const field = fixture.nativeElement.querySelector('.managed-tag-alias-form input') as HTMLInputElement;
    field.dispatchEvent(new KeyboardEvent('keyup', { key: 'Enter', bubbles: true }));
    field.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', isComposing: true, bubbles: true }));
    expect(aliasCalls).toEqual([]);
    expect(component.aliasTarget()).toBe('salud-mental');
    field.closest('form')!.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
    expect(aliasCalls).toEqual([{ slug: 'salud-mental', alias: 'crisis' }]);
  });

  it('Escape normal todavía cancela los dos editores', () => {
    const component = setup();
    component.startRename(component.tags()[0]); fixture.detectChanges();
    const title = fixture.nativeElement.querySelector('.managed-tag-rename-form input') as HTMLInputElement;
    title.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    expect(component.renameTarget()).toBe('');
    component.aliasTarget.set('salud-mental'); component.newAlias.set('crisis'); fixture.detectChanges();
    const alias = fixture.nativeElement.querySelector('.managed-tag-alias-form input') as HTMLInputElement;
    alias.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    expect(component.aliasTarget()).toBe('');
    expect(component.newAlias()).toBe('');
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

  it('renombra el título sin tocar el slug ni perder los sinónimos de la ficha', () => {
    const component = setup();
    component.tags.set([buildTag({ aliases: ['crisis'] })]);
    component.startRename(component.tags()[0]);
    expect(component.renameDraft()).toBe('Salud mental');

    component.renameDraft.set('  Salud mental y bienestar ');
    component.rename();

    expect(renameCalls).toEqual([{ slug: 'salud-mental', title: 'Salud mental y bienestar' }]);
    expect(component.tags()[0]).toEqual(buildTag({ title: 'Salud mental y bienestar', aliases: ['crisis'] }));
    expect(component.renameTarget()).toBe('');
    expect(toasts).toEqual(['ok: Etiqueta renombrada: Salud mental y bienestar.']);
  });

  it('no llama a la API con un título igual al actual ni con uno demasiado corto', () => {
    const component = setup();
    component.startRename(component.tags()[0]);
    component.renameDraft.set('S');
    component.rename();
    expect(renameCalls).toEqual([]);
    expect(component.renameTarget()).toBe('salud-mental');

    component.renameDraft.set('Salud mental');
    component.rename();
    expect(renameCalls).toEqual([]);
    expect(component.renameTarget()).toBe('');
  });
});
