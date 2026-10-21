import { ComponentFixture, TestBed } from '@angular/core/testing';

import { IllustrationComponent } from './illustration.component';

describe('IllustrationComponent', () => {
  let fixture: ComponentFixture<IllustrationComponent>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({ imports: [IllustrationComponent] }).compileComponents();
    fixture = TestBed.createComponent(IllustrationComponent);
  });

  it('dibuja la ilustración pedida como SVG en línea y decorativo', () => {
    fixture.componentRef.setInput('name', 'seedling');
    fixture.detectChanges();
    const host: HTMLElement = fixture.nativeElement;
    expect(host.getAttribute('aria-hidden')).toBe('true');
    expect(host.querySelector('svg')?.getAttribute('viewBox')).toBe('0 0 160 180');
  });

  it('cada nombre tiene su dibujo', () => {
    for (const name of ['sprig', 'seedling', 'calm'] as const) {
      fixture.componentRef.setInput('name', name);
      fixture.detectChanges();
      expect(fixture.nativeElement.querySelectorAll('path, circle').length).toBeGreaterThan(3);
    }
  });
});
