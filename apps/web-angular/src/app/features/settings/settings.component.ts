import { ChangeDetectionStrategy, Component, DestroyRef, OnInit, computed, effect, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router } from '@angular/router';

import { passwordProblem } from '../../core/password-policy';
import { latestAllowedBirthDate } from '../../core/age-policy';
import { AuthStore, pauseActive } from '../../core/auth-store';
import { ConfirmService } from '../../core/confirm.service';
import { ContactPolicy, CoverStyle, UserSettings, UserSettingsChanges, TotpSetup } from '../../core/models/api.models';
import { ForumApi } from '../../core/forum-api.service';
import { PushNotificationService } from '../../core/push-notification.service';
import { IgnoreService } from '../../core/ignore.service';
import { CalmService } from '../../core/calm.service';
import { ThemeService } from '../../core/theme.service';
import { FeedbackService } from '../../core/feedback.service';
import { problemMessage } from '../../core/problem-detail';
import { LoadErrorComponent } from '../../shared/load-error/load-error.component';
import { MemberCard, exportSections } from '../../core/models/api.models';
import { AppIconComponent } from '../../shared/icon/icon.component';
import { AvatarComponent } from '../../shared/avatar/avatar.component';
import { BreadcrumbsComponent } from '../../shared/breadcrumbs/breadcrumbs.component';
import { PostEditorComponent } from '../../shared/post-editor/post-editor.component';
import { FocusOnShowDirective } from '../../shared/focus-on-show/focus-on-show.directive';
import { ReturnFocusDirective } from '../../shared/focus-on-show/return-focus.directive';
import { renderRichText } from '../../shared/rich-text';
import { saveTextFile } from '../../shared/download';
import { AccountDeletionComponent } from './account-deletion.component';
import { EmailDigestComponent } from './email-digest.component';
import { PasskeysComponent } from './passkeys.component';
import { PageTitleStrategy } from '../../core/i18n/page-title.strategy';
import { I18nService, LANGS, tk } from '../../core/i18n/i18n.service';
import { LanguagePreferenceService } from '../../core/i18n/language-preference.service';
import { TPipe } from '../../core/i18n/t.pipe';
import { BusyDirective } from '../../shared/busy/busy.directive';

type SettingsTab = 'cuenta' | 'perfil' | 'notificaciones' | 'privacidad' | 'apariencia';

/** Lengths of the wellbeing pause offered; the API caps a request at 30. */
export const PAUSE_DAY_OPTIONS: readonly number[] = [3, 7, 14, 30];

interface ToggleOption {
  key: Exclude<keyof UserSettings, 'quietUntil'>;
  label: string;
  hint: string;
}

interface PolicyOption {
  value: ContactPolicy;
  label: string;
  hint: string;
}

interface CoverOption {
  value: CoverStyle;
  label: string;
}

/**
 * Member settings center: account, public profile and signature,
 * notification preferences, privacy policies and appearance.
 */
@Component({
  selector: 'app-settings',
  standalone: true,
  imports: [BusyDirective, TPipe, BreadcrumbsComponent, FormsModule, AppIconComponent, PostEditorComponent, AvatarComponent, LoadErrorComponent,
    AccountDeletionComponent, EmailDigestComponent, PasskeysComponent, FocusOnShowDirective, ReturnFocusDirective],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './settings.component.html',
  styleUrl: './settings.component.scss',
})
export class SettingsComponent implements OnInit {
  private readonly api = inject(ForumApi);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly destroyRef = inject(DestroyRef);
  private readonly toast = inject(FeedbackService);
  readonly i18n = inject(I18nService);
  private readonly pageTitle = inject(PageTitleStrategy);
  readonly languagePreference = inject(LanguagePreferenceService);
  readonly languages = LANGS;
  private readonly confirm = inject(ConfirmService);
  readonly auth = inject(AuthStore);
  readonly theme = inject(ThemeService);
  readonly calm = inject(CalmService);
  readonly push = inject(PushNotificationService);

