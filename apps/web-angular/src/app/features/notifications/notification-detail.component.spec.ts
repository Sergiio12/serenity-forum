import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ActivatedRoute, convertToParamMap, provideRouter } from '@angular/router';
import { BehaviorSubject, Subject, of, throwError } from 'rxjs';

import { ForumApi } from '../../core/forum-api.service';
import { AppNotification } from '../../core/models/api.models';
import { NotificationStore } from '../../core/notification-store';
import { NotificationDetailComponent } from './notification-detail.component';

const notice = (id: number, read = false): AppNotification => ({
  id, actorUsername: null, type: 'WARNING', threadId: null, threadKey: null,
  threadTitle: null, message: 'El equipo te ha enviado un aviso.', read,
  createdAt: '2026-09-15T10:00:00Z',
});

describe('NotificationDetailComponent', () => {
  let fixture: ComponentFixture<NotificationDetailComponent>;
  let params: BehaviorSubject<ReturnType<typeof convertToParamMap>>;
  let getNotice: jest.Mock;
  let markRead: jest.Mock;

  beforeEach(() => {
    params = new BehaviorSubject(convertToParamMap({ id: '8' }));
    getNotice = jest.fn().mockReturnValue(of(notice(8)));
    markRead = jest.fn();
    TestBed.configureTestingModule({
      imports: [NotificationDetailComponent],
      providers: [
        provideRouter([]),
        { provide: ActivatedRoute, useValue: { paramMap: params } },
        { provide: ForumApi, useValue: { notification: getNotice } },
        { provide: NotificationStore, useValue: { markRead } },
      ],
    });
  });

  const boot = () => {
    fixture = TestBed.createComponent(NotificationDetailComponent);
    fixture.detectChanges();
    return fixture.componentInstance;
  };

  it('abre el aviso sin destino, enseña su texto y lo marca una vez como leído', () => {
    boot();
    expect(getNotice).toHaveBeenCalledWith(8);
    expect(markRead).toHaveBeenCalledWith(8, { known: notice(8) });
    expect(fixture.nativeElement.textContent).toContain('El equipo te ha enviado un aviso.');
    expect(fixture.nativeElement.querySelector('a[href="/notificaciones"]')).not.toBeNull();
  });

  it('no vuelve a marcar una notificación que ya estaba leída', () => {
    getNotice.mockReturnValue(of(notice(8, true)));
    boot();
    expect(markRead).not.toHaveBeenCalled();
  });

  it('un aviso inexistente o ajeno muestra un estado de contenido no disponible', () => {
    getNotice.mockReturnValue(throwError(() => ({ status: 404 })));
    boot();
    expect(fixture.nativeElement.textContent).toContain('Esta notificación ya no está disponible');
    expect(markRead).not.toHaveBeenCalled();
  });

  it('no consulta la API con un identificador inválido y permite reintentar errores de red', () => {
    params.next(convertToParamMap({ id: 'abc' }));
    const component = boot();
    expect(getNotice).not.toHaveBeenCalled();
    expect(component.missing()).toBe(true);
    getNotice.mockReturnValueOnce(throwError(() => ({ status: 500 }))).mockReturnValueOnce(of(notice(9, true)));
    params.next(convertToParamMap({ id: '9' }));
    expect(component.failed()).toBe(true);
    component.load();
    expect(component.notice()?.id).toBe(9);
    expect(component.failed()).toBe(false);
  });

  it('descarta la respuesta antigua al cambiar de aviso', () => {
    const first = new Subject<AppNotification>();
    const second = new Subject<AppNotification>();
    getNotice.mockReturnValueOnce(first).mockReturnValueOnce(second);
    const component = boot();
    params.next(convertToParamMap({ id: '9' }));
    second.next(notice(9, true));
    first.next(notice(8));
    expect(component.notice()?.id).toBe(9);
    expect(markRead).not.toHaveBeenCalled();
  });
});
