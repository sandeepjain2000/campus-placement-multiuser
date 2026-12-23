import {
  cleanQueryText,
  extractDateConstraint,
  extractEligibleOnly,
  extractLocalConstraints,
  extractPayConstraint,
  normalizeText,
  stemToken,
  tokenMatches,
  tokenizeField,
  tokenizeQuery,
  withinOneEdit,
} from '@/lib/aiSearch/localQuery';

describe('normalize and tokenize', () => {
  it('lower-cases, strips punctuation, keeps + # and ₹', () => {
    expect(normalizeText('  C++ / Node.JS, (React)!  ')).toBe('c++ node js react');
    expect(normalizeText('Pay ₹15,000')).toBe('pay ₹15 000');
  });

  it('removes control characters', () => {
    expect(cleanQueryText('react\u0000\u0007  developer\n')).toBe('react developer');
  });

  it('stems plurals and -ing lightly, and leaves short tokens', () => {
    expect(stemToken('developers')).toBe('developer');
    expect(stemToken('companies')).toBe('company');
    expect(stemToken('testing')).toBe('test');
    expect(stemToken('js')).toBe('js');
    expect(stemToken('ios')).toBe('ios');
    expect(stemToken('class')).toBe('class');
  });

  it('tokenizeQuery drops stopwords and duplicates, tokenizeField keeps them', () => {
    expect(tokenizeQuery('Looking for a React developer job, react!')).toEqual(['react', 'developer']);
    expect(tokenizeField('Head of Product')).toEqual(['head', 'of', 'product']);
  });
});

describe('token matching', () => {
  it('matches equal, prefix (>=3 chars) and one typo (>=5 chars)', () => {
    expect(tokenMatches('react', 'react')).toBe(true);
    expect(tokenMatches('dev', 'developer')).toBe(true);
    expect(tokenMatches('de', 'developer')).toBe(false);
    expect(tokenMatches('devloper', 'developer')).toBe(true);
    expect(tokenMatches('java', 'javascript')).toBe(true);
    expect(tokenMatches('react', 'angular')).toBe(false);
  });

  it('withinOneEdit handles insert, delete and substitute', () => {
    expect(withinOneEdit('react', 'reakt')).toBe(true);
    expect(withinOneEdit('react', 'reac')).toBe(true);
    expect(withinOneEdit('react', 'reaact')).toBe(true);
    expect(withinOneEdit('react', 'rxxct')).toBe(false);
  });
});

// The decision to call DeepSeek moved to routing.js (see routing.test.js).

