import { sliceColors } from './finance-chart';

describe('sliceColors', () => {
  const palette = ['a', 'b', 'c', 'd'];

  /** Pairs of neighbouring slices, including the last and the first. */
  const neighbours = (colors: string[]) =>
    colors.map((color, index) => [color, colors[(index + 1) % colors.length]]);

  it('uses the palette in order', () => {
    expect(sliceColors(3, palette)).toEqual(['a', 'b', 'c']);
  });

  it('never gives neighbouring slices the same color, also across the ring', () => {
    for (let count = 2; count <= 13; count++) {
      const colors = sliceColors(count, palette);
      expect(colors).toHaveLength(count);
      for (const [left, right] of neighbours(colors)) expect(left).not.toBe(right);
    }
  });

  it('recolors the last slice when it would match the first', () => {
    expect(sliceColors(5, palette)).toEqual(['a', 'b', 'c', 'd', 'b']);
  });
});
