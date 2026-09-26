import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { NotFoundComponent } from './not-found.component';

describe('NotFoundComponent', () => {
  let fixture: ComponentFixture<NotFoundComponent>;
  let navigations: unknown[][];

  beforeEach(async () => {
    navigations = [];
    await TestBed.configureTestingModule({
      imports: [NotFoundComponent],
      providers: [provideRouter([])],
    }).compileComponents();
    const router = TestBed.inject(Router);
    jest.spyOn(router, 'navigate').mockImplementation((...args: unknown[]) => {
      navigations.push(args);
      return Promise.resolve(true);
    });
    fixture = TestBed.createComponent(NotFoundComponent);
    fixture.detectChanges();
  });

  it('ofrece la vuelta al foro, buscador y atajos a las secciones', () => {
    const el: HTMLElement = fixture.nativeElement;
    expect(el.querySelector('h1')!.textContent).toContain('día de descanso');
    expect(el.querySelector('a[href="/"]')).not.toBeNull();
    expect(el.querySelector('form[role="search"] input')).not.toBeNull();
    const shortcuts = Array.from(el.querySelectorAll('.shortcuts a')).map((a) => a.getAttribute('href'));
    expect(shortcuts).toEqual(['/novedades', '/miembros', '/ayuda']);
  });

  it('el botón de buscar está inactivo hasta que hay texto y envía a la búsqueda', () => {
    const el: HTMLElement = fixture.nativeElement;
    const button = el.querySelector<HTMLButtonElement>('form button')!;
    expect(button.disabled).toBe(true);

    fixture.componentInstance.query.set('  respirar  ');
    fixture.detectChanges();
    expect(button.disabled).toBe(false);

    el.querySelector<HTMLFormElement>('form')!.dispatchEvent(new Event('submit'));
    expect(navigations).toEqual([[['/busqueda'], { queryParams: { q: 'respirar' } }]]);
  });

  it('un envío en blanco no navega', () => {
    fixture.componentInstance.query.set('   ');
    fixture.nativeElement.querySelector('form').dispatchEvent(new Event('submit'));
    expect(navigations).toEqual([]);
  });
});
