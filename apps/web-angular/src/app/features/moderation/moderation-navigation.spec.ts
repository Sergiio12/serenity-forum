import { revealCurrentSection } from './moderation-navigation';

describe('moderation navigation', () => {
  it('reveals an off-screen destination in the strip without scrolling the document', () => {
    const nav = document.createElement('nav');
    const current = document.createElement('a');
    current.setAttribute('aria-current', 'page');
    nav.appendChild(current);
    Object.defineProperty(nav, 'scrollWidth', { value: 800 });
    Object.defineProperty(nav, 'clientWidth', { value: 300 });
    jest.spyOn(nav, 'getBoundingClientRect').mockReturnValue({ left: 0, right: 300 } as DOMRect);
    const itemRect = jest.spyOn(current, 'getBoundingClientRect').mockReturnValue({ left: 330, right: 410 } as DOMRect);
    revealCurrentSection(nav);
    expect(nav.scrollLeft).toBe(118);
    itemRect.mockReturnValue({ left: -20, right: 60 } as DOMRect);
    revealCurrentSection(nav);
    expect(nav.scrollLeft).toBe(90);
    itemRect.mockReturnValue({ left: 20, right: 100 } as DOMRect);
    revealCurrentSection(nav);
    expect(nav.scrollLeft).toBe(90);
  });
});
