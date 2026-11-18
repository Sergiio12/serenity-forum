import { ConfirmService } from '../../core/confirm.service';
import { FeedbackService } from '../../core/feedback.service';
import { ModerationApi } from '../../core/moderation-api.service';
import { I18nService } from '../../core/i18n/i18n.service';
import { Appeal } from '../../core/models/api.models';
import { problemMessage } from '../../core/problem-detail';
import { PendingActions } from '../../shared/busy/pending-actions';
import { QueueActionAccess } from './moderation-queue-session';

export const appealKey = (id: number): string => 'appeal:' + id;
type Assignment = 'assign-me' | 'assign-written';

interface AppealContext {
  readonly api: Pick<ModerationApi, 'assignAppeal' | 'resolveAppeal'>;
  readonly confirm: ConfirmService;
  readonly toast: FeedbackService;
  readonly i18n: I18nService;
  readonly pending: PendingActions;
  readonly access: QueueActionAccess;
  readonly visible: () => boolean;
  readonly canAct: (id: number) => boolean;
  readonly scope: () => string;
  readonly assigned: (id: number) => void;
  readonly decided: (id: number) => void;
}

/** Serialize decisions and assignments per appeal; revalidate after confirmation. */
export class AppealActions {
  constructor(private readonly context: AppealContext) {}

  assign(appeal: Appeal, assignee: string | null, action: Assignment): void {
    const { api, pending, toast, i18n, assigned } = this.context;
    if (!this.current(appeal.id)) { return; }
    pending.run(appealKey(appeal.id), action, () => api.assignAppeal(appeal.id, assignee), this.context.access.guard({
      next: () => assigned(appeal.id),
      error: (error) => toast.error(problemMessage(error, i18n.t('No se pudo asignar la apelación.'))),
    }));
  }

  async decide(appeal: Appeal, accept: boolean, note: string): Promise<void> {
    const { api, pending, confirm, toast, i18n, decided } = this.context;
    if (!this.current(appeal.id)) { return; }
    const scope = this.context.scope();
    const access = this.context.access.confirmation();
    await pending.confirm(appealKey(appeal.id), accept ? 'accept' : 'reject', () => confirm.confirm({
      title: accept ? i18n.t('Aceptar apelación') : i18n.t('Rechazar apelación'),
      message: accept
        ? i18n.t('Se levantará la sanción de {name} y quedará registrada la decisión.', { name: appeal.username })
        : i18n.t('La sanción de {name} seguirá en vigor.', { name: appeal.username }),
      confirmLabel: accept ? i18n.t('Aceptar') : i18n.t('Rechazar'),
      danger: !accept,
    }, access), () => access.isCurrent() && this.current(appeal.id, scope), () => api.resolveAppeal(appeal.id, accept, note), this.context.access.guard({
      next: () => {
        decided(appeal.id);
        toast.success(accept ? i18n.t('Apelación aceptada: sanción levantada.') : i18n.t('Apelación rechazada.'));
      },
      error: (error) => toast.error(problemMessage(error, i18n.t('No se pudo resolver la apelación.'))),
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
