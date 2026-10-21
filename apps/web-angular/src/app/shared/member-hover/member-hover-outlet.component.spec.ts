import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';

import { MemberCardService } from '../../core/member-card.service';
import { MemberHoverOutletComponent } from './member-hover-outlet.component';

describe('MemberHoverOutletComponent', () => {
  function mount() {
    TestBed.configureTestingModule({
      imports: [MemberHoverOutletComponent],
      providers: [provideRouter([]), provideHttpClient(), provideHttpClientTesting()],
    });
    const fixture = TestBed.createComponent(MemberHoverOutletComponent);
    const service = TestBed.inject(MemberCardService);
    const anchor = document.createElement('a');
    document.body.appendChild(anchor);
    service.openPinned('nube_tinta', anchor);
    fixture.detectChanges();
    return { fixture, service, layer: fixture.nativeElement.querySelector('.hover-layer') as HTMLElement };
  }

  it('scrolling inside the card keeps it open; scrolling the page closes it', () => {
    const { fixture, service, layer } = mount();
    expect(layer).not.toBeNull();
    expect(layer.style.maxHeight).toMatch(/px$/);

    layer.dispatchEvent(new Event('scroll', { bubbles: true }));
    expect(service.popup()).not.toBeNull();

    document.dispatchEvent(new Event('scroll', { bubbles: true }));
    expect(service.popup()).toBeNull();
    fixture.destroy();
  });

  it('Escape closes the pinned card', () => {
    const { fixture, service } = mount();
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    expect(service.popup()).toBeNull();
    fixture.destroy();
  });
});
