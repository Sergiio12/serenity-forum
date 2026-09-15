import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { of, throwError } from 'rxjs';

import { HelpComponent } from './help.component';
import { ForumApi } from '../../core/forum-api.service';
import { SiteConfig } from '../../core/models/api.models';

const buildConfig = (rulesText: string): SiteConfig => ({ rulesText } as SiteConfig);

describe('HelpComponent — ayuda y recursos', () => {
  let fixture: ComponentFixture<HelpComponent>;
  let siteResponse: SiteConfig | { fail: true };

  const setup = () => {
    TestBed.configureTestingModule({
      imports: [HelpComponent],
      providers: [
        provideRouter([]),
        {
          provide: ForumApi,
          useValue: {
            site: () => 'fail' in siteResponse
              ? throwError(() => new Error('500'))
              : of(siteResponse),
          },
        },
      ],
    });
    fixture = TestBed.createComponent(HelpComponent);
    fixture.detectChanges();
    return fixture.componentInstance;
  };

  beforeEach(() => {
    siteResponse = buildConfig('');
  });

  it('sin normas personalizadas lista la decena prudencial por defecto', () => {
    const component = setup();
    const el: HTMLElement = fixture.nativeElement;

    expect(component.customRules()).toBe('');
    expect(el.querySelector('.rules-list')).toBeTruthy();
    expect(el.querySelectorAll('.rules-list li').length).toBe(5);
    expect(el.querySelector('.custom-rules')).toBeNull();
  });

  it('las normas escritas por la administración sustituyen a las de casa', () => {
    siteResponse = buildConfig('  1. Nur-tinte: sé amable.  ');
    const component = setup();
    const el: HTMLElement = fixture.nativeElement;

    expect(component.customRules()).toBe('1. Nur-tinte: sé amable.');
    expect(el.querySelector('.custom-rules')!.textContent).toContain('Nur-tinte');
    expect(el.querySelector('.rules-list')).toBeNull();
  });

  it('si el sitio no responde, la comunidad sigue viendo las normas de casa', () => {
    siteResponse = { fail: true };
    setup();

    expect(fixture.nativeElement.querySelectorAll('.rules-list li').length).toBe(5);
    expect(fixture.nativeElement.textContent).toContain('024'); // el banner de crisis no depende de la config
  });

  it('los teléfonos del banner y las líneas son marcables en móvil', () => {
    setup();
    const links = Array.from(fixture.nativeElement.querySelectorAll<HTMLAnchorElement>('a[href^="tel:"]'))
      .map((link) => link.getAttribute('href'));

    expect(links).toContain('tel:024');
    expect(links).toContain('tel:112');
    expect(links).toContain('tel:717003717');
  });
});