  readonly tab = signal<SettingsTab>('cuenta');
  readonly settings = signal<UserSettings | null>(null);
  /** Wellbeing pause: lengths offered and the one picked before starting. */
  readonly pauseOptions: readonly number[] = PAUSE_DAY_OPTIONS;
  readonly pauseDays = signal<number>(7);
  readonly pauseSaving = signal(false);
  readonly pauseActive = computed(() => pauseActive(this.settings()?.quietUntil));
  readonly pauseUntilLabel = computed(() => {
    const until = this.settings()?.quietUntil;
    return until ? new Intl.DateTimeFormat(this.i18n.locale(), { weekday: 'long', day: 'numeric', month: 'long' })
      .format(new Date(until)) : '';
  });
  readonly loading = signal(true);
  protected readonly renderRichText = renderRichText;

  readonly tabs: ReadonlyArray<{ id: SettingsTab; label: string; icon: string }> = [
    { id: 'cuenta', label: tk('Cuenta'), icon: 'lock' },
    { id: 'perfil', label: tk('Perfil y firma'), icon: 'edit' },
    { id: 'notificaciones', label: tk('Notificaciones'), icon: 'bell' },
    { id: 'privacidad', label: tk('Privacidad'), icon: 'shield' },
    { id: 'apariencia', label: tk('Apariencia'), icon: 'sun' },
  ];

  readonly coverOptions: ReadonlyArray<CoverOption> = [
    { value: 'AURORA', label: tk('Aurora') },
    { value: 'EMBER', label: tk('Brasa') },
    { value: 'OCEAN', label: tk('Océano') },
    { value: 'FOREST', label: tk('Bosque') },
    { value: 'SLATE', label: tk('Pizarra') },
  ];

  readonly policyOptions: ReadonlyArray<PolicyOption> = [
    { value: 'EVERYONE', label: tk('Todos los miembros'), hint: tk('Cualquiera puede escribirte.') },
    { value: 'FOLLOWING', label: tk('Solo quien yo sigo'), hint: tk('Únicamente los perfiles que tú sigues.') },
    { value: 'NOBODY', label: tk('Nadie'), hint: tk('Bloquea todo contacto por esta vía.') },
  ];

  readonly notificationToggles: ReadonlyArray<ToggleOption> = [
    { key: 'notifyReplies', label: tk('Respuestas'), hint: tk('Cuando alguien responde a tus hilos o a los que vigilas.') },
    { key: 'notifyMentions', label: tk('Menciones'), hint: tk('Cuando alguien te nombra con @tu-usuario.') },
    { key: 'notifyLikes', label: tk('Reacciones y agradecimientos'), hint: tk('Cuando reaccionan o dan las gracias a tus mensajes del foro.') },
    { key: 'notifyMessages', label: tk('Mensajes privados'), hint: tk('Cuando te escriben por mensaje interno.') },
    { key: 'notifyFollows', label: tk('Seguidores'), hint: tk('Cuando alguien empieza a seguirte.') },
  ];

  readonly signature = signal('');
  readonly bio = signal('');
  readonly location = signal('');
  readonly birthDate = signal('');
  readonly gender = signal('');
  readonly signaturePreview = computed(() => renderRichText(this.signature()));

  readonly currentPassword = signal('');
  readonly closingSessions = signal(false);
  readonly closingOthers = signal(false);

  /** Two-factor (TOTP) state: secret pending activation and code inputs. */
  readonly totpSetup = signal<TotpSetup | null>(null);
  readonly totpEnableCode = signal('');
  readonly totpDisableCode = signal('');
  readonly savingTotp = signal(false);
  readonly newPassword = signal('');
  readonly repeatedPassword = signal('');
  readonly savingPassword = signal(false);
  readonly emailPassword = signal('');
  readonly newEmail = signal('');
  readonly savingEmail = signal(false);
  /** Masked address a change link went to, while the current one still stands. */
  readonly pendingEmail = signal('');
  readonly savingProfile = signal(false);
  readonly avatarSaving = signal(false);
  /** The in-flight avatar operation is the removal (so only «Eliminar» spins). */
  readonly avatarDeleting = signal(false);
  /** Upper bound of the birth-date picker: the API refuses future dates. */
  readonly today = new Date().toISOString().slice(0, 10);
  /** Latest birth date the API accepts: the community minimum age (ADR 0019), today minus sixteen years. */
  readonly latestBirthDate = latestAllowedBirthDate(new Date());

