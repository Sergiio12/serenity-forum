import { FeedbackService } from '../../core/feedback.service';

type ReportFeedbackKind = 'info' | 'error';

/**
 * A previous report may finish while another modal is open. Keep its result
 * until that modal closes instead of hiding a toast behind the backdrop or
 * attributing the result to the wrong report. The owner drops it on a session
 * or view change so one account never sees another account's result.
 */
export class DeferredReportFeedback {
  private pending: Array<{ kind: ReportFeedbackKind; message: string }> = [];

  constructor(private readonly feedback: FeedbackService) {}

  defer(kind: ReportFeedbackKind, message: string): void { this.pending.push({ kind, message }); }

  flush(): void {
    const ready = this.pending;
    this.pending = [];
    ready.forEach(({ kind, message }) => this.feedback[kind](message));
  }

  discard(): void { this.pending = []; }
}
