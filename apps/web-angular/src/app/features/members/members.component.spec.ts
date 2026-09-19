import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { of, throwError } from 'rxjs';

import { MembersComponent } from './members.component';
import { ForumApi } from '../../core/forum-api.service';
import { MemberCard, Page } from '../../core/models/api.models';

type MembersCall = { page: number; size: number; sort: string };

const buildCard = (over: Partial<MemberCard> = {}): MemberCard => ({
  username: 'nube_tinta',
  role: 'MEMBER',
  title: 'Veterana',
  trophyPoints: 40,
  postCount: 21,
  likesReceived: 12,
  staff: false,
  online: false,
  createdAt: '2024-02-01T10:00:00Z',
  banned: false,
  ...over,
});

const buildPage = (items: MemberCard[]): Page<MemberCard> => ({
  items,
  page: 0,
  size: 20,
  totalElements: items.length,
  totalPages: 1,
});

describe('MembersComponent — directorio de miembros', () => {
  let fixture: ComponentFixture<MembersComponent>;
  let calls: MembersCall[];
  let response: Page<MemberCard> | { fail: true };

  const setup = () => {
    TestBed.configureTestingModule({
      imports: [MembersComponent],
      providers: [
        provideRouter([]),
        {
          provide: ForumApi,
          useValue: {
            members: (page: number, size: number, sort: string) => {
              calls.push({ page, size, sort });
              return 'fail' in response ? throwError(() => new Error('500')) : of(response);
            },
          },
        },
      ],
    });
    fixture = TestBed.createComponent(MembersComponent);
    fixture.detectChanges();
    return fixture.componentInstance;
  };

  beforeEach(() => {
    calls = [];
    response = buildPage([buildCard(), buildCard({ username: 'Eva', role: 'STAFF', staff: true })]);
  });

  it('arranca ordenado por puntos de trofeo y pinta el listado', () => {
    setup();
    const el: HTMLElement = fixture.nativeElement;

    expect(calls).toEqual([{ page: 0, size: 20, sort: 'points' }]);
    expect(el.querySelector('.member-row, .result-row, li, .board-row')).toBeTruthy();
    expect(el.textContent).toContain('nube_tinta');
    expect(el.textContent).toContain('Eva');
  });

  it('cambiar de pestaña reordena y vuelve a la primera página', () => {
    const component = setup();
    component.sortBy('likes');
    component.sortBy('newest');

    expect(calls.at(-1)).toEqual({ page: 0, size: 20, sort: 'newest' });
    fixture.detectChanges();
    const buttons = Array.from(
      fixture.nativeElement.querySelectorAll<HTMLButtonElement>('.sort-tabs button'));
    const active = buttons.find((b) => b.classList.contains('active'));
    expect(active!.textContent!.trim()).toBe('Más nuevos');
    expect(active!.getAttribute('aria-pressed')).toBe('true');
  });

  it('la paginación conserva el orden activo', () => {
    const component = setup();
    component.sortBy('posts');
    component.goToPage(2);

    expect(calls.at(-1)).toEqual({ page: 2, size: 20, sort: 'posts' });
  });

  it('el fallo entra en estado de error y Reintentar repite la consulta', () => {
    response = { fail: true };
    const component = setup();
    fixture.detectChanges();

    expect(component.failed()).toBe(true);
    expect(fixture.nativeElement.querySelector('.empty-state')!.textContent)
      .toContain('No pudimos cargar el directorio de miembros');

    response = buildPage([buildCard()]);
    fixture.nativeElement.querySelector<HTMLButtonElement>('.empty-state button')!.click();
    fixture.detectChanges();

    expect(calls.length).toBe(2);
    expect(component.failed()).toBe(false);
    expect(fixture.nativeElement.textContent).toContain('nube_tinta');
  });

  it('el directorio vacío muestra el estado de comunidad nueva', () => {
    response = buildPage([]);
    setup();
    fixture.detectChanges();

    expect(fixture.nativeElement.querySelector('.empty-state')!.textContent)
      .toContain('Aún no hay miembros por estos lares');
  });
});
