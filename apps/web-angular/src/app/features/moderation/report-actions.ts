import { DestroyRef, Signal, WritableSignal } from '@angular/core';

import { ConfirmService } from '../../core/confirm.service';
import { FeedbackService } from '../../core/feedback.service';
import { ForumApi } from '../../core/forum-api.service';
import { I18nService } from '../../core/i18n/i18n.service';
import { BulkReportAction, Page, Report } from '../../core/models/api.models';
import { ModerationApi } from '../../core/moderation-api.service';
import { problemMessage } from '../../core/problem-detail';
import { RowFocus } from '../../shared/focus-on-show/row-focus';
import { ModerationQueueSession } from './moderation-queue-session';
import { ModerationOperations } from './moderation-operations';
import { QueueFilter, reconcileReport } from './report-queue';

interface ReportContext {
  readonly api: ForumApi;
  readonly moderation: ModerationApi;
  readonly confirm: ConfirmService;
  readonly toast: FeedbackService;
  readonly i18n: I18nService;
  readonly destroy: DestroyRef;
  readonly document: Document;
  readonly focus: RowFocus;
  readonly session: ModerationQueueSession;
  readonly operations: ModerationOperations;
  readonly active: () => boolean;
  readonly canOpen: () => boolean;
  readonly canDelete: () => boolean;
  readonly version: () => number;
  readonly filter: Signal<QueueFilter>;
  readonly page: WritableSignal<number>;
  readonly reports: WritableSignal<Page<Report> | null>;
  readonly loading: Signal<Readonly<Record<string, boolean>>>;
  readonly failed: Signal<Readonly<Record<string, boolean>>>;
  readonly notes: WritableSignal<Record<number, string>>;
  readonly selected: WritableSignal<ReadonlySet<number>>;
  readonly bulkNote: WritableSignal<string>;
  readonly clearSelection: () => void;
  readonly loadReports: (preserveSelection?: boolean) => void;
  readonly loadOverview: () => void;
}

/** Serializes report decisions and binds confirmations and results to their original session. */
export class ReportActions {
  readonly bulkBusy: ModerationOperations['bulkBusy'];
  readonly decisions: ModerationOperations['decisions'];
  readonly anyDecision: ModerationOperations['anyDecision'];
  readonly destroying: ModerationOperations['destroying'];
  private readonly confirming = new Set<number>();
  private confirmingBulk = false;

  constructor(private readonly context: ReportContext) {
    this.bulkBusy = context.operations.bulkBusy;
    this.decisions = context.operations.decisions;
    this.anyDecision = context.operations.anyDecision;
    this.destroying = context.operations.destroying;
  }

  private sameView(filter: QueueFilter, page: number, version: number): boolean {
    const c = this.context;
    return c.active() && c.canOpen() && c.session.canShow('reports') && c.filter() === filter && c.page() === page
      && c.version() === version && !c.loading()['reports'] && !c.failed()['reports'];
  }

  private current(filter: QueueFilter, page: number, ids: readonly number[], version: number): boolean {
    return this.sameView(filter, page, version)
      && ids.every((id) => this.context.reports()?.items.some((item) => item.id === id && item.status === 'OPEN'));
  }

  private changed(): void {
    const { toast, i18n } = this.context;
    toast.info(i18n.t('La cola cambió mientras confirmabas. Revisa la denuncia y vuelve a intentarlo.'));
  }

