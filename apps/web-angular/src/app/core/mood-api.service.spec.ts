import { TestBed } from '@angular/core/testing';
import { HttpClientTestingModule, HttpTestingController } from '@angular/common/http/testing';

import { MoodApi } from './mood-api.service';
import { MoodSummary } from './models/api.models';

/**
 * Contract tests of the mood journal facade. They pin the four routes: the
 * widget is the only caller, so a drifted URL would silently turn the diary
 * into an error toast.
 */
describe('MoodApi', () => {
  let api: MoodApi;
  let http: HttpTestingController;
  const summary: MoodSummary = { today: null, streak: 0, longest: 0, recent: [] };

  beforeEach(() => {
    TestBed.configureTestingModule({ imports: [HttpClientTestingModule] });
    api = TestBed.inject(MoodApi);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  it('reads the private overview', () => {
    let result: MoodSummary | undefined;
    api.moodSummary().subscribe((value) => (result = value));

    const req = http.expectOne('/api/mood/me');
    expect(req.request.method).toBe('GET');
    req.flush(summary);
    expect(result?.streak).toBe(0);
  });

  it('writes today with the mood and the note', () => {
    api.saveMood(4, 'tarde tranquila').subscribe();

    const req = http.expectOne('/api/mood/today');
    expect(req.request.method).toBe('PUT');
    expect(req.request.body).toEqual({ mood: 4, note: 'tarde tranquila' });
    req.flush(summary);
  });

  it('unwrites today and empties the journal through the two deletes (S-99)', () => {
    api.forgetMoodToday().subscribe();
    const today = http.expectOne('/api/mood/today');
    expect(today.request.method).toBe('DELETE');
    today.flush(summary);

    api.clearMoodJournal().subscribe();
    const all = http.expectOne('/api/mood');
    expect(all.request.method).toBe('DELETE');
    all.flush(null, { status: 204, statusText: 'No Content' });
  });
});