  readonly ignoredMembers = signal<MemberCard[]>([]);
  readonly exporting = signal(false);
  private readonly ignore = inject(IgnoreService);

  constructor() {
    // «Privacidad · Ajustes — Serenity»: the open tab names the page (U-69).
    effect(() => {
      const tab = this.tabs.find((entry) => entry.id === this.tab());
      this.pageTitle.setSection(tab ? { label: tab.label } : null);
    });
  }

  ngOnInit(): void {
    if (!this.auth.isAuthenticated()) {
      return;
    }
    // A security notification can open the account tab while settings is
    // already mounted; follow query changes as well as the initial deep link.
    this.route.queryParamMap.pipe(takeUntilDestroyed(this.destroyRef)).subscribe((params) => {
      const requested = params.get('tab') as SettingsTab | null;
      this.tab.set(requested && this.tabs.some((entry) => entry.id === requested) ? requested : 'cuenta');
    });
    this.reloadIgnored();
    this.push.initialize();
    this.loadSettings();
    const self = this.auth.user();
    this.bio.set(self?.bio ?? '');
    this.location.set(self?.location ?? '');
    this.signature.set(self?.signature ?? '');
    this.birthDate.set(self?.birthDate ?? '');
    this.gender.set(self?.gender ?? '');
  }

  /** First load and «Reintentar» after a failed one. */
  loadSettings(): void {
    this.loading.set(true);
    this.api.mySettings().subscribe({
      next: (settings) => {
        this.settings.set(settings);
        this.loading.set(false);
      },
      error: () => {
        this.toast.error(this.i18n.t('No se pudieron cargar tus ajustes.'));
        this.loading.set(false);
      },
    });
  }

  selectTab(tab: SettingsTab): void {
    this.tab.set(tab);
    void this.router.navigate([], { queryParams: { tab }, replaceUrl: true });
  }

  /** Starts (or re-sets) the wellbeing pause for the picked number of days. */
  startPause(): void {
    this.setPause(this.pauseDays());
  }

  /** Ends the wellbeing pause now; nothing held back is lost. */
  endPause(): void {
    this.setPause(0);
  }

  private setPause(days: number): void {
    const current = this.settings();
    if (!current || this.pauseSaving()) {
      return;
    }
    this.pauseSaving.set(true);
    this.api.updateSettings({ pauseDays: days }).subscribe({
      next: (saved) => {
        this.pauseSaving.set(false);
        this.settings.set(saved);
        this.auth.setQuietUntil(saved.quietUntil);
        this.toast.info(days === 0 ? this.i18n.t('Pausa terminada. Todo lo que llegó te espera en la campana.')
          : this.i18n.t('Pausa de bienestar activada hasta el {date}.', { date: this.pauseUntilLabel() }));
      },
      error: (error) => {
        this.pauseSaving.set(false);
        this.toast.error(problemMessage(error, this.i18n.t('No se pudo cambiar la pausa.')));
      },
    });
  }

  toggle(key: Exclude<keyof UserSettings, 'quietUntil'>): void {
    const current = this.settings();
    if (!current) {
      return;
    }
    this.settings.set({ ...current, [key]: !current[key] });
    this.save(current, { [key]: !current[key] });
  }

  setPolicy(key: 'dmPolicy' | 'wallPolicy', value: string): void {
    const current = this.settings();
    if (!current) {
      return;
    }
    this.settings.set({ ...current, [key]: value });
    this.save(current, { [key]: value });
  }

  pickCover(cover: CoverStyle): void {
    const current = this.settings();
    if (!current) {
      return;
    }
    this.settings.set({ ...current, coverStyle: cover });
    this.save(current, { coverStyle: cover });
  }

