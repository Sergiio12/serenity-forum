import { Routes } from '@angular/router';

import { adminGuard, authGuard, staffGuard } from './core/auth.guard';

/**
 * Application routes. Every feature is lazy loaded.
 */
export const routes: Routes = [
  { path: '', loadComponent: () => import('./features/home/home.component').then((m) => m.HomeComponent), title: 'Foro — Serenity' },
  { path: 'login', loadComponent: () => import('./features/auth/login.component').then((m) => m.LoginComponent), title: 'Entrar — Serenity' },
  { path: 'register', loadComponent: () => import('./features/auth/register.component').then((m) => m.RegisterComponent), title: 'Registro — Serenity' },
  { path: 'novedades', loadComponent: () => import('./features/whats-new/whats-new.component').then((m) => m.WhatsNewComponent), title: 'Novedades — Serenity' },
  { path: 'calendario', loadComponent: () => import('./features/events/events.component').then((m) => m.EventsComponent), title: 'Calendario — Serenity' },
  { path: 'miembros', loadComponent: () => import('./features/members/members.component').then((m) => m.MembersComponent), title: 'Miembros — Serenity' },
  { path: 'miembros/:username', loadComponent: () => import('./features/profile/profile.component').then((m) => m.ProfileComponent), title: 'Perfil — Serenity' },
  { path: 'trofeos', loadComponent: () => import('./features/trophies/trophies.component').then((m) => m.TrophiesComponent), title: 'Trofeos — Serenity' },
  { path: 'moderacion', canActivate: [staffGuard], loadComponent: () => import('./features/moderation/moderation.component').then((m) => m.ModerationComponent), title: 'Moderación — Serenity' },
  { path: 'admin', canActivate: [adminGuard], loadComponent: () => import('./features/admin/admin.component').then((m) => m.AdminComponent), title: 'Administración — Serenity' },
  { path: 'ayuda', loadComponent: () => import('./features/help/help.component').then((m) => m.HelpComponent), title: 'Ayuda y recursos — Serenity' },
  { path: 'busqueda', loadComponent: () => import('./features/search/search.component').then((m) => m.SearchComponent), title: 'Búsqueda — Serenity' },
  { path: 'correo/confirmar', data: { action: 'confirm' }, loadComponent: () => import('./features/email-link/email-link.component').then((m) => m.EmailLinkComponent), title: 'Confirmar correo — Serenity' },
  { path: 'contrasena/olvidada', data: { mode: 'request' }, loadComponent: () => import('./features/auth/password-reset.component').then((m) => m.PasswordResetComponent), title: 'Recuperar contraseña — Serenity' },
  { path: 'correo/contrasena', data: { mode: 'confirm' }, loadComponent: () => import('./features/auth/password-reset.component').then((m) => m.PasswordResetComponent), title: 'Nueva contraseña — Serenity' },
  { path: 'correo/verificar', data: { action: 'verify' }, loadComponent: () => import('./features/email-link/email-link.component').then((m) => m.EmailLinkComponent), title: 'Activar cuenta — Serenity' },
  { path: 'correo/baja', data: { action: 'unsubscribe' }, loadComponent: () => import('./features/email-link/email-link.component').then((m) => m.EmailLinkComponent), title: 'Baja del resumen — Serenity' },
  { path: 'ajustes', canActivate: [authGuard], loadComponent: () => import('./features/settings/settings.component').then((m) => m.SettingsComponent), title: 'Ajustes — Serenity' },
  { path: 'notificaciones', canActivate: [authGuard], loadComponent: () => import('./features/notifications/notifications.component').then((m) => m.NotificationsComponent), title: 'Notificaciones — Serenity' },
  { path: 'mensajes', canActivate: [authGuard], loadComponent: () => import('./features/conversations/conversations-list.component').then((m) => m.ConversationsListComponent), title: 'Mensajes privados — Serenity' },
  { path: 'mensajes/nueva', canActivate: [authGuard], loadComponent: () => import('./features/conversations/new-conversation.component').then((m) => m.NewConversationComponent), title: 'Nueva conversación — Serenity' },
  { path: 'mensajes/:id', canActivate: [authGuard], loadComponent: () => import('./features/conversations/conversation-detail.component').then((m) => m.ConversationDetailComponent), title: 'Conversación — Serenity' },
  { path: 'marcadores', canActivate: [authGuard], loadComponent: () => import('./features/bookmarks/bookmarks.component').then((m) => m.BookmarksComponent), title: 'Marcadores — Serenity' },
  { path: 'clasificacion', loadComponent: () => import('./features/leaderboard/leaderboard.component').then((m) => m.LeaderboardComponent), title: 'Clasificación — Serenity' },
  { path: 'etiquetas', loadComponent: () => import('./features/tags/tags-cloud.component').then((m) => m.TagsCloudComponent), title: 'Etiquetas — Serenity' },
  { path: 'etiquetas/:slug', loadComponent: () => import('./features/tags/tag-threads.component').then((m) => m.TagThreadsComponent), title: 'Etiqueta — Serenity' },
  { path: 'conectados', loadComponent: () => import('./features/online/online.component').then((m) => m.OnlineComponent), title: 'Conectados — Serenity' },
  { path: 'vigilados', canActivate: [authGuard], loadComponent: () => import('./features/watched/watched.component').then((m) => m.WatchedComponent), title: 'Vigilados — Serenity' },
  { path: 'c/:slug/recursos/:id', loadComponent: () => import('./features/resources/resources.component').then((m) => m.ResourcesComponent), title: 'Recurso — Serenity' },
  { path: 'c/:slug/recursos', loadComponent: () => import('./features/resources/resources.component').then((m) => m.ResourcesComponent), title: 'Recursos del foro — Serenity' },
  { path: 'c/:slug/nuevo', canActivate: [authGuard], loadComponent: () => import('./features/thread-editor/new-thread.component').then((m) => m.NewThreadComponent), title: 'Nuevo hilo — Serenity' },
  { path: 'c/:slug', loadComponent: () => import('./features/category/category.component').then((m) => m.CategoryComponent), title: 'Foro — Serenity' },
  { path: 't/:id', loadComponent: () => import('./features/thread/thread.component').then((m) => m.ThreadComponent), title: 'Hilo — Serenity' },
  { path: '**', loadComponent: () => import('./features/not-found/not-found.component').then((m) => m.NotFoundComponent), title: 'Página no encontrada — Serenity' },
];
