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
    expect(build('Ana').initials()).toBe('AN');
    expect(build('DraElena').initials()).toBe('DR');
  });

  it('keeps the same color for the same username', () => {
    expect(build('Ana').background()).toBe(build('Ana').background());
    expect(build('Ana').background()).toContain('linear-gradient');
  });
});