  async bulkClose(action: BulkReportAction): Promise<void> {
    const c = this.context;
    if (!c.session.canShow('reports') || !c.active() || this.bulkBusy() !== null || this.confirmingBulk
        || this.confirming.size > 0 || this.anyDecision()
        || (this.destroying() !== null && c.selected().has(this.destroying()!))) { return; }
    const ids = [...c.selected()];
    if (!ids.length) { c.toast.error(c.i18n.t('Selecciona al menos una denuncia.')); return; }
    const resolve = action === 'RESOLVE';
    const filter = c.filter(), page = c.page(), version = c.version(), note = c.bulkNote().trim() || undefined;
    const scope = c.session.confirmation('reports');
    this.confirmingBulk = true;
    let ok: boolean;
    try {
      ok = await c.confirm.confirm({
        title: resolve ? c.i18n.t('Resolver en lote') : c.i18n.t('Descartar en lote'),
        message: (ids.length === 1 ? c.i18n.t('1 denuncia se cerrará como') : c.i18n.t('{n} denuncias se cerrarán como', { n: ids.length }))
          + ' ' + (resolve ? c.i18n.t('contenido que rompió las normas.') : c.i18n.t('archivadas sin sanción.')),
        confirmLabel: resolve ? c.i18n.t('Resolver') : c.i18n.t('Descartar'),
      }, scope);
    } finally { this.confirmingBulk = false; }
    if (!ok || c.destroy.destroyed || !scope.isCurrent() || !c.active()) { return; }
    if (!this.current(filter, page, ids, version) || this.bulkBusy() !== null || this.anyDecision()
        || c.selected().size !== ids.length || ids.some((id) => !c.selected().has(id))
        || (this.destroying() !== null && ids.includes(this.destroying()!))) { this.changed(); return; }
    c.operations.bulk(ids, action, () => c.moderation.bulkReports(ids, action, note),
      c.session.guard('reports', c.operations.invalidate.bind(c.operations, 'reports'), {
      next: (result) => {
        if (c.destroy.destroyed) { return; }
        if (!this.sameView(filter, page, version)) { c.operations.invalidate('reports'); return; }
        const unchanged = c.selected().size === ids.length && ids.every((id) => c.selected().has(id));
        if (unchanged) { c.clearSelection(); }
        else {
          c.selected.update((selected) => new Set([...selected].filter((id) => !ids.includes(id))));
          if (!c.selected().size) { c.bulkNote.set(''); }
        }
        const active = c.document.activeElement;
        if (!c.selected().size && (!active || active === c.document.body || c.document.querySelector('.bulk-bar')?.contains(active))) {
          // Prefer a nearby remaining row; in the «all» filter the reviewed
          // row may itself still exist. Fall back to the tab when none does.
          const anchor = ids[0];
          const neighbours = (c.reports()?.items ?? [])
            .filter((item) => item.id === anchor || !ids.includes(item.id)).map((item) => 'report-' + item.id);
          c.focus.remember(neighbours, 'report-' + anchor);
        }
        c.loadReports(true); c.loadOverview();
        if (result.skipped > 0) {
          c.toast.info(c.i18n.t('{n} cerradas; {skipped} ya estaban revisadas.', { n: result.processed, skipped: result.skipped }));
        } else {
          c.toast.success(result.processed === 1 ? c.i18n.t('1 denuncia cerrada.')
            : c.i18n.t('{n} denuncias cerradas.', { n: result.processed }));
        }
      },
      error: (error) => {
        if (c.destroy.destroyed) { return; }
        if (!this.sameView(filter, page, version)) { c.operations.invalidate('reports'); return; }
        c.toast.error(problemMessage(error, c.i18n.t('No se pudo cerrar el lote de denuncias.')));
      },
    }));
  }

