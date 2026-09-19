import { TestBed } from '@angular/core/testing';

import { CalmService } from './calm.service';

describe('CalmService', () => {
  let service: CalmService;

  beforeEach(() => {
    localStorage.clear();
    document.documentElement.classList.remove('calm-mode');
    TestBed.configureTestingModule({});
    service = TestBed.inject(CalmService);
  });

  afterEach(() => {
    localStorage.clear();
    document.documentElement.classList.remove('calm-mode');
  });

  it('starts in normal mode', () => {
    expect(service.calm()).toBe(false);
    expect(document.documentElement.classList.contains('calm-mode')).toBe(false);
  });

  it('toggle turns calm mode on, styles the document and persists the choice', () => {
    service.toggle();
    expect(service.calm()).toBe(true);
    expect(document.documentElement.classList.contains('calm-mode')).toBe(true);
    expect(localStorage.getItem('serenity.calm')).toBe('1');
  });

  it('enable is idempotent: already calm means a no-op', () => {
    service.enable();
    service.enable();
    expect(service.calm()).toBe(true);
    expect(localStorage.getItem('serenity.calm')).toBe('1');
  });

  it('setCalm(false) returns to normal mode and forgets the choice', () => {
    service.enable();
    service.setCalm(false);
    expect(service.calm()).toBe(false);
    expect(document.documentElement.classList.contains('calm-mode')).toBe(false);
    expect(localStorage.getItem('serenity.calm')).toBe('0');
  });
});
