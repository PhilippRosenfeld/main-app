import { Pipe, PipeTransform } from '@angular/core';
import { formatCents } from './finance.format';
import { Cents } from './finance.model';

/** Formats an amount in cents as euros, e.g. 123456 -> "€1,234.56". */
@Pipe({ name: 'euro' })
export class EuroPipe implements PipeTransform {
  transform(cents: Cents): string {
    return formatCents(cents);
  }
}