  saveProfile(): void {
    if (this.savingProfile()) {
      return;
    }
    this.savingProfile.set(true);
    this.api.updateProfile(this.bio().trim(), this.location().trim(), this.signature(),
      this.birthDate() || null, this.gender() || null).subscribe({
      next: (self) => {
        this.savingProfile.set(false);
        // The badge, the popup and the signature under new posts read the
        // store: keep it in step with what was just saved. Preserve the
        // short cache-buster of a just-uploaded avatar when the profile save
        // response carries its stable server URL again.
        const previousAvatar = this.auth.user()?.avatarUrl;
        const saved = previousAvatar && self.avatarUrl && previousAvatar.startsWith(self.avatarUrl)
          ? { ...self, avatarUrl: previousAvatar } : self;
        this.auth.updateUser(saved);
        this.toast.info(this.i18n.t('Perfil público actualizado.'));
      },
      error: (error) => {
        this.savingProfile.set(false);
        // The API names the field («la biografía no puede superar los 500
        // caracteres», «la fecha de nacimiento no puede estar en el futuro»).
        this.toast.error(problemMessage(error, this.i18n.t('No se pudo guardar el perfil.')));
      },
    });
  }

  selectAvatar(event: Event): void {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    input.value = '';
    if (!file || this.avatarSaving()) {
      return;
    }
    if (file.size > 1_048_576) {
      this.toast.error(this.i18n.t('El avatar no puede superar 1 MB.'));
      return;
    }
    this.avatarSaving.set(true);
    this.api.uploadAvatar(file).subscribe({
      next: (response) => {
        this.avatarSaving.set(false);
        const current = this.auth.user();
        if (current) {
          // The public URL is stable by design. A short client-side version
          // makes the newly uploaded image win over the browser's old cache in
          // the current session without exposing the storage key.
          this.auth.updateUser({ ...current, avatarUrl: `${response.avatarUrl}?v=${Date.now()}` });
        }
        this.toast.info(this.i18n.t('Avatar actualizado.'));
      },
      error: (error) => {
        this.avatarSaving.set(false);
        this.toast.error(problemMessage(error, this.i18n.t('No se pudo subir el avatar.')));
      },
    });
  }

  deleteAvatar(): void {
    if (this.avatarSaving() || !this.auth.user()?.avatarUrl) {
      return;
    }
    this.avatarSaving.set(true);
    this.avatarDeleting.set(true);
    this.api.deleteAvatar().subscribe({
      next: () => {
        this.avatarSaving.set(false);
        this.avatarDeleting.set(false);
        const current = this.auth.user();
        if (current) {
          this.auth.updateUser({ ...current, avatarUrl: null });
        }
        this.toast.info(this.i18n.t('Avatar eliminado.'));
      },
      error: (error) => {
        this.avatarSaving.set(false);
        this.avatarDeleting.set(false);
        this.toast.error(problemMessage(error, this.i18n.t('No se pudo eliminar el avatar.')));
      },
    });
  }

  /** Generates the TOTP secret (does not activate it yet). */
  startTotpSetup(): void {
    this.api.setupTotp().subscribe({
      next: (setup) => this.totpSetup.set(setup),
      error: (error) => this.toast.error(problemMessage(error, this.i18n.t('No se pudo generar la clave de verificación.'))),
    });
  }

  /** Puts the secret on the clipboard for the apps that take it typed or pasted. */
  copyTotpSecret(): void {
    const secret = this.totpSetup()?.secret;
    if (!secret) {
      return;
    }
    void navigator.clipboard?.writeText(secret);
    this.toast.info(this.i18n.t('Clave copiada. Pégala en tu app de autenticación.'));
  }

  /** Activates the second factor with the first valid code. */
  confirmTotp(): void {
    const code = this.totpEnableCode().replace(/\s/g, '');
    if (code.length !== 6 || this.savingTotp()) {
      return;
    }
    this.savingTotp.set(true);
    this.api.enableTotp(code).subscribe({
      next: () => {
        this.savingTotp.set(false);
        this.totpSetup.set(null);
        this.totpEnableCode.set('');
        this.refreshSelf();
        this.toast.success(this.i18n.t('Verificación en dos pasos activada.'));
      },
      error: (error) => {
        this.savingTotp.set(false);
        this.toast.error(problemMessage(error, this.i18n.t('Código incorrecto. Inténtalo con el código actual de tu app.')));
      },
    });
  }

