import { TestBed } from '@angular/core/testing';
import { ThemeService } from './theme.service';

describe('ThemeService', () => {
  beforeEach(() => localStorage.clear());
  afterEach(() => localStorage.clear());

  it('defaults to the dark Tenebrae style', () => {
    const theme = TestBed.inject(ThemeService);

    expect(theme.style()).toBe('tenebrae');
    expect(theme.resolved()).toBe('dark');
    expect(document.documentElement.getAttribute('data-style')).toBe('tenebrae');
  });

  it('switches and remembers the design style', () => {
    const theme = TestBed.inject(ThemeService);

    theme.setStyle('grimoire');

    expect(document.documentElement.getAttribute('data-style')).toBe('grimoire');
    expect(localStorage.getItem('style')).toBe('grimoire');
    expect(theme.cta()).toBe('Aperire');
  });

  it('ignores unknown stored styles', () => {
    localStorage.setItem('style', 'glass');
    expect(TestBed.inject(ThemeService).style()).toBe('tenebrae');
  });
});
