import { TestBed } from '@angular/core/testing';
import { HttpClientTestingModule, HttpTestingController } from '@angular/common/http/testing';
import { provideRouter } from '@angular/router';
import { of } from 'rxjs';

import { RegisterComponent } from './register.component';
import { AuthStore } from '../../core/auth-store';
import { FeedbackService } from '../../core/feedback.service';
import { SiteConfig } from '../../core/models/api.models';

const config: SiteConfig = {
  siteName: 'Serenity',
  tagline: '',
  registrationOpen: true,
  rulesText: '',
  accessMode: 'PRIVATE',
};

describe('RegisterComponent access rules', () => {
  let http: HttpTestingController;
  let auth: AuthStore;
  let registerSpy: jest.SpyInstance;

  beforeEach(() => {
    TestBed.configureTestingModule({
      imports: [HttpClientTestingModule],
      providers: [provideRouter([])],
    });
    http = TestBed.inject(HttpTestingController);
    auth = TestBed.inject(AuthStore);
    const toast = TestBed.inject(FeedbackService);
    jest.spyOn(toast, 'info').mockImplementation(() => undefined);
    jest.spyOn(toast, 'error').mockImplementation(() => undefined);
    registerSpy = jest.spyOn(auth, 'register').mockReturnValue(of() as never);
  });

  afterEach(() => http.verify());

  const build = () => {
    const fixture = TestBed.createComponent(RegisterComponent);
    const component = fixture.componentInstance;
    http.expectOne('/api/site').flush(config);
    return component;
  };

  it('demands an invite code while the board is private', () => {
    const component = build();

    component.username.set('nueva_miembro');
    component.email.set('nueva@test.local');
    component.password.set('Password123');
    component.acceptsRules.set(true);
    component.confirmsAge.set(true);
    component.submit();

    expect(component.error()).toContain('código de invitación');
    expect(registerSpy).not.toHaveBeenCalled();
  });

  it('sends the trimmed invite code together with the registration', () => {
    const component = build();

    component.username.set('nueva_miembro');
    component.email.set('nueva@test.local');
    component.password.set('Password123');
    component.inviteCode.set(' AB2C-3DEF-4GHK ');
    component.acceptsRules.set(true);
    component.confirmsAge.set(true);
    component.submit();

    expect(registerSpy).toHaveBeenCalledWith('nueva_miembro', 'nueva@test.local', 'Password123', 'AB2C-3DEF-4GHK', true);
  });

  it('rejects weak passwords before talking to the API', () => {
    const component = build();

    component.username.set('nueva_miembro');
    component.email.set('nueva@test.local');
    component.password.set('solominusculas1');
    component.acceptsRules.set(true);
    component.confirmsAge.set(true);
    component.submit();

    expect(component.passwordInvalid()).toBe(true);
    expect(registerSpy).not.toHaveBeenCalled();
  });
});
