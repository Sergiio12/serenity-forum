import { Routes } from '@angular/router';

import { adminGuard, authGuard, staffGuard } from './core/auth.guard';
import { tk } from './core/i18n/i18n.service';

/**
 * Application routes. Every feature is lazy loaded. `title` is the page name
 * in Spanish; `PageTitleStrategy` translates it and appends « — Serenity».
 */
export const routes: Routes = [
  { path: '', loadComponent: () => import('./features/home/home.component').then((m) => m.HomeComponent), title: tk('Foro'), data: { preload: true } },
  { path: 'login', loadComponent: () => import('./features/auth/login.component').then((m) => m.LoginComponent), title: tk('Entrar') },
  { path: 'register', loadComponent: () => import('./features/auth/register.component').then((m) => m.RegisterComponent), title: tk('Registro') },
  { path: 'novedades', loadComponent: () => import('./features/whats-new/whats-new.component').then((m) => m.WhatsNewComponent), title: tk('Novedades') },
  { path: 'calendario', loadComponent: () => import('./features/events/events.component').then((m) => m.EventsComponent), title: tk('Calendario') },
  { path: 'miembros', loadComponent: () => import('./features/members/members.component').then((m) => m.MembersComponent), title: tk('Miembros') },
  { path: 'miembros/:username', loadComponent: () => import('./features/profile/profile.component').then((m) => m.ProfileComponent), title: tk('Perfil'), data: { preload: true } },
  { path: 'trofeos', loadComponent: () => import('./features/trophies/trophies.component').then((m) => m.TrophiesComponent), title: tk('Trofeos') },
  { path: 'moderacion', canActivate: [staffGuard], loadComponent: () => import('./features/moderation/moderation.component').then((m) => m.ModerationComponent), title: tk('Moderación') },
  { path: 'admin', canActivate: [adminGuard], loadComponent: () => import('./features/admin/admin.component').then((m) => m.AdminComponent), title: tk('Administración') },
  { path: 'ayuda', loadComponent: () => import('./features/help/help.component').then((m) => m.HelpComponent), title: tk('Ayuda y recursos') },
  { path: 'busqueda', loadComponent: () => import('./features/search/search.component').then((m) => m.SearchComponent), title: tk('Búsqueda') },
  { path: 'correo/confirmar', data: { action: 'confirm' }, loadComponent: () => import('./features/email-link/email-link.component').then((m) => m.EmailLinkComponent), title: tk('Confirmar correo') },
  { path: 'contrasena/olvidada', data: { mode: 'request' }, loadComponent: () => import('./features/auth/password-reset.component').then((m) => m.PasswordResetComponent), title: tk('Recuperar contraseña') },
  { path: 'correo/contrasena', data: { mode: 'confirm' }, loadComponent: () => import('./features/auth/password-reset.component').then((m) => m.PasswordResetComponent), title: tk('Nueva contraseña') },
  { path: 'correo/verificar', data: { action: 'verify' }, loadComponent: () => import('./features/email-link/email-link.component').then((m) => m.EmailLinkComponent), title: tk('Activar cuenta') },
  { path: 'correo/cambiar', data: { action: 'change' }, loadComponent: () => import('./features/email-link/email-link.component').then((m) => m.EmailLinkComponent), title: tk('Nuevo correo') },
  { path: 'correo/baja', data: { action: 'unsubscribe' }, loadComponent: () => import('./features/email-link/email-link.component').then((m) => m.EmailLinkComponent), title: tk('Baja del resumen') },
  { path: 'ajustes', canActivate: [authGuard], loadComponent: () => import('./features/settings/settings.component').then((m) => m.SettingsComponent), title: tk('Ajustes') },
  { path: 'notificaciones', canActivate: [authGuard], loadComponent: () => import('./features/notifications/notifications.component').then((m) => m.NotificationsComponent), title: tk('Notificaciones') },
  { path: 'notificaciones/:id', canActivate: [authGuard], loadComponent: () => import('./features/notifications/notification-detail.component').then((m) => m.NotificationDetailComponent), title: tk('Notificación') },
  { path: 'mensajes', canActivate: [authGuard], loadComponent: () => import('./features/conversations/conversations-list.component').then((m) => m.ConversationsListComponent), title: tk('Mensajes privados') },
  { path: 'mensajes/nueva', canActivate: [authGuard], loadComponent: () => import('./features/conversations/new-conversation.component').then((m) => m.NewConversationComponent), title: tk('Nueva conversación') },
  { path: 'mensajes/:id', canActivate: [authGuard], loadComponent: () => import('./features/conversations/conversation-detail.component').then((m) => m.ConversationDetailComponent), title: tk('Conversación') },
  { path: 'marcadores', canActivate: [authGuard], loadComponent: () => import('./features/bookmarks/bookmarks.component').then((m) => m.BookmarksComponent), title: tk('Marcadores') },
  { path: 'clasificacion', loadComponent: () => import('./features/leaderboard/leaderboard.component').then((m) => m.LeaderboardComponent), title: tk('Clasificación') },
  { path: 'etiquetas', loadComponent: () => import('./features/tags/tags-cloud.component').then((m) => m.TagsCloudComponent), title: tk('Etiquetas') },
  { path: 'etiquetas/:slug', loadComponent: () => import('./features/tags/tag-threads.component').then((m) => m.TagThreadsComponent), title: tk('Etiqueta') },
  { path: 'conectados', loadComponent: () => import('./features/online/online.component').then((m) => m.OnlineComponent), title: tk('Conectados') },
  { path: 'vigilados', canActivate: [authGuard], loadComponent: () => import('./features/watched/watched.component').then((m) => m.WatchedComponent), title: tk('Vigilados') },
  { path: 'c/:slug/recursos/:id', loadComponent: () => import('./features/resources/resources.component').then((m) => m.ResourcesComponent), title: tk('Recurso') },
  { path: 'c/:slug/recursos', loadComponent: () => import('./features/resources/resources.component').then((m) => m.ResourcesComponent), title: tk('Recursos del foro') },
  { path: 'c/:slug/nuevo', canActivate: [authGuard], loadComponent: () => import('./features/thread-editor/new-thread.component').then((m) => m.NewThreadComponent), title: tk('Nuevo hilo') },
  { path: 'c/:slug', loadComponent: () => import('./features/category/category.component').then((m) => m.CategoryComponent), title: tk('Foro'), data: { preload: true } },
  { path: 't/:id', loadComponent: () => import('./features/thread/thread.component').then((m) => m.ThreadComponent), title: tk('Hilo'), data: { preload: true } },
  { path: '**', loadComponent: () => import('./features/not-found/not-found.component').then((m) => m.NotFoundComponent), title: tk('Página no encontrada') },
];
