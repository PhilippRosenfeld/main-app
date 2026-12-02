import Chart, { ChartConfiguration, ChartType } from 'chart.js/auto';

/** Reads a design token (CSS custom property) of the active style and theme. */
export function cssToken(name: string): string {
  return getComputedStyle(document.documentElement).getPropertyValue(name).trim();
}

/** Adds transparency to a #rrggbb color; other color formats are returned unchanged. */
export function withAlpha(color: string, alpha: number): string {
  if (!/^#[0-9a-f]{6}$/i.test(color)) {
    return color;
  }
  return (
    color +
    Math.round(alpha * 255)
      .toString(16)
      .padStart(2, '0')
  );
}

/** Colors for chart series and slices, taken from the active style. */
export function chartPalette(): string[] {
  return [
    '--gold',
    '--accent-ink',
    '--chart-3',
    '--muted',
    '--accent',
    '--text',
    '--subtle',
    '--rule-strong',
  ].map(cssToken);
}

const SLICE_COLORS = 9;

/** Categorical colors for slices (--slice-1 …), taken from the active theme. */
export function slicePalette(): string[] {
  return Array.from({ length: SLICE_COLORS }, (_, index) => cssToken(`--slice-${index + 1}`));
}

/**
 * One color per slice, cycling through the palette. Slices sit in a ring, so the last
 * slice also touches the first; when they would match, the last one gets another color.
 */
export function sliceColors(count: number, palette: string[]): string[] {
  const colors = Array.from({ length: count }, (_, index) => palette[index % palette.length]);
  if (count > 2 && colors[count - 1] === colors[0]) {
    colors[count - 1] =
      palette.find((color) => color !== colors[0] && color !== colors[count - 2]) ?? colors[0];
  }
  return colors;
}

/** Tooltip options matching the active style. */
export function tooltipStyle() {
  const font = { family: cssToken('--font-num') };
  return {
    backgroundColor: cssToken('--surface'),
    titleColor: cssToken('--text'),
    bodyColor: cssToken('--muted'),
    borderColor: cssToken('--rule-strong'),
    borderWidth: 1,
    titleFont: font,
    bodyFont: font,
    padding: 10,
    cornerRadius: 2,
    boxPadding: 4,
  };
}

/**
 * Creates a chart, or returns undefined where the canvas cannot draw.
 * That is the case in unit tests (jsdom has no canvas), so components keep working there.
 */
export function createChart<T extends ChartType>(
  canvas: HTMLCanvasElement,
  config: ChartConfiguration<T>,
): Chart<T> | undefined {
  return canvas.getContext('2d') ? new Chart(canvas, config) : undefined;
}
