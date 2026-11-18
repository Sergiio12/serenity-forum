import { ConfirmService } from '../../core/confirm.service';
import { FeedbackService } from '../../core/feedback.service';
import { ModerationApi } from '../../core/moderation-api.service';
import { I18nService } from '../../core/i18n/i18n.service';
import { Ban } from '../../core/models/api.models';
import { problemMessage } from '../../core/problem-detail';
import { PendingActions } from '../../shared/busy/pending-actions';
import { QueueActionAccess } from './moderation-queue-session';

export const sanctionKey = (id: number): string => 'sanction:' + id;

interface SanctionContext {
  readonly api: Pick<ModerationApi, 'liftBan'>;
  readonly confirm: ConfirmService;
  readonly toast: FeedbackService;
  readonly i18n: I18nService;
  readonly pending: PendingActions;
  readonly access: QueueActionAccess;
  readonly visible: () => boolean;
  readonly canAct: (id: number) => boolean;
  readonly scope: () => string;
  readonly lifted: (id: number) => void;
}

/** Do not lift the same sanction twice or act on an obsolete confirmation. */
export class SanctionActions {
  constructor(private readonly context: SanctionContext) {}

  async lift(ban: Ban): Promise<void> {
    const { api, pending, confirm, toast, i18n, lifted } = this.context;
    if (!this.current(ban.id)) { return; }
    const scope = this.context.scope();
    const access = this.context.access.confirmation();
    await pending.confirm(sanctionKey(ban.id), 'lift', () => confirm.confirm({
      title: i18n.t('Levantar sanción'),
      message: i18n.t('¿Levantar la sanción de {name}? Podrá participar de nuevo.', { name: ban.username }),
      confirmLabel: i18n.t('Levantar'),
    }, access), () => access.isCurrent() && this.current(ban.id, scope), () => api.liftBan(ban.id, 'Levantada desde el panel de sanciones'), this.context.access.guard({
      next: () => { lifted(ban.id); toast.success(i18n.t('Sanción levantada.')); },
      error: (error) => toast.error(problemMessage(error, i18n.t('No se pudo levantar la sanción.'))),
    }));
  }

  private current(id: number, scope?: string): boolean {
    if (this.context.canAct(id) && (scope === undefined || this.context.scope() === scope)) { return true; }
    if (this.context.visible()) {
      this.context.toast.info(this.context.i18n.t('La cola cambió mientras confirmabas. Revisa el elemento y vuelve a intentarlo.'));
    }
    return false;
  }
}
