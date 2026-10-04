import { TestBed } from '@angular/core/testing';

import { AvatarComponent } from './avatar.component';

describe('AvatarComponent', () => {
  beforeEach(() => {
    TestBed.configureTestingModule({ imports: [AvatarComponent] });
  });

  const buildFixture = (username: string, avatarUrl?: string) => {
    const fixture = TestBed.createComponent(AvatarComponent);
    fixture.componentRef.setInput('username', username);
    fixture.componentRef.setInput('size', 36);
    if (avatarUrl) {
      fixture.componentRef.setInput('avatarUrl', avatarUrl);
    }
    fixture.detectChanges();
    return fixture;
  };

  const build = (username: string) => buildFixture(username).componentInstance;

  it('derives uppercase initials from the username', () => {
    expect(build('nube_tinta').initials()).toBe('NU');
    expect(build('EquipoSerenidad').initials()).toBe('EQ');
  });

  it('keeps the same color for the same username', () => {
    expect(build('nube_tinta').background()).toBe(build('nube_tinta').background());
    expect(build('nube_tinta').background()).toContain('linear-gradient');
  });

  it('renders the public image URL when the member has one', () => {
    const fixture = buildFixture('nube_tinta', '/api/members/nube_tinta/avatar');

    const image = fixture.nativeElement.querySelector('img') as HTMLImageElement;
    expect(image).not.toBeNull();
    expect(image.src).toContain('/api/members/nube_tinta/avatar');
    expect(fixture.nativeElement.querySelector('span')).toBeNull();
  });

  it('falls back to initials when the image cannot be read', () => {
    const fixture = buildFixture('nube_tinta', '/api/members/nube_tinta/avatar');
    const image = fixture.nativeElement.querySelector('img') as HTMLImageElement;

    image.dispatchEvent(new Event('error'));
    fixture.detectChanges();

    expect(fixture.nativeElement.querySelector('img')).toBeNull();
    expect(fixture.nativeElement.querySelector('span')?.textContent.trim()).toBe('NU');
  });
});
