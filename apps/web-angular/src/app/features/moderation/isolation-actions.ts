import { ConfirmService } from '../../core/confirm.service';
import { FeedbackService } from '../../core/feedback.service';
import { ModerationApi } from '../../core/moderation-api.service';
import { I18nService } from '../../core/i18n/i18n.service';
import { Isolation } from '../../core/models/api.models';
import { problemMessage } from '../../core/problem-detail';
import { PendingActions } from '../../shared/busy/pending-actions';
import { QueueActionAccess } from './moderation-queue-session';

/** Creation and removal of the same pair share a lock, regardless of casing. */
export const isolationKey = (user: string, target: string): string =>
  'isolation:' + JSON.stringify([user.trim().toLowerCase(), target.trim().toLowerCase()]);

export interface IsolationDraft { user: string; target: string; reason: string }

interface IsolationContext {
  readonly api: Pick<ModerationApi, 'isolateUser' | 'liftIsolation'>;
  readonly confirm: ConfirmService;
  readonly toast: FeedbackService;
  readonly i18n: I18nService;
  readonly pending: PendingActions;
  readonly access: QueueActionAccess;
  readonly visible: () => boolean;
  readonly canCreate: () => boolean;
  readonly canRemove: (isolation: Isolation) => boolean;
  readonly version: () => number;
  readonly created: (draft: IsolationDraft) => void;
  readonly removed: (id: number) => void;
}

export class IsolationActions {
  constructor(private readonly context: IsolationContext) {}

  create(draft: IsolationDraft): void {
    const { api, pending, toast, i18n, created } = this.context;
    if (!this.context.canCreate()) { return; }
    const user = draft.user.trim();
    const target = draft.target.trim();
    if (!user || !target) {
      toast.error(i18n.t('Indica el miembro aislado y el perfil de destino.'));
      return;
    }
    pending.run(isolationKey(user, target), 'create', () => api.isolateUser(user, target, draft.reason.trim() || null), this.context.access.guard({
      next: () => { created(draft); toast.success(i18n.t('Aislamiento creado.')); },
      error: (error) => toast.error(problemMessage(error, i18n.t('No se pudo crear el aislamiento.'))),
    }));
  }

  async remove(isolation: Isolation): Promise<void> {
    const { api, pending, confirm, toast, i18n, removed } = this.context;
    if (!this.current(isolation)) { return; }
    const version = this.context.version();
    const access = this.context.access.confirmation();
    await pending.confirm(isolationKey(isolation.username, isolation.targetUsername), 'remove', () => confirm.confirm({
      title: i18n.t('Retirar aislamiento'),
      message: i18n.t('{name} volverá a poder interactuar con {target}.', { name: isolation.username, target: isolation.targetUsername }),
      confirmLabel: i18n.t('Retirar'),
    }, access), () => access.isCurrent() && this.current(isolation, version), () => api.liftIsolation(isolation.username, isolation.targetUsername), this.context.access.guard({
      next: () => { removed(isolation.id); toast.success(i18n.t('Aislamiento retirado.')); },
      error: (error) => toast.error(problemMessage(error, i18n.t('No se pudo retirar el aislamiento.'))),
    }));
  }

  private current(isolation: Isolation, version?: number): boolean {
    if (this.context.canRemove(isolation) && (version === undefined || this.context.version() === version)) { return true; }
    if (this.context.visible()) {
      this.context.toast.info(this.context.i18n.t('La cola cambió mientras confirmabas. Revisa el elemento y vuelve a intentarlo.'));
    }
    return false;
  }
}
