const { spellingStylesIn, hasMixedSpellingStyles } = require('../spellingStyles');

describe('spellingStyles', () => {
  test.each([
    ['Organised a workshop on PCB design.', { british: true, us: false }],
    ['Recognised as a top performer.', { british: true, us: false }],
    ['Analysed sales data; specialising in marketing; financial modelling.', { british: true, us: false }],
    ['Organized a hackathon and analyzed results.', { british: false, us: true }],
    ['Built REST APIs in Node.js.', { british: false, us: false }],
  ])('%p', (text, expected) => {
    expect(spellingStylesIn(text)).toEqual(expected);
  });

  test('mixed only when both styles appear', () => {
    expect(hasMixedSpellingStyles('Organised the fest. Optimized queries.')).toBe(true);
    expect(hasMixedSpellingStyles('Purchase behaviour and colour theory.')).toBe(false);
    expect(hasMixedSpellingStyles('Purchase behaviour; customer behavior.')).toBe(true);
    // Words that only look like the patterns are not counted.
    expect(hasMixedSpellingStyles('Emphasis on exercise; size and prize.')).toBe(false);
    expect(hasMixedSpellingStyles('')).toBe(false);
  });
});
