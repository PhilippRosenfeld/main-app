import { Component, computed, inject } from '@angular/core';
import { toObservable, toSignal } from '@angular/core/rxjs-interop';
import { RouterLink } from '@angular/router';
import { catchError, interval, map, of, startWith, switchMap } from 'rxjs';
import { environment } from '../../../environments/environment';
import { AtmoService } from '../../service/atmo.service';
import { AuthService } from '../../service/auth';
import { ThemeService } from '../../service/theme.service';

/** PanOpSys counts as active while its latest sensor reading is younger than this. */
const ACTIVE_WITHIN_MS = 15 * 60_000;
const CHECK_EVERY_MS = 60_000;

export type PanopsysStatus = 'checking' | 'active' | 'inactive';

/** Whether a reading's timestamp (server time, no zone, e.g. '2026-03-31T00:12:19') is recent. */
export function isRecentReading(timestamp: string, now = Date.now()): boolean {
  const time = new Date(timestamp).getTime();
  return !Number.isNaN(time) && now - time < ACTIVE_WITHIN_MS;
}

@Component({
  selector: 'app-home',
  standalone: true,
  imports: [RouterLink],
  templateUrl: './home-component.html',
})
export class HomeComponent {
  protected readonly auth = inject(AuthService);
  protected readonly theme = inject(ThemeService);
  protected readonly isDemo = environment.financeMode === 'demo';
  /** The live finance data (lan build) needs a sign-in. */
  protected readonly financeLocked = computed(() => !this.isDemo && !this.auth.isLoggedIn());

  private readonly atmo = inject(AtmoService);

  /** Only checked while the status line is shown, i.e. in the Tenebrae style. */
  protected readonly panopsys = toSignal(
    toObservable(this.theme.style).pipe(
      switchMap((style) =>
        style !== 'tenebrae'
          ? of<PanopsysStatus>('checking')
          : interval(CHECK_EVERY_MS).pipe(
              startWith(0),
              switchMap(() =>
                // Any visitor sees the status, so a 401 must not send them to the login page.
                this.atmo.getLatest({ anonymous: true }).pipe(
                  map((reading): PanopsysStatus =>
                    isRecentReading(reading.timestamp) ? 'active' : 'inactive',
                  ),
                  catchError(() => of<PanopsysStatus>('inactive')),
                ),
              ),
            ),
      ),
    ),
    { initialValue: 'checking' },
  );
}
