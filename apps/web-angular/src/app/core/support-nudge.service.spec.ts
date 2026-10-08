import { SupportNudgeService } from './support-nudge.service';

/**
 * The support card appears when the API offers it and does not nag: a member
 * writing several difficult messages in one hour sees it once.
 */
describe('SupportNudgeService', () => {
  beforeEach(() => sessionStorage.clear());

  it('shows the card on the first offer and dismisses it on demand', () => {
    const nudge = new SupportNudgeService();
    expect(nudge.visible()).toBe(false);
    nudge.offer();
    expect(nudge.visible()).toBe(true);
    nudge.dismiss();
    expect(nudge.visible()).toBe(false);
  });

  it('stays quiet for a while after being shown, even across page loads', () => {
    const first = new SupportNudgeService();
    first.offer();
    first.dismiss();
    const later = new SupportNudgeService();
    later.offer();
    expect(later.visible()).toBe(false);
  });

  it('offers again once the quiet window has passed', () => {
    sessionStorage.setItem('serenity.support-card.shown-at', String(Date.now() - 2 * 60 * 60 * 1000));
    const nudge = new SupportNudgeService();
    nudge.offer();
    expect(nudge.visible()).toBe(true);
  });
});
