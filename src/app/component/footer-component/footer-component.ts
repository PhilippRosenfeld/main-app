import { Component } from '@angular/core';
import versionInfo from '../../../../public/version.json';

@Component({
  selector: 'app-footer',
  template: `
    <footer class="footer">
      <span>Mezzanine</span>
      <span class="footer-version" title="Deployed version">v{{ version }}</span>
    </footer>
  `,
})
export class FooterComponent {
  protected readonly version = versionInfo.version;
}