describe('extractPayConstraint', () => {
  const minOf = (amount, inclusive, unit, period = null) => ({ minInr: amount, maxInr: null, minInclusive: inclusive, maxInclusive: true, unit, period });
  const maxOf = (amount, inclusive, unit, period = null) => ({ minInr: null, maxInr: amount, minInclusive: true, maxInclusive: inclusive, unit, period });

  it('reads thousands and lakh figures with direction and strictness', () => {
    expect(extractPayConstraint('internships paying over 15k')).toEqual(minOf(15000, false, 'k'));
    expect(extractPayConstraint('stipend above ₹20,000')).toEqual(minOf(20000, false, 'plain'));
    expect(extractPayConstraint('jobs at least 12 lpa')).toEqual(minOf(1200000, true, 'lakh', 'year'));
    expect(extractPayConstraint('under 8 lakh')).toEqual(maxOf(800000, false, 'lakh'));
    expect(extractPayConstraint('up to 8 lakh')).toEqual(maxOf(800000, true, 'lakh'));
    expect(extractPayConstraint('15k+ internship')).toEqual(minOf(15000, true, 'k'));
    expect(extractPayConstraint('8 LPA jobs')).toEqual(minOf(800000, true, 'lakh', 'year'));
    expect(extractPayConstraint('salary above 8L')).toEqual(minOf(800000, false, 'lakh'));
  });

  it('reads ranges with the unit on either side; both ends inclusive', () => {
    const range = (lo, hi, unit, period = null) => ({ minInr: lo, maxInr: hi, minInclusive: true, maxInclusive: true, unit, period });
    expect(extractPayConstraint('jobs paying between 6 and 10 LPA')).toEqual(range(600000, 1000000, 'lakh', 'year'));
    expect(extractPayConstraint('6-10 LPA')).toEqual(range(600000, 1000000, 'lakh', 'year'));
    expect(extractPayConstraint('6 to 10 lakh')).toEqual(range(600000, 1000000, 'lakh'));
    expect(extractPayConstraint('6 lakh to 10')).toEqual(range(600000, 1000000, 'lakh'));
    expect(extractPayConstraint('15k-20k internships')).toEqual(range(15000, 20000, 'k'));
    expect(extractPayConstraint('₹40,000 - ₹60,000 per month')).toEqual(range(40000, 60000, 'plain', 'month'));
    expect(extractPayConstraint('10 to 6 lakh')).toEqual(range(600000, 1000000, 'lakh'));
  });

  it('reads the pay period', () => {
    expect(extractPayConstraint('at least ₹50,000 per month').period).toBe('month');
    expect(extractPayConstraint('minimum 50k monthly').period).toBe('month');
    expect(extractPayConstraint('at least ₹50,000/month').period).toBe('month');
    expect(extractPayConstraint('over 50k pm').period).toBe('month');
    expect(extractPayConstraint('more than 8 lakh per year').period).toBe('year');
    expect(extractPayConstraint('over 8 lakh per annum').period).toBe('year');
    expect(extractPayConstraint('over 50k').period).toBeNull();
  });

  it('does not read durations or counts as ranges', () => {
    expect(extractPayConstraint('2-3 years experience')).toBeNull();
    expect(extractPayConstraint('between 2 and 3 years')).toBeNull();
    expect(extractPayConstraint('top 10 - 20 companies')).toBeNull();
    expect(extractPayConstraint('java and 10 developers')).toBeNull();
  });

  it('does not mistake durations, counts or bare numbers for money', () => {
    expect(extractPayConstraint('3 months internship')).toBeNull();
    expect(extractPayConstraint('over 2 years experience')).toBeNull();
    expect(extractPayConstraint('java 8 developer')).toBeNull();
    expect(extractPayConstraint('15 kotlin developer')).toBeNull();
    expect(extractPayConstraint('top 10 companies')).toBeNull();
  });
});

describe('extractDateConstraint', () => {
  it('reads presets and the field cue', () => {
    expect(extractDateConstraint('jobs closing this month')).toEqual({ field: 'deadline', preset: 'this_month' });
    expect(extractDateConstraint('internships starting next month')).toEqual({ field: 'start', preset: 'next_month' });
    expect(extractDateConstraint('closing in 10 days')).toEqual({ field: 'deadline', preset: 'within_days:10' });
    expect(extractDateConstraint('drives this week')).toEqual({ field: 'drive', preset: 'this_week' });
    expect(extractDateConstraint('apply by today')).toEqual({ field: 'deadline', preset: 'today' });
    expect(extractDateConstraint('internship starting in june')).toEqual({ field: 'start', preset: 'month:6' });
  });

  it('returns null when there is no date phrase and a null field when no cue', () => {
    expect(extractDateConstraint('react developer')).toBeNull();
    expect(extractDateConstraint('opportunities this week')).toEqual({ field: null, preset: 'this_week' });
  });
});

describe('extractEligibleOnly and extractLocalConstraints', () => {
  it('only fires on an explicit ask', () => {
    expect(extractEligibleOnly('hackathons i am eligible for')).toBe(true);
    expect(extractEligibleOnly('internships that i can apply to')).toBe(true);
    expect(extractEligibleOnly('eligibility criteria design')).toBe(false);
  });

  it('collects modes, pay, date and eligibility together', () => {
    const c = extractLocalConstraints('remote jobs paying over 12 lpa closing this month that i can apply to');
    expect(c.modes).toEqual(['remote']);
    expect(c.pay).toEqual({ minInr: 1200000, maxInr: null, minInclusive: false, maxInclusive: true, unit: 'lakh', period: 'year' });
    expect(c.date).toEqual({ field: 'deadline', preset: 'this_month' });
    expect(c.eligibleOnly).toBe(true);
  });

  it('does not treat "on campus" as on-site', () => {
    expect(extractLocalConstraints('on campus drives').modes).toEqual(['on_campus']);
  });
});
