import { HttpClient } from '@angular/common/http';
import { of } from 'rxjs';

import { AuthStore } from './auth-store';
import { AuthResponse, SelfUser } from './models/api.models';

const fakeUser: SelfUser = {
  id: 1,
  username: 'nube_tinta',
  email: 'ana@test.local',
  role: 'MEMBER',
  title: 'Nuevo miembro',
  bio: null,
  trophyPoints: 5,
  postCount: 1,
  likesReceived: 0,
  staff: false,
  online: true,
  createdAt: '2026-01-01T00:00:00Z',
};

describe('AuthStore', () => {
  const buildStore = (response: AuthResponse) => {
    localStorage.clear();
    const http = { post: jest.fn().mockReturnValue(of(response)) } as unknown as HttpClient;
    return { store: new AuthStore(http), http };
  };

  it('stores the session after a successful register', () => {
    const { store } = buildStore({ token: 'jwt-token', user: fakeUser });

    store.register('nube_tinta', 'ana@test.local', 'Password123').subscribe();

    expect(store.isAuthenticated()).toBe(true);
    expect(store.user()?.username).toBe('nube_tinta');
    expect(store.token()).toBe('jwt-token');
    expect(JSON.parse(localStorage.getItem('serenity.session') ?? '{}').token).toBe('jwt-token');
  });

  it('clears the session on logout', () => {
    const { store } = buildStore({ token: 'jwt-token', user: fakeUser });
    store.login('nube_tinta', 'Password123').subscribe();

    store.logout();

    expect(store.isAuthenticated()).toBe(false);
    expect(store.user()).toBeNull();
    expect(localStorage.getItem('serenity.session')).toBeNull();
  });

  it('flags staff roles and updates the cached user', () => {
    const { store } = buildStore({ token: 't', user: { ...fakeUser, role: 'STAFF', staff: true } });
    store.login('Elena', 'Password123').subscribe();

    expect(store.isStaff()).toBe(true);

    store.updateUser({ ...fakeUser, bio: 'Psicóloga' });
    expect(store.user()?.bio).toBe('Psicóloga');
  });
});
