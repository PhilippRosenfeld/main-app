import { LINE_STYLE, accountColors } from './finance-balance-chart';

describe('accountColors', () => {
  const palette = ['white', 'red', 'lilac', 'grey', 'pink', 'purple', 'mauve', 'dark grey', 'wine'];

  it('gives every account its own color, without the greys and the net worth color', () => {
    expect(accountColors(3, palette)).toEqual(['red', 'lilac', 'pink']);
    expect(accountColors(6, palette)).not.toContain('grey');
    expect(new Set(accountColors(6, palette)).size).toBe(6);
  });

  it('repeats the colors beyond six accounts', () => {
    expect(accountColors(7, palette)[6]).toBe('red');
  });
});

describe('LINE_STYLE', () => {
  it('draws straight lines between the months', () => {
    expect(LINE_STYLE.tension).toBe(0);
  });
});