  async decide(report: Report, action: BulkReportAction): Promise<void> {
    const c = this.context;
    if (!c.session.canShow('reports') || !c.active() || report.status !== 'OPEN' || this.decisions()[report.id]
        || this.bulkBusy() !== null || this.confirmingBulk || this.confirming.size > 0 || this.destroying() === report.id) { return; }
    const filter = c.filter(), page = c.page(), version = c.version();
    const resolve = action === 'RESOLVE';
    const scope = c.session.confirmation('reports');
    this.confirming.add(report.id);
    let ok: boolean;
    try {
      ok = await c.confirm.confirm({
        title: resolve ? c.i18n.t('Resolver denuncia') : c.i18n.t('Descartar denuncia'),
        message: resolve
          ? c.i18n.t('La denuncia de «{title}» se cerrará como contenido que rompió las normas.', { title: report.threadTitle })
          : c.i18n.t('La denuncia de «{title}» se archivará sin sanción.', { title: report.threadTitle }),
        confirmLabel: resolve ? c.i18n.t('Resolver') : c.i18n.t('Descartar'),
      }, scope);
    } finally { this.confirming.delete(report.id); }
    if (!ok || c.destroy.destroyed || !scope.isCurrent() || !c.active()) { return; }
    if (!this.current(filter, page, [report.id], version) || this.bulkBusy() !== null || this.decisions()[report.id]) {
      this.changed(); return;
    }
    const note = c.notes()[report.id] ?? '';
    c.operations.decide(report.id, action,
      () => resolve ? c.moderation.resolveReport(report.id, note) : c.moderation.dismissReport(report.id, note),
      c.session.guard('reports', c.operations.invalidate.bind(c.operations, 'reports'), {
      next: (updated) => {
        if (c.destroy.destroyed) { return; }
        if (!this.sameView(filter, page, version) || !c.reports()?.items.some((item) => item.id === report.id)) {
          c.operations.invalidate('reports'); return;
        }
        const restore = c.focus.rememberIfWithin((c.reports()?.items ?? []).map((item) => 'report-' + item.id), 'report-' + report.id);
        c.reports.update((current) => reconcileReport(current, report.id, filter, updated));
        c.selected.update((current) => { const next = new Set(current); next.delete(report.id); return next; });
        if (!c.selected().size) { c.bulkNote.set(''); }
        if (c.page() > 0 && c.reports()?.items.length === 0) { c.page.update((value) => value - 1); c.loadReports(true); }
        else if (restore) { c.focus.settle(); }
        c.notes.update((current) => { const next = { ...current }; delete next[report.id]; return next; });
        c.toast.success(resolve ? c.i18n.t('Denuncia resuelta.') : c.i18n.t('Denuncia descartada.'));
        c.loadOverview();
      },
      error: (error) => {
        if (c.destroy.destroyed) { return; }
        if (!this.sameView(filter, page, version)) { c.operations.invalidate('reports'); return; }
        c.toast.error(problemMessage(error, resolve ? c.i18n.t('No se pudo resolver la denuncia.')
          : c.i18n.t('No se pudo descartar la denuncia.')));
      },
    }));
  }

  async deleteReported(report: Report): Promise<void> {
    const c = this.context;
    if (!c.session.canShow('reports') || !c.session.canShow('posts') || !c.active() || !report.postId || !c.canDelete()
        || this.destroying() !== null || this.decisions()[report.id] || this.bulkBusy() !== null
        || this.confirmingBulk || this.confirming.size > 0) { return; }
    const filter = c.filter(), page = c.page(), version = c.version();
    const scope = c.session.confirmation('reports', 'posts');
    this.confirming.add(report.id);
    let ok: boolean;
    try {
      ok = await c.confirm.confirm({
        title: c.i18n.t('Eliminar mensaje denunciado'),
        message: c.i18n.t('El mensaje desaparecerá del hilo. La denuncia seguirá abierta para que puedas registrar su resolución.'),
        confirmLabel: c.i18n.t('Eliminar mensaje'), danger: true,
      }, scope);
    } finally { this.confirming.delete(report.id); }
    if (!ok || c.destroy.destroyed || !scope.isCurrent() || !c.active()) { return; }
    if (!this.current(filter, page, [report.id], version) || !c.canDelete() || this.destroying() !== null
        || this.decisions()[report.id] || this.bulkBusy() !== null
        || !c.reports()?.items.some((item) => item.id === report.id && item.postId === report.postId)) { this.changed(); return; }
    c.operations.deletePost(report.id, () => c.api.deletePost(report.postId),
      c.session.guard(['reports', 'posts'], c.operations.invalidate.bind(c.operations, 'reports'), {
      next: () => {
        if (c.destroy.destroyed) { return; }
        if (!this.sameView(filter, page, version) || !c.reports()?.items.some((item) => item.id === report.id)) {
          c.operations.invalidate('reports'); return;
        }
        c.focus.rememberIfWithin(c.reports()!.items.map((item) => 'report-' + item.id), 'report-' + report.id);
        // A different report may have been selected while the deletion ran.
        c.loadReports(true);
        c.toast.success(c.i18n.t('Mensaje eliminado.'));
      },
      error: (error) => {
        if (c.destroy.destroyed) { return; }
        if (!this.sameView(filter, page, version)) { c.operations.invalidate('reports'); return; }
        c.toast.error(problemMessage(error, c.i18n.t('No se pudo eliminar el mensaje.')));
      },
    }));
  }

}