  /** Deactivates the second factor; requires a valid current code. */
  disableTotp(): void {
    const code = this.totpDisableCode().replace(/\s/g, '');
    if (code.length !== 6 || this.savingTotp()) {
      return;
    }
    this.savingTotp.set(true);
    this.api.disableTotp(code).subscribe({
      next: () => {
        this.savingTotp.set(false);
        this.totpDisableCode.set('');
        this.refreshSelf();
        this.toast.success(this.i18n.t('Verificación en dos pasos desactivada.'));
      },
      error: (error) => {
        this.savingTotp.set(false);
        this.toast.error(problemMessage(error, this.i18n.t('No se pudo desactivar: código incorrecto.')));
      },
    });
  }

  /** Re-reads the caller profile (e.g. after toggling 2FA) and refreshes the badge. */
  private refreshSelf(): void {
    this.auth.verifySession();
  }

  /**
   * Moves the account to another mailbox (ADR 0046): the password proves it
   * here, the new address proves itself through the link it receives, and
   * the current one stays until then.
   */
  saveEmail(): void {
    if (this.savingEmail()) {
      return;
    }
    const address = this.newEmail().trim();
    if (address.toLowerCase() === (this.auth.user()?.email ?? '').toLowerCase()) {
      this.toast.error(this.i18n.t('Esa ya es la dirección de tu cuenta.'));
      return;
    }
    this.savingEmail.set(true);
    this.api.changeEmail(this.emailPassword(), address).subscribe({
      next: (response) => {
        this.savingEmail.set(false);
        this.emailPassword.set('');
        if (response.pending) {
          this.pendingEmail.set(address);
          this.toast.info(this.i18n.t('Te hemos escrito a la nueva dirección: hasta que abras ese enlace, la actual sigue siendo la tuya.'));
        } else {
          this.newEmail.set('');
          this.auth.verifySession();
          this.toast.info(this.i18n.t('Dirección de correo actualizada.'));
        }
      },
      error: (error) => {
        this.savingEmail.set(false);
        this.toast.error(problemMessage(error, this.i18n.t('No se pudo cambiar el correo: revisa la contraseña y la dirección.')));
      },
    });
  }

  savePassword(): void {
    if (this.savingPassword()) {
      return;
    }
    const current = this.currentPassword();
    const next = this.newPassword();
    const repeated = this.repeatedPassword();
    // La misma regla del registro y de la API, leída del módulo compartido:
    // forma y nombre propio, con las mismas palabras en las dos mitades.
    const identity = this.auth.user();
    const reason = passwordProblem(next, { username: identity?.username, email: identity?.email });
    if (reason) {
      this.toast.error(reason);
      return;
    }
    if (next !== repeated) {
      this.toast.error(this.i18n.t('Las dos contraseñas nuevas no coinciden.'));
      return;
    }
    this.savingPassword.set(true);
    this.api.changePassword(current, next).subscribe({
      next: (response) => {
        this.savingPassword.set(false);
        this.currentPassword.set('');
        this.newPassword.set('');
        this.repeatedPassword.set('');
        // El backend ROBA el acceso: sube tokenVersion (todas las demás
        // sesiones mueren) y devuelve un token de recambio para este equipo.
        // Lo adoptamos: la sesión aquí sigue; allá fuera, todo cerrado.
        this.auth.applyResponse(response);
        this.toast.info(this.i18n.t('Contraseña actualizada. El resto de tus sesiones se han cerrado.'));
      },
      error: (error) => {
        this.savingPassword.set(false);
        this.toast.error(problemMessage(error, this.i18n.t('No se pudo cambiar la contraseña: revisa la actual.')));
      },
    });
  }

