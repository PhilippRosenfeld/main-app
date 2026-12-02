import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { ANONYMOUS } from '../../service/auth.interceptor';
import { ThemeService } from '../../service/theme.service';
import { HomeComponent, isRecentReading } from './home-component';

/** Local timestamp without zone, as the sensor API sends it. */
function localTimestamp(date: Date): string {
  const pad = (value: number) => String(value).padStart(2, '0');
  return (
    `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}` +
    `T${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}`
  );
}

describe('isRecentReading', () => {
  const now = new Date(2026, 11, 2, 18, 0).getTime();

  it('accepts a reading from a few minutes ago', () => {
    expect(isRecentReading('2026-12-02T17:55:00', now)).toBe(true);
  });

  it('rejects an old reading and an unreadable timestamp', () => {
    expect(isRecentReading('2026-03-31T00:12:19.897421', now)).toBe(false);
    expect(isRecentReading('not a date', now)).toBe(false);
  });

  it('reads a timestamp with a zone offset as that moment, wherever the visitor is', () => {
    const utcNow = Date.UTC(2026, 11, 2, 17, 0);

    expect(isRecentReading('2026-12-02T17:55:00+01:00', utcNow)).toBe(true);
    expect(isRecentReading('2026-12-02T16:55:00Z', utcNow)).toBe(true);
    // 16:30 UTC, half an hour before now.
    expect(isRecentReading('2026-12-02T17:30:00+01:00', utcNow)).toBe(false);
  });
});

describe('HomeComponent', () => {
  async function render() {
    TestBed.configureTestingModule({
      providers: [provideRouter([]), provideHttpClient(), provideHttpClientTesting()],
    });
    TestBed.inject(ThemeService).style.set('tenebrae');
    const fixture = TestBed.createComponent(HomeComponent);
    await fixture.whenStable();
    const http = TestBed.inject(HttpTestingController);
    const status = () => fixture.nativeElement.querySelector('.hero-status') as HTMLElement;
    const respond = async (body: object | null, error = false) => {
      const request = http.expectOne('/api/atmo');
      // Sent for any visitor, so a 401 must not lead to the login page.
      expect(request.request.context.get(ANONYMOUS)).toBe(true);
      if (error) request.flush('down', { status: 503, statusText: 'Unavailable' });
      else request.flush(body);
      await fixture.whenStable();
    };
    return { status, respond };
  }

  it('says watching while PanOpSys sends fresh readings', async () => {
    const { status, respond } = await render();

    await respond({
      temp: 22,
      humidity: 50,
      pressure: 1013,
      timestamp: localTimestamp(new Date()),
    });

    expect(status().textContent!.replace(/\s+/g, ' ').trim()).toBe('Panopticon · watching');
    expect(status().dataset['status']).toBe('active');
  });

  it('says inactive when the latest reading is old', async () => {
    const { status, respond } = await render();

    await respond({ temp: 22, humidity: 50, pressure: 1013, timestamp: '2026-03-31T00:12:19' });

    expect(status().textContent!.replace(/\s+/g, ' ').trim()).toBe('Panopticon · inactive');
  });

  it('says inactive when the sensor API cannot be reached', async () => {
    const { status, respond } = await render();

    await respond(null, true);

    expect(status().dataset['status']).toBe('inactive');
  });
});
