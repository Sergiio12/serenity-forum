import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { Router, RouterLink, provideRouter } from '@angular/router';

import { MemberCardService } from '../../core/member-card.service';
import { MemberCard } from '../../core/models/api.models';
import { MemberHoverDirective } from './member-hover.directive';
import { MemberHoverOutletComponent } from './member-hover-outlet.component';

const CARD: MemberCard = {
  username: 'nube_tinta', role: 'MEMBER', title: 'Miembro activo', trophyPoints: 20, postCount: 34,
  likesReceived: 5, staff: false, online: false, createdAt: '2020-06-08T00:00:00Z', banned: false,
  mutedUntil: null, lastSeenAt: null,
};

@Component({
  standalone: true,
  imports: [MemberHoverDirective, RouterLink, MemberHoverOutletComponent],
  template: `
    <a class="username" [routerLink]="['/miembros', card().username]" [appMemberCard]="card()">{{ card().username }}</a>
    <app-member-hover-outlet />
  `,
})
class HostComponent {
  readonly card = signal<MemberCard | string>(CARD);
}

describe('MemberHoverDirective', () => {
  function mount() {
    TestBed.configureTestingModule({
      imports: [HostComponent],
      providers: [provideRouter([{ path: 'miembros/:username', component: HostComponent }]), provideHttpClient(), provideHttpClientTesting()],
    });
    const fixture = TestBed.createComponent(HostComponent);
    fixture.detectChanges();
    const router = TestBed.inject(Router);
    const navigate = jest.spyOn(router, 'navigateByUrl');
    const link = fixture.nativeElement.querySelector('a.username') as HTMLAnchorElement;
    return { fixture, service: TestBed.inject(MemberCardService), http: TestBed.inject(HttpTestingController), navigate, link };
  }

  afterEach(() => TestBed.inject(HttpTestingController).verify());

  it('a plain click pins the card and moves focus into it (U-78)', async () => {
    const { fixture, service, http, navigate, link } = mount();
    link.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, button: 0, detail: 1 }));
    fixture.detectChanges();
    expect(navigate).not.toHaveBeenCalled();
    expect(service.popup()?.pinned).toBe(true);
    expect(service.popup()?.username).toBe('nube_tinta');
    const layer = fixture.nativeElement.querySelector('.hover-layer') as HTMLElement;
    expect(layer).not.toBeNull();
    await fixture.whenStable();
    expect(document.activeElement).toBe(layer);
    http.expectOne((r) => r.url.endsWith('/api/members/nube_tinta')).flush({}, { status: 500, statusText: 'x' });

    // A second click on the same name closes it again.
    link.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, button: 0, detail: 1 }));
    expect(service.popup()).toBeNull();
    fixture.destroy();
  });

  it('a Ctrl/Cmd/middle click keeps the native navigation to the profile', () => {
    const { fixture, service, navigate, link } = mount();
    link.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, button: 0, ctrlKey: true }));
    expect(service.popup()).toBeNull();
    link.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, button: 1 }));
    expect(service.popup()).toBeNull();
    // routerLink ignores modified clicks on purpose, so the browser opens a tab; nothing to assert on the router.
    expect(navigate).not.toHaveBeenCalled();
    fixture.destroy();
  });

  it('Enter on the name opens the card and moves the focus into it; Escape returns it', async () => {
    const { fixture, service, http, link } = mount();
    link.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, button: 0, detail: 0 }));
    fixture.detectChanges();
    await fixture.whenStable();
    http.expectOne((r) => r.url.endsWith('/api/members/nube_tinta')).flush({}, { status: 500, statusText: 'x' });
    const layer = fixture.nativeElement.querySelector('.hover-layer') as HTMLElement;
    expect(layer.getAttribute('role')).toBe('dialog');
    expect(document.activeElement).toBe(layer);

    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    expect(service.popup()).toBeNull();
    expect(document.activeElement).toBe(link);
    fixture.destroy();
  });
});