  /**
   * «Cerrar sesión en todos los dispositivos»: el miembro desconfía y lo quiere
   * todo cerrado ya. El servidor gira la versión del token y TODO muere (también
   * esta pestaña): por eso al volver limpiamos y mandamos al login.
   */
  async closeAllSessions(): Promise<void> {
    if (this.closingSessions()) {
      return;
    }
    const confirmed = await this.confirm.confirm({
      title: this.i18n.t('Cerrar sesión en todos los dispositivos'),
      message: this.i18n.t(
        'Todas tus sesiones abiertas —incluida esta— dejarán de valer ahora mismo. Tendrás que entrar de nuevo con tu contraseña.'),
      confirmLabel: this.i18n.t('Cerrar todo'),
      danger: true,
    });
    if (!confirmed) {
      return;
    }
    this.closingSessions.set(true);
    this.api.logoutAllSessions().subscribe({
      next: () => {
        this.closingSessions.set(false);
        this.auth.logout();
        void this.router.navigate(['/login']);
        this.toast.info(this.i18n.t('Sesión cerrada en todos los dispositivos. Entra de nuevo cuando quieras.'));
      },
      error: (error) => {
        this.closingSessions.set(false);
        this.toast.error(problemMessage(error, this.i18n.t('No se pudieron cerrar las sesiones. Inténtalo otra vez.')));
      },
    });
  }

  /**
   * Evicts every other device and keeps this one: the answer is a fresh token
   * that replaces the current session. The step-up interceptor asks for the
   * password or the passkey first when this session is older than the window.
   */
  closeOtherSessions(): void {
    if (this.closingOthers()) {
      return;
    }
    this.closingOthers.set(true);
    this.api.logoutOtherSessions().subscribe({
      next: (response) => {
        this.closingOthers.set(false);
        this.auth.applyResponse(response);
        this.toast.success(this.i18n.t('Las demás sesiones se han cerrado. Esta sigue abierta.'));
      },
      error: (error) => {
        this.closingOthers.set(false);
        this.toast.error(problemMessage(error, this.i18n.t('No se pudieron cerrar las sesiones. Inténtalo otra vez.')));
      },
    });
  }

  async enablePush(): Promise<void> {
    await this.push.enable();
    if (this.push.subscribed()) {
      this.toast.success(this.i18n.t('Notificaciones activadas en este dispositivo.'));
    }
  }

  async disablePush(): Promise<void> {
    await this.push.disable();
    if (!this.push.subscribed() && !this.push.error()) {
      this.toast.info(this.i18n.t('Notificaciones desactivadas en este dispositivo.'));
    }
  }

  setTheme(name: 'dark' | 'light'): void {
    this.theme.setTheme(name);
  }

  private save(current: UserSettings, changes: UserSettingsChanges): void {
    this.api.updateSettings(changes).subscribe({
      next: () => this.toast.info(this.i18n.t('Ajustes guardados.')),
      error: (error) => {
        this.settings.set(current);
        this.toast.error(problemMessage(error, this.i18n.t('No se pudieron guardar los ajustes.')));
      },
    });
  }

  /** Reloads the ignored-members list of the privacy tab. */
  reloadIgnored(): void {
    this.ignore.list().subscribe({
      next: (members) => this.ignoredMembers.set(members),
      // The list is one block of the privacy tab: a failure leaves it empty
      // rather than breaking the page.
      error: () => undefined,
    });
  }

  /** Stops ignoring a member from the settings list. */
  /** Downloads the member's own data as a JSON file named after them and the day. */
  exportData(): void {
    if (this.exporting()) {
      return;
    }
    this.exporting.set(true);
    this.api.exportMyData().subscribe({
      next: (data) => {
        this.exporting.set(false);
        const day = data.exportedAt.slice(0, 10);
        saveTextFile(`serenity-${data.profile.username}-${day}.json`, JSON.stringify(data, null, 2),
          'application/json;charset=UTF-8');
        const truncated = exportSections(data).some((section) => section.truncated);
        if (truncated) {
          this.toast.warning(this.i18n.t(
            'Tus datos se han descargado, pero alguna sección era tan larga que se ha recortado. Escribe a la administración para recibir el resto.'));
        } else {
          this.toast.success(this.i18n.t('Tus datos se han descargado.'));
        }
      },
      error: (error) => {
        this.exporting.set(false);
        this.toast.error(problemMessage(error, this.i18n.t('No se pudieron preparar tus datos.')));
      },
    });
  }

  unignore(username: string): void {
    this.ignore.unignore(username).subscribe({
      next: () => {
        this.ignoredMembers.update((members) => members.filter((member) => member.username !== username));
      },
      error: (error) => this.toast.error(problemMessage(error, this.i18n.t('No se pudo dejar de ignorar a {name}.', { name: username }))),
    });
  }
}
