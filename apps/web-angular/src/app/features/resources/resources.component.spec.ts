import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ActivatedRoute, convertToParamMap, provideRouter } from '@angular/router';
import { of, throwError } from 'rxjs';

import { AuthStore } from '../../core/auth-store';
import { ConfirmService } from '../../core/confirm.service';
import { FeedbackService } from '../../core/feedback.service';
import { ForumApi } from '../../core/forum-api.service';
import { MemberCardService } from '../../core/member-card.service';
import { Category, ForumResource, MemberCard } from '../../core/models/api.models';
import { ResourcesComponent } from './resources.component';

const author: MemberCard = {
  username: 'EquipoSerenidad',
  role: 'STAFF',
  title: 'Equipo',
  trophyPoints: 100,
  postCount: 20,
  likesReceived: 40,
  staff: true,
  online: true,
  createdAt: '2024-01-01T00:00:00Z',
  banned: false,
  mutedUntil: null,
  lastSeenAt: null,
};

const category: Category = {
  slug: 'guias',
  name: 'Guías y recursos',
  description: 'Referencias útiles.',
  threadsCount: 4,
  messagesCount: 8,
  latestPost: null,
};

const resource: ForumResource = {
  publicKey: 'resource-key',
  categorySlug: 'guias',
  categoryName: 'Guías y recursos',
  title: 'Respirar durante una pausa',
  summary: 'Una guía breve para volver al presente.',
  body: 'Apoya los pies y deja que la respiración encuentre su ritmo.',
  externalUrl: 'https://www.example.org/respirar',
  author,
  createdAt: '2030-05-01T12:00:00Z',
  updatedAt: null,
};

describe('ResourcesComponent — wiki ligera por foro', () => {
  let fixture: ComponentFixture<ResourcesComponent>;
  let staff: boolean;
  let resourceFails: boolean;
  let api: { category: jest.Mock; forumResources: jest.Mock; forumResource: jest.Mock };
  let feedback: { success: jest.Mock; warning: jest.Mock; error: jest.Mock };

  beforeEach(() => {
    staff = true;
    resourceFails = false;
    api = {
      category: jest.fn(() => of({ ...category, forums: [category] })),
      forumResources: jest.fn(() => resourceFails
        ? throwError(() => new Error('offline'))
        : of({ items: [resource], page: 0, size: 20, totalElements: 1, totalPages: 1 })),
      forumResource: jest.fn(() => of(resource)),
    };
    feedback = { success: jest.fn(), warning: jest.fn(), error: jest.fn() };

    TestBed.configureTestingModule({
      imports: [ResourcesComponent],
      providers: [
        provideRouter([]),
        { provide: ActivatedRoute, useValue: { paramMap: of(convertToParamMap({ slug: 'guias' })) } },
        { provide: AuthStore, useValue: { isStaff: () => staff } },
        { provide: ForumApi, useValue: api },
        { provide: MemberCardService, useValue: {} },
        { provide: ConfirmService, useValue: { confirm: () => Promise.resolve(true) } },
        { provide: FeedbackService, useValue: feedback },
      ],
    });
    fixture = TestBed.createComponent(ResourcesComponent);
    fixture.detectChanges();
  });

  it('carga los recursos del foro y ofrece el editor al equipo', () => {
    const el: HTMLElement = fixture.nativeElement;

    expect(api.category).toHaveBeenCalledWith('guias');
    expect(api.forumResources).toHaveBeenCalledWith('guias');
    expect(el.textContent).toContain('Respirar durante una pausa');
    expect(el.textContent).toContain('Una guía breve para volver al presente.');
    expect(el.textContent).toContain('Nuevo recurso');
  });

  it('un visitante puede leer pero no ve controles de edición', () => {
    staff = false;
    const visitor = TestBed.createComponent(ResourcesComponent);
    visitor.detectChanges();
    const el: HTMLElement = visitor.nativeElement;

    expect(el.textContent).toContain('Respirar durante una pausa');
    expect(el.textContent).not.toContain('Nuevo recurso');
    expect(el.querySelector('button[aria-label="Editar recurso"]')).toBeNull();
  });

  it('valida el formulario antes de crear una página', () => {
    const component = fixture.componentInstance;
    component.openCreate();
    component.title = 'Sin cuerpo';
    component.summary = 'Resumen';
    component.save();

    expect(feedback.warning).toHaveBeenCalled();
  });

  it('muestra reintento cuando falla la lectura del foro', () => {
    resourceFails = true;
    const failed = TestBed.createComponent(ResourcesComponent);
    failed.detectChanges();

    expect(failed.componentInstance.failed()).toBe(true);
    expect(failed.nativeElement.textContent).toContain('No pudimos cargar los recursos');
  });
});
