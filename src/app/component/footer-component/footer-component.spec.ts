import { TestBed } from '@angular/core/testing';
import pkg from '../../../../package.json';
import { FooterComponent } from './footer-component';

describe('FooterComponent', () => {
  it('shows the package version', async () => {
    const fixture = TestBed.createComponent(FooterComponent);
    await fixture.whenStable();

    const text = (fixture.nativeElement as HTMLElement).querySelector(
      '.footer-version',
    )?.textContent;
    expect(text).toBe(`v${pkg.version} · demo`);
  });
});
