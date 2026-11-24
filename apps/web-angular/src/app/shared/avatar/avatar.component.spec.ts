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

  it('keeps white initials at AA contrast at both ends of every avatar gradient', () => {
    // CSS HSL to relative luminance, per WCAG. Eight consecutive names cover
    // the eight deterministic hues without coupling the test to their order.
    const contrastWithWhite = (hue: number, saturation: number, lightness: number) => {
      const s = saturation / 100;
      const l = lightness / 100;
      const a = s * Math.min(l, 1 - l);
      const channel = (n: number) => {
        const k = (n + hue / 30) % 12;
        const c = l - a * Math.max(-1, Math.min(k - 3, 9 - k, 1));
        return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
      };
      return 1.05 / (0.2126 * channel(0) + 0.7152 * channel(8) + 0.0722 * channel(4) + 0.05);
    };
    const fixture = buildFixture('member0');
    const hues = new Set<number>();
    for (let i = 0; i < 8; i++) {
      fixture.componentRef.setInput('username', `member${i}`);
      fixture.detectChanges();
      const stops = [...fixture.componentInstance.background().matchAll(/hsl\((\d+), (\d+)%, (\d+)%\)/g)];
      expect(stops).toHaveLength(2);
      for (const [, hue, saturation, lightness] of stops) {
        hues.add(Number(hue));
        expect(contrastWithWhite(Number(hue), Number(saturation), Number(lightness))).toBeGreaterThanOrEqual(4.5);
      }
    }
    expect(hues.size).toBe(8);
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
