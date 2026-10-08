import { HttpClient, HttpParams } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';

import {
  Page,
  SafetyOutcome,
  SafetyOverview,
  SafetySeverity,
  SafetySignal,
  SafetySignalStatus,
  SafetyTerm,
} from './models/api.models';

/**
 * Safety signals: the queue the team reviews and the lexicon the
 * administration curates. Kept apart from the main API facade, which has
 * grown to the size the guard warns about.
 */
@Injectable({ providedIn: 'root' })
export class SafetyApi {
  private readonly http = inject(HttpClient);

  queue(status: SafetySignalStatus | null, page = 0, size = 20): Observable<Page<SafetySignal>> {
    let params = new HttpParams().set('page', page).set('size', size);
    if (status) {
      params = params.set('status', status.toLowerCase());
    }
    return this.http.get<Page<SafetySignal>>('/api/moderation/safety', { params });
  }

  overview(): Observable<SafetyOverview> {
    return this.http.get<SafetyOverview>('/api/moderation/safety/overview');
  }

  history(username: string): Observable<SafetySignal[]> {
    return this.http.get<SafetySignal[]>(`/api/moderation/safety/members/${encodeURIComponent(username)}`);
  }

  review(key: string, outcome: SafetyOutcome, note: string | null): Observable<SafetySignal> {
    return this.http.post<SafetySignal>(`/api/moderation/safety/${key}/review`, { outcome, note });
  }

  terms(): Observable<SafetyTerm[]> {
    return this.http.get<SafetyTerm[]>('/api/admin/safety-terms');
  }

  createTerm(pattern: string, severity: SafetySeverity): Observable<SafetyTerm> {
    return this.http.post<SafetyTerm>('/api/admin/safety-terms', { pattern, severity });
  }

  setTermEnabled(id: number, enabled: boolean): Observable<SafetyTerm> {
    return this.http.put<SafetyTerm>(`/api/admin/safety-terms/${id}/enabled`, { enabled });
  }

  deleteTerm(id: number): Observable<void> {
    return this.http.delete<void>(`/api/admin/safety-terms/${id}`);
  }
}
