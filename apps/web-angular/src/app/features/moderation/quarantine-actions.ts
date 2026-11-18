import { ConfirmService } from '../../core/confirm.service';
import { FeedbackService } from '../../core/feedback.service';
import { ForumApi } from '../../core/forum-api.service';
import { I18nService } from '../../core/i18n/i18n.service';
import { problemMessage } from '../../core/problem-detail';
import { PendingActions } from '../../shared/busy/pending-actions';
import { QueueActionAccess } from './moderation-queue-session';

export const quarantineKey = (postId: number): string => 'quarantine:' + postId;

interface QuarantineContext {
  readonly api: Pick<ForumApi, 'approveQuarantined' | 'rejectQuarantined'>;
  readonly confirm: ConfirmService;
  readonly toast: FeedbackService;
  readonly i18n: I18nService;
  readonly pending: PendingActions;
  readonly access: QueueActionAccess;
  readonly visible: () => boolean;
  readonly canAct: (postId: number) => boolean;
  readonly version: () => number;
  readonly applied: (postId: number) => void;
}

/** Mutations of the quarantine share a target lock and keep the queue server-confirmed. */
export class QuarantineActions {
  constructor(private readonly context: QuarantineContext) {}

  approve(postId: number): void {
    const { api, pending, toast, i18n, applied } = this.context;
    if (!this.current(postId)) { return; }
    pending.run(quarantineKey(postId), 'approve', () => api.approveQuarantined(postId), this.context.access.guard({
      next: () => { applied(postId); toast.success(i18n.t('Mensaje aprobado y publicado.')); },
      error: (error) => toast.error(problemMessage(error, i18n.t('No se pudo aprobar el mensaje.'))),
    }));
  }

  async reject(postId: number): Promise<void> {
    const { api, pending, confirm, toast, i18n, applied } = this.context;
    if (!this.current(postId)) { return; }
    const version = this.context.version();
    const access = this.context.access.confirmation();
    await pending.confirm(quarantineKey(postId), 'reject', () => confirm.confirm({
      title: i18n.t('Rechazar mensaje'),
      message: i18n.t('El mensaje se eliminará y su autor recibirá un aviso del equipo. Esta acción no se puede deshacer.'),
      confirmLabel: i18n.t('Rechazar mensaje'), danger: true,
    }, access), () => access.isCurrent() && this.current(postId, version), () => api.rejectQuarantined(postId), this.context.access.guard({
      next: () => { applied(postId); toast.success(i18n.t('Mensaje rechazado.')); },
      error: (error) => toast.error(problemMessage(error, i18n.t('No se pudo rechazar el mensaje.'))),
    }));
  }

  private current(postId: number, version?: number): boolean {
    if (this.context.canAct(postId) && (version === undefined || this.context.version() === version)) { return true; }
    if (this.context.visible()) {
      this.context.toast.info(this.context.i18n.t('La cola cambió mientras confirmabas. Revisa el elemento y vuelve a intentarlo.'));
    }
    return false;
  }
}
