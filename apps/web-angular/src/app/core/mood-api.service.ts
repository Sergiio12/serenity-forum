import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';
import { MoodSummary } from './models/api.models';

/**
 * The member's private mood journal. Kept apart from the main API facade,
 * which has grown to the size the guard warns about; nothing here is ever
 * about anybody but the caller.
 */
@Injectable({ providedIn: 'root' })
export class MoodApi {
  private readonly http = inject(HttpClient);

  /** The caller's private mood journal overview. */
  moodSummary(): Observable<MoodSummary> {
    return this.http.get<MoodSummary>('/api/mood/me');
  }

  /** Creates or replaces today's mood check-in. */
  saveMood(mood: number, note: string): Observable<MoodSummary> {
    return this.http.put<MoodSummary>('/api/mood/today', { mood, note });
  }

  /** Removes today's check-in (S-99); the fresh overview comes back. */
  forgetMoodToday(): Observable<MoodSummary> {
    return this.http.delete<MoodSummary>('/api/mood/today');
  }

  /** Erases the whole mood journal of the caller, history included (S-99). */
  clearMoodJournal(): Observable<void> {
    return this.http.delete<void>('/api/mood');
  }
}
