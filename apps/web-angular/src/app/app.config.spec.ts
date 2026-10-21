import { ApplicationRef, NgZone } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { HttpClient } from '@angular/common/http';
import { Router } from '@angular/router';

import { appConfig } from './app.config';

/**
 * The real provider set of `bootstrapApplication`: Jest never executes
 * `main.ts`, so this is the only place that resolves the production
 * providers (router with the app routes, HTTP with interceptors) together.
 */
describe('appConfig', () => {
  beforeEach(() => {
    TestBed.configureTestingModule({ providers: appConfig.providers });
  });

  it('is a provider set Angular can bootstrap', () => {
    // The zone mode itself (provideZoneChangeDetection) is not observable from
    // TestBed, which always runs inside the test zone; what this guards is that
    // the real provider list resolves without a missing or duplicated provider.
    expect(() => TestBed.inject(ApplicationRef)).not.toThrow();
    expect(TestBed.inject(NgZone)).toBeTruthy();
  });

  it('provides the router with the app routes and an HttpClient', () => {
    const router = TestBed.inject(Router);
    expect(router.config.length).toBeGreaterThan(10);
    expect(router.config.some((route) => route.path === 'ayuda')).toBe(true);
    expect(TestBed.inject(HttpClient)).toBeTruthy();
  });
});
