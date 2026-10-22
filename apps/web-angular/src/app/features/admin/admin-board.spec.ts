import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { of, throwError } from 'rxjs';

import { AdminComponent } from './admin.component';
import { ForumApi } from '../../core/forum-api.service';
import { ModerationApi } from '../../core/moderation-api.service';
import { SafetyApi } from '../../core/safety-api.service';
import { AuthStore } from '../../core/auth-store';
import { FeedbackService } from '../../core/feedback.service';
import { ConfirmService } from '../../core/confirm.service';

describe('AdminComponent — estructura del foro', () => {
  let fixture: ComponentFixture<AdminComponent>;
  let treeLoads: number;
  let forumsCalls: Array<{ parent: string; name: string; description: string }>;
  let categoriesCalls: Array<{ name: string; description: string }>;
  let apiFail: boolean;
  let toasts: string[];

  const boot = (): AdminComponent => {
    fixture = TestBed.createComponent(AdminComponent);
    fixture.detectChanges();
    return fixture.componentInstance;
  };

  beforeEach(() => {
    treeLoads = 0;
    forumsCalls = [];
    categoriesCalls = [];
    apiFail = false;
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
            members: () => of({ items: [], page: 0, size: 30, totalElements: 0, totalPages: 0 }),
            search: () => of({ members: { items: [], page: 0, size: 30, totalElements: 0, totalPages: 0 }, threads: [], posts: [] }),
            categories: () => {
              treeLoads += 1;
              return of([]);
            },
            site: () => of({ siteName: 'Serenity', tagline: '', registrationOpen: true, rulesText: '', accessMode: 'PUBLIC' }),
            createForum: (parent: string, name: string, description: string) => {
              forumsCalls.push({ parent, name, description });
              return apiFail ? throwError(() => new Error('500')) : of({});
            },
            createCategory: (name: string, description: string) => {
              categoriesCalls.push({ name, description });
              return apiFail ? throwError(() => new Error('500')) : of({});
            },
          },
        },
        { provide: AuthStore, useValue: { isAdmin: () => true, isStaff: () => true, isAuthenticated: () => true, user: () => null } },
        { provide: FeedbackService, useValue: { error: (m: string) => toasts.push('error: ' + m), info: (m: string) => toasts.push('info: ' + m), success: (m: string) => toasts.push('success: ' + m) } },
        { provide: ConfirmService, useValue: { confirm: () => Promise.resolve(true) } },
      ],
    }).compileComponents();
  });

  it('crear un foro exige padre y nombre de 3+ letras sin tocar la red', async () => {
    const component = boot();

    component.newForumParent.set('');
    component.newForumName.set('Auxilio mutuo');
    await component.createForum();
    expect(forumsCalls).toEqual([]);
    expect(toasts).toEqual(['error: Elige un foro padre y un nombre de al menos 3 letras.']);

    toasts = [];
    component.newForumParent.set('espacios-de-apoyo');
    component.newForumName.set('ax'); // 2 letras
    await component.createForum();
    expect(forumsCalls).toEqual([]);
  });

  it('crear un foro válido recorta, limpia el formulario y repide el árbol', async () => {
    const component = boot();
    component.newForumParent.set('espacios-de-apoyo');
    component.newForumName.set('  Auxilio mutuo  ');
    component.newForumDescription.set('  un desahogo seguro  ');
    treeLoads = 0;

    await component.createForum();

    expect(forumsCalls).toEqual([{ parent: 'espacios-de-apoyo', name: 'Auxilio mutuo', description: 'un desahogo seguro' }]);
    expect(component.newForumName()).toBe('');
    expect(component.newForumDescription()).toBe('');
    expect(treeLoads).toBe(1);
    expect(toasts).toEqual([]);
  });

  it('un fallo al crear el foro avisa pero conserva lo escrito', async () => {
    const component = boot();
    component.newForumParent.set('espacios-de-apoyo');
    component.newForumName.set('Auxilio mutuo');
    treeLoads = 0;
    apiFail = true;

    await component.createForum();

    expect(toasts).toEqual(['error: No se pudo crear el foro.']);
    expect(component.newForumName()).toBe('Auxilio mutuo'); // no se pierde el borrador
    expect(treeLoads).toBe(0);
  });

  it('crear una categoría valida, viaja recortada, limpia y repide el árbol', () => {
    const component = boot();
    component.newCategoryName.set('ab');
    component.createCategory();
    expect(categoriesCalls).toEqual([]);
    expect(toasts).toEqual(['error: El nombre de la categoría es demasiado corto.']);

    toasts = [];
    component.newCategoryName.set('  Espacios de apoyo  ');
    component.newCategoryDescription.set('  terapias cortas  ');
    treeLoads = 0;
    component.createCategory();

    expect(categoriesCalls).toEqual([{ name: 'Espacios de apoyo', description: 'terapias cortas' }]);
    expect(component.newCategoryName()).toBe('');
    expect(treeLoads).toBe(1);

    toasts = [];
    apiFail = true;
    component.newCategoryName.set('Siguiente sección');
    component.createCategory();
    expect(toasts).toEqual(['error: No se pudo crear la categoría.']);
    expect(component.newCategoryName()).toBe('Siguiente sección');
  });
});
