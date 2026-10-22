import { ComponentFixture, TestBed } from '@angular/core/testing';
import { HttpClientTestingModule, HttpTestingController } from '@angular/common/http/testing';
import { provideRouter } from '@angular/router';

import { ThreadMapComponent } from './thread-map.component';
import { MemberCard, ThreadSummary } from '../../core/models/api.models';

const card = (username: string): MemberCard => ({
  username,
  role: 'MEMBER',
  title: 'Miembro',
  trophyPoints: 0,
  postCount: 3,
  likesReceived: 0,
  staff: false,
  online: false,
  createdAt: '2026-01-01T00:00:00Z',
  banned: false,
});

const summary = (): ThreadSummary => ({
  replies: 5,
  participants: 8,
  views: 120,
  reactions: 4,
  createdAt: '2026-09-01T10:00:00Z',
  lastPostAt: '2026-09-20T10:00:00Z',
  topPosters: [
    { member: card('piano_y_lluvia'), posts: 3 },
    { member: card('paso_a_paso'), posts: 2 },
  ],
  popularPosts: [
    { postId: 41, postKey: 'k-41', author: 'piano_y_lluvia', excerpt: 'Lo que a mí me funciona…', reactions: 3,
      createdAt: '2026-09-10T10:00:00Z' },
    { postId: 42, postKey: null, author: 'paso_a_paso', excerpt: 'Sin clave pública', reactions: 1,
      createdAt: '2026-09-11T10:00:00Z' },
  ],
});

describe('ThreadMapComponent — mapa del hilo', () => {
  let fixture: ComponentFixture<ThreadMapComponent>;
  let http: HttpTestingController;

  const create = (replyCount: number) => {
    TestBed.configureTestingModule({
      imports: [ThreadMapComponent, HttpClientTestingModule],
      providers: [provideRouter([])],
    });
    http = TestBed.inject(HttpTestingController);
    fixture = TestBed.createComponent(ThreadMapComponent);
    fixture.componentRef.setInput('threadRef', 'clave-hilo');
    fixture.componentRef.setInput('replyCount', replyCount);
    fixture.detectChanges();
    return fixture.componentInstance;
  };

  afterEach(() => http.verify());

  it('un hilo corto no pide mapa ni pinta nada', () => {
    create(1);
    http.expectNone('/api/threads/clave-hilo/summary');
    expect((fixture.nativeElement as HTMLElement).querySelector('.thread-map')).toBeNull();
  });

  it('la tira resume el hilo y al desplegarla aparecen participantes y mensajes destacados', () => {
    create(5);
    http.expectOne('/api/threads/clave-hilo/summary').flush(summary());
    fixture.detectChanges();
    const el: HTMLElement = fixture.nativeElement;

    const strip = el.querySelector<HTMLButtonElement>('.map-strip')!;
    expect(strip.textContent).toContain('Respuestas');
    expect(strip.textContent).toContain('5');
    expect(strip.textContent).toContain('Participantes');
    expect(strip.textContent).toContain('8');
    expect(strip.getAttribute('aria-expanded')).toBe('false');
    // Nombre legible para el lector (el texto visual se oculta: iría todo seguido) y nada de bloque dentro del botón.
    expect(strip.getAttribute('aria-label')).toBe('Mapa del hilo: respuestas: 5; participantes: 8; vistas: 120; reacciones: 4');
    expect(strip.querySelector('dl, div, p, ul')).toBeNull();
    expect(el.querySelectorAll('.map-faces app-avatar')).toHaveLength(2);
    expect(el.querySelector('.map-body')).toBeNull();

    strip.click();
    fixture.detectChanges();
    expect(strip.getAttribute('aria-expanded')).toBe('true');
    expect(strip.getAttribute('aria-label')).toContain('Cerrar mapa: respuestas: 5');
    const people = Array.from(el.querySelectorAll('.map-people li')).map((li) => li.textContent!.replace(/\s+/g, ' ').trim());
    expect(people[0]).toContain('piano_y_lluvia');
    expect(people[0]).toContain('3 mensajes');
    expect(el.querySelector('.map-more')!.textContent).toContain('y 6 más');
    expect(el.querySelectorAll('.map-popular li')).toHaveLength(2);
    expect(el.querySelector('.map-popular .map-excerpt')!.textContent).toContain('Lo que a mí me funciona');
    expect(el.querySelector('.map-popular .map-meta strong')!.textContent).toBe('3');
  });

  it('pulsar un mensaje destacado pide el salto con su clave, o con su id si no la tiene', () => {
    const component = create(5);
    const jumps: string[] = [];
    component.jump.subscribe((key) => jumps.push(key));
    http.expectOne('/api/threads/clave-hilo/summary').flush(summary());
    fixture.detectChanges();
    const el: HTMLElement = fixture.nativeElement;
    el.querySelector<HTMLButtonElement>('.map-strip')!.click();
    fixture.detectChanges();

    const buttons = el.querySelectorAll<HTMLButtonElement>('.map-jump');
    buttons[0].click();
    buttons[1].click();
    expect(jumps).toEqual(['k-41', '42']);
  });

  it('si el mapa falla, el hilo sigue sin él', () => {
    create(5);
    http.expectOne('/api/threads/clave-hilo/summary').flush('', { status: 500, statusText: 'Error' });
    fixture.detectChanges();
    expect((fixture.nativeElement as HTMLElement).querySelector('.thread-map')).toBeNull();
  });
});
