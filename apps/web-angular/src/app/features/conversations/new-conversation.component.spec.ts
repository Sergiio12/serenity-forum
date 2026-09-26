import { TestBed } from '@angular/core/testing';
import { HttpClientTestingModule, HttpTestingController } from '@angular/common/http/testing';
import { ActivatedRoute, convertToParamMap, provideRouter } from '@angular/router';

import { NewConversationComponent } from './new-conversation.component';
import { AuthStore } from '../../core/auth-store';

describe('NewConversationComponent', () => {
  let http: HttpTestingController;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [NewConversationComponent, HttpClientTestingModule],
      providers: [
        provideRouter([]),
        {
          provide: ActivatedRoute,
          useValue: { snapshot: { queryParamMap: convertToParamMap({}) } },
        },
        { provide: AuthStore, useValue: { user: () => ({ username: 'paso_a_paso' }) } },
      ],
    }).compileComponents();
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  const create = (members: Array<{ username: string }> = []): NewConversationComponent => {
    const fixture = TestBed.createComponent(NewConversationComponent);
    fixture.detectChanges();
    http.expectOne('/api/members?page=0&size=50&sort=points')
      .flush({ items: members, page: 0, size: 50, totalElements: members.length, totalPages: 1 });
    return fixture.componentInstance;
  };

  it('the suggested recipients never include the sender', () => {
    const component = create([{ username: 'nube_tinta' }, { username: 'paso_a_paso' }, { username: 'admin' }]);
    expect(component.directory().map((m) => m.username)).toEqual(['nube_tinta', 'admin']);
  });

  it('appends member chips instead of replacing the recipient list', () => {
    const component = create();
    component.addRecipient('nube_tinta');
    component.addRecipient('apuntes_y_cafe');
    expect(component.recipients()).toBe('nube_tinta, apuntes_y_cafe');
  });

  it('does not duplicate a recipient that is already in the list', () => {
    const component = create();
    component.addRecipient('nube_tinta');
    component.addRecipient('nube_tinta');
    component.addRecipient(' admin ');
    component.addRecipient('admin');
    expect(component.recipients()).toBe('nube_tinta, admin');
  });

  it('recognizes recipients written by hand, with or without spaces', () => {
    const component = create();
    component.recipients.set('nube_tinta ,  apuntes_y_cafe');
    expect(component.hasRecipient('nube_tinta')).toBe(true);
    expect(component.hasRecipient('apuntes_y_cafe')).toBe(true);
    expect(component.hasRecipient('otra_persona')).toBe(false);
  });

  it('explica antes de enviar: más de cinco destinatarios, repetidos o un mensaje demasiado largo', () => {
    const component = create();
    component.title.set('Asunto válido');
    component.message.set('Hola a todos.');

    component.recipients.set('a1, a2, a3, a4, a5, a6');
    component.send();
    expect(component.error()).toBe('Una conversación admite como mucho 5 destinatarios.');

    component.recipients.set('nube_tinta, Nube_Tinta');
    component.send();
    expect(component.error()).toBe('«Nube_Tinta» aparece repetido entre los destinatarios.');

    component.recipients.set('nube_tinta');
    component.message.set('x'.repeat(5001));
    component.send();
    expect(component.error()).toBe('El mensaje supera los 5000 caracteres.');
    http.expectNone('/api/conversations');
  });

  it('un rechazo de la API se muestra con su detalle en el formulario, no con una suposición', () => {
    const component = create();
    component.recipients.set('nube_tinta');
    component.title.set('Asunto válido');
    component.message.set('Hola.');
    component.send();

    http.expectOne('/api/conversations').flush(
      { type: 'about:blank', title: 'Forbidden', status: 403, detail: 'nube_tinta no acepta conversaciones privadas.' },
      { status: 403, statusText: 'Forbidden' },
    );
    expect(component.sending()).toBe(false);
    expect(component.error()).toBe('nube_tinta no acepta conversaciones privadas.');

    component.send();
    http.expectOne('/api/conversations').flush(
      { detail: 'La petición contiene campos inválidos.', errors: ['title: el asunto debe tener entre 3 y 150 caracteres'] },
      { status: 400, statusText: 'Bad Request' },
    );
    expect(component.error()).toBe('El asunto debe tener entre 3 y 150 caracteres.');
  });

  it('keeps recipients already present and appends the new one at the end', () => {
    const component = create();
    component.recipients.set('nube_tinta');
    component.addRecipient('apuntes_y_cafe');
    expect(component.recipients()).toBe('nube_tinta, apuntes_y_cafe');
  });
});
