import { Pipe, PipeTransform } from '@angular/core';
import { Cents } from './finance.model';

const EURO = new Intl.NumberFormat('de-AT', { style: 'currency', currency: 'EUR' });

/** Formats an amount in cents as euros, e.g. 123456 -> "€ 1.234,56". */
export function formatCents(cents: Cents): string {
  return EURO.format(cents / 100);
}

@Pipe({ name: 'euro' })
export class EuroPipe implements PipeTransform {
  transform(cents: Cents): string {
    return formatCents(cents);
  }
}
