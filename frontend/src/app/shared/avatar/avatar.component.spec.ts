import { TestBed } from '@angular/core/testing';

import { AvatarComponent } from './avatar.component';

describe('AvatarComponent', () => {
  beforeEach(() => {
    TestBed.configureTestingModule({ imports: [AvatarComponent] });
  });

  const build = (username: string) => {
    const fixture = TestBed.createComponent(AvatarComponent);
    fixture.componentRef.setInput('username', username);
    fixture.componentRef.setInput('size', 36);
    fixture.detectChanges();
    return fixture.componentInstance;
  };

  it('derives uppercase initials from the username', () => {
    expect(build('nube_tinta').initials()).toBe('NU');
    expect(build('EquipoSerenidad').initials()).toBe('EQ');
  });

  it('keeps the same color for the same username', () => {
    expect(build('nube_tinta').background()).toBe(build('nube_tinta').background());
    expect(build('nube_tinta').background()).toContain('linear-gradient');
  });
});
