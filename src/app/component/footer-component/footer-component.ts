import { Component } from '@angular/core';
import versionInfo from '../../../../public/version.json';
import { environment } from '../../../environments/environment';

@Component({
  selector: 'app-footer',
  template: `
    <footer class="footer">
      <span>Mezzanine</span>
      <span class="footer-version" title="Deployed version">v{{ version }} · {{ variant }}</span>
    </footer>
  `,
})
export class FooterComponent {
  protected readonly version = versionInfo.version;
  protected readonly variant = environment.variant;
}
