import { ComponentFixture, TestBed } from '@angular/core/testing';
import { HttpClientTestingModule, HttpTestingController } from '@angular/common/http/testing';
import { provideRouter } from '@angular/router';

import { StaffNotesComponent } from './staff-notes.component';
import { MemberNote } from '../../core/models/api.models';

const note = (id: number, text: string): MemberNote => ({
  id, note: text, authorUsername: 'EquipoSerenidad', createdAt: '2026-10-01T10:00:00Z',
} as MemberNote);

describe('StaffNotesComponent — notas privadas del equipo', () => {
  let fixture: ComponentFixture<StaffNotesComponent>;
  let http: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      imports: [StaffNotesComponent, HttpClientTestingModule],
      providers: [provideRouter([])],
    });
    http = TestBed.inject(HttpTestingController);
    fixture = TestBed.createComponent(StaffNotesComponent);
    fixture.componentRef.setInput('username', 'nube_tinta');
    fixture.detectChanges();
  });

  afterEach(() => http.verify());

  it('carga las notas del miembro que recibe y vuelve a cargarlas si cambia', () => {
    http.expectOne('/api/moderation/users/nube_tinta/notes').flush([note(1, 'Acordamos pausa de una semana.')]);
    fixture.detectChanges();
    expect((fixture.nativeElement as HTMLElement).textContent).toContain('Acordamos pausa de una semana.');

    fixture.componentRef.setInput('username', 'piano_y_lluvia');
    fixture.detectChanges();
    http.expectOne('/api/moderation/users/piano_y_lluvia/notes').flush([]);
    fixture.detectChanges();
    expect((fixture.nativeElement as HTMLElement).textContent).toContain('Sin notas sobre este miembro todavía.');
  });

  it('guarda una nota recortada, la pone primero y vacía el borrador; una vacía no sale', () => {
    http.expectOne('/api/moderation/users/nube_tinta/notes').flush([note(1, 'Primera')]);
    const component = fixture.componentInstance;

    component.draft.set('   ');
    component.add();
    http.expectNone('/api/moderation/users/nube_tinta/notes');

    component.draft.set('  Pidió que no se le mencione en público.  ');
    component.add();
    const request = http.expectOne((r) => r.method === 'POST' && r.url === '/api/moderation/users/nube_tinta/notes');
    expect(request.request.body).toEqual({ note: 'Pidió que no se le mencione en público.' });
    request.flush(note(2, 'Pidió que no se le mencione en público.'));

    expect(component.notes().map((n) => n.id)).toEqual([2, 1]);
    expect(component.draft()).toBe('');
    expect(component.busy()).toBe(false);
  });

  it('quita la nota de la lista cuando el servidor la borra', () => {
    http.expectOne('/api/moderation/users/nube_tinta/notes').flush([note(1, 'Primera'), note(2, 'Segunda')]);
    fixture.componentInstance.remove(1);
    http.expectOne((r) => r.method === 'DELETE').flush(null);
    expect(fixture.componentInstance.notes().map((n) => n.id)).toEqual([2]);
  });
});
