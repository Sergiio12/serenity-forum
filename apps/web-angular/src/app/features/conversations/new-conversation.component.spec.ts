import { WritableSignal, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { HttpClientTestingModule, HttpTestingController } from '@angular/common/http/testing';
import { ActivatedRoute, Router, convertToParamMap, provideRouter } from '@angular/router';

import { NewConversationComponent } from './new-conversation.component';
import { AuthStore } from '../../core/auth-store';

describe('NewConversationComponent', () => {
  let http: HttpTestingController;
  let fixture: ComponentFixture<NewConversationComponent>;
  let epoch: WritableSignal<number>;
  let token: WritableSignal<string | null>;
  let redirectGuest: jest.Mock;

  beforeEach(async () => {
    epoch = signal(0);
    token = signal<string | null>('test-session');
    redirectGuest = jest.fn();
    await TestBed.configureTestingModule({
      imports: [NewConversationComponent, HttpClientTestingModule],
      providers: [
        provideRouter([]),
        {
          provide: ActivatedRoute,
          useValue: { snapshot: { queryParamMap: convertToParamMap({}) } },
        },
        { provide: AuthStore, useValue: {
          user: () => ({ username: 'paso_a_paso' }), sessionEpoch: epoch, token, redirectGuestToLogin: redirectGuest,
        } },
      ],
    }).compileComponents();
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  const create = (members: Array<{ username: string }> = []): NewConversationComponent => {
    fixture = TestBed.createComponent(NewConversationComponent);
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

  it('los chips detectan destinatarios escritos con otra combinación de mayúsculas', () => {
    const component = create();
    component.recipients.set('Nube_Tinta');
    expect(component.hasRecipient('nube_tinta')).toBe(true);
    component.addRecipient('nube_tinta');
    expect(component.recipients()).toBe('Nube_Tinta');
  });

  it('no crea dos conversaciones mientras el primer envío sigue pendiente', () => {
    const component = create();
    component.recipients.set('nube_tinta');
    component.title.set('Un asunto');
    component.message.set('Hola.');
    component.send();
    component.send();
    const request = http.expectOne('/api/conversations');
    expect(request.request.method).toBe('POST');
    request.flush({ detail: 'Error temporal.' }, { status: 503, statusText: 'Unavailable' });
    expect(component.sending()).toBe(false);
  });

  it('abre la conversación recién enviada si el formulario no cambió', () => {
    const component = create();
    const navigate = jest.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
    component.recipients.set('nube_tinta');
    component.title.set('Un asunto');
    component.message.set('Hola.');
    component.send();
    http.expectOne('/api/conversations').flush({ id: 7, publicKey: 'clave-publica' });
    expect(navigate).toHaveBeenCalledWith(['/mensajes', 'clave-publica']);
  });

  it('conserva las ediciones hechas durante el envío y enlaza la conversación ya creada', () => {
    const component = create();
    const navigate = jest.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
    component.recipients.set('nube_tinta');
    component.title.set('Un asunto');
    component.message.set('Primer mensaje.');
    component.send();
    component.message.set('Otro texto que todavía estoy escribiendo.');
    http.expectOne('/api/conversations').flush({ id: 7, publicKey: 'clave-publica' });
    fixture.detectChanges();
    expect(navigate).not.toHaveBeenCalled();
    expect(component.sending()).toBe(false);
    expect(component.message()).toBe('Otro texto que todavía estoy escribiendo.');
    expect(fixture.nativeElement.querySelector('[role="status"]').textContent).toContain('cambios posteriores');
    expect(fixture.nativeElement.querySelector('.actions a').getAttribute('href')).toBe('/mensajes/clave-publica');
    component.send();
    http.expectNone('/api/conversations');
    fixture.nativeElement.querySelector('.actions button').click();
    expect(component.sentRef()).toBeNull();
    expect(component.message()).toBe('Otro texto que todavía estoy escribiendo.');
  });

  it('mantiene el foco en el botón cuando ofrece preparar otra conversación', () => {
    const component = create();
    component.recipients.set('nube_tinta');
    component.title.set('Un asunto');
    component.message.set('Hola.');
    const button: HTMLButtonElement = fixture.nativeElement.querySelector('.actions button');
    button.focus();
    button.click();
    component.message.set('Texto editado mientras esperaba.');
    http.expectOne('/api/conversations').flush({ id: 7, publicKey: 'clave-publica' });
    fixture.detectChanges();
    expect(document.activeElement).toBe(button);
    expect(button.textContent).toContain('Preparar otra conversación');
  });

  it('si no se puede abrir automáticamente, mantiene un enlace a la conversación enviada', async () => {
    const component = create();
    jest.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(false);
    component.recipients.set('nube_tinta');
    component.title.set('Un asunto');
    component.message.set('Hola.');
    component.send();
    http.expectOne('/api/conversations').flush({ id: 7, publicKey: 'clave-publica' });
    await fixture.whenStable();
    fixture.detectChanges();
    expect(component.sending()).toBe(false);
    expect(fixture.nativeElement.querySelector('[role="status"]').textContent).toContain('La conversación se ha enviado.');
    expect(fixture.nativeElement.querySelector('[role="status"]').textContent).not.toContain('cambios posteriores');
    expect(fixture.nativeElement.querySelector('.actions a').getAttribute('href')).toBe('/mensajes/clave-publica');
  });

  it('salir del formulario cancela la escucha y no redirige al llegar una respuesta tardía', () => {
    const component = create();
    const navigate = jest.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
    component.recipients.set('nube_tinta');
    component.title.set('Un asunto');
    component.message.set('Hola.');
    component.send();
    const request = http.expectOne('/api/conversations');
    fixture.destroy();
    expect(request.cancelled).toBe(true);
    expect(navigate).not.toHaveBeenCalled();
  });

  it('un cambio de sesión invalida la respuesta y borra el formulario privado', () => {
    const component = create();
    const navigate = jest.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
    component.recipients.set('nube_tinta');
    component.title.set('Un asunto');
    component.message.set('Texto de la sesión anterior');
    component.send();
    token.set('otra-sesion');
    epoch.set(1);
    http.expectOne('/api/conversations').flush({ id: 7, publicKey: 'clave-publica' });
    fixture.detectChanges();
    expect(navigate).not.toHaveBeenCalled();
    expect(component.recipients()).toBe('');
    expect(component.title()).toBe('');
    expect(component.message()).toBe('');
    expect(component.sending()).toBe(false);
  });

  it('una sesión cerrada va al acceso sin enviar ni mostrar errores', () => {
    const component = create();
    component.recipients.set('nube_tinta');
    component.title.set('Un asunto');
    component.message.set('Hola.');
    token.set(null);
    epoch.set(1);
    component.send();
    http.expectNone('/api/conversations');
    expect(redirectGuest).toHaveBeenCalledTimes(1);
    expect(component.error()).toBeNull();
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
