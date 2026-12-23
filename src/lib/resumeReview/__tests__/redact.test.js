const { containsPlaceholder, isOnlyPlaceholders, redact } = require('../redact');
const { findPhoneSpans } = require('../phonePatterns');
const { normalizeCvText } = require('../normalizeText');

// Entirely synthetic identity and CV.
const IDS = {
  firstName: 'Aarav',
  lastName: 'Synthetic',
  emails: ['aarav.login@example.com', 'aarav.alt@example.org'],
  phone: '+91 98765 43210',
  rollNumber: '21CS1045',
  enrollmentNumber: 'EN2021-0099',
  dateOfBirth: '2003-04-07',
  collegeName: 'Example Institute of Technology',
};

const CV = normalizeCvText(`Aarav Synthetic
aarav.synthetic@example.com | +91 98765 43210 | linkedin.com/in/aarav-synthetic | https://github.com/aarav-s
CAREER OBJECTIVE
Final-year student. Addressed customer complaints during a college fest.
EDUCATION
B.Tech, Computer Science, Example Institute of Technology, Pune, 2022 – 2026
Roll No: 21CS1045 | Enrolment: EN2021-0099
Class XII, Example Public School, 2022
PROJECTS
Campus Event App – built with React Native at Example Labs Pvt Ltd.
PERSONAL DETAILS
Date of Birth: 07/04/2003
Father's Name: Rakesh Synthetic
Religion: Example
Marital Status: Single
Gender: Male
Address: 12, Example Road, Kothrud,
Pune, Maharashtra 411038
Aadhaar: 1234 5678 9012
PAN: ABCDE1234F
Languages Known: English, Hindi, Marathi
Declaration
I hereby declare that the above information is true. Aarav`);

describe('redact — what is removed', () => {
  const { redacted, counts } = redact(CV, IDS);

  test('none of the synthetic identifiers survive', () => {
    for (const s of [
      'Aarav', 'Synthetic', 'aarav.synthetic@example.com', '98765', '43210', 'linkedin.com/in/aarav-synthetic',
      'github.com/aarav-s', '21CS1045', 'EN2021-0099', '07/04/2003', 'Rakesh', 'Single', 'Male', '411038',
      '1234 5678 9012', 'ABCDE1234F', 'Example Road', 'Kothrud', 'Example Institute of Technology',
    ]) {
      expect(redacted).not.toContain(s);
    }
  });

  test('review content stays: degree, other institutions, employers, projects, years, skills', () => {
    for (const s of ['B.Tech, Computer Science', 'Example Public School', 'Example Labs Pvt Ltd', 'Campus Event App', '2022 – 2026', 'React Native']) {
      expect(redacted).toContain(s);
    }
  });

  test('headings and labels stay so structure is still readable', () => {
    for (const s of ['EDUCATION', 'PERSONAL DETAILS', 'Date of Birth: [PERSONAL]', "Father's Name: [PERSONAL]", 'Religion: [PERSONAL]', 'Declaration']) {
      expect(redacted).toContain(s);
    }
  });

  test('"Addressed customer complaints" is not treated as an address line', () => {
    expect(redacted).toContain('Addressed customer complaints during a college fest.');
  });

  test('placeholder counts are reported (metadata only)', () => {
    expect(counts['[NAME]']).toBeGreaterThanOrEqual(2);
    expect(counts['[EMAIL]']).toBe(1);
    expect(counts['[LINK]']).toBe(2);
    expect(counts['[COLLEGE]']).toBe(1);
    expect(counts['[ID]']).toBeGreaterThanOrEqual(2);
  });
});

describe('redact — patterns without account data', () => {
  test.each([
    ['email', 'Mail me at someone.else+cv@example.co.in today', '[EMAIL]'],
    ['www link', 'See www.example.com/portfolio for more', '[LINK]'],
    ['Indian mobile', 'Call 9876543210 now', '[PHONE]'],
    ['mobile with +91 and dashes', 'Call +91-98765-43210 now', '[PHONE]'],
    ['Aadhaar-like', 'ID 2345 6789 0123 here', '[ID]'],
    ['PAN-like', 'PAN BCDEF2345G here', '[ID]'],
    ['PIN on an address line', 'Flat 4, Example Nagar, Nagpur 440010', '[PIN]'],
  ])('%s', (_n, input, ph) => {
    expect(redact(input).redacted).toContain(ph);
  });

  test('years, CGPA and a 6-digit number outside an address line stay', () => {
    const t = 'B.Tech 2022 - 2026, CGPA 8.4. Built an app with 100000 users.';
    expect(redact(t).redacted).toBe(t);
  });

  test('date of birth from the account in several formats', () => {
    for (const s of ['07/04/2003', '7-4-2003', '2003-04-07', '7 April 2003', '7th Apr 2003', 'April 7, 2003']) {
      expect(redact(`Born ${s}.`, { dateOfBirth: '2003-04-07' }).redacted).toBe('Born [DOB].');
    }
  });

  test('name parts shorter than 3 letters are not removed on their own; full name still is', () => {
    const r = redact('Om Li and Om Li wrote it. Om is short.', { firstName: 'Om', lastName: 'Li' });
    expect(r.redacted).toBe('[NAME] and [NAME] wrote it. Om is short.');
  });

  test('Unicode names are removed as whole words only', () => {
    const r = redact('Zoë Synthetic. Zoëtic is not a name.', { firstName: 'Zoë', lastName: 'Synthetic' });
    expect(r.redacted).toBe('[NAME]. Zoëtic is not a name.');
  });

  describe('middle names between the account first and last name', () => {
    const ids = { firstName: 'Ravi', lastName: 'Synthetic' };
    test.each([
      ['Ravi Kumar Synthetic', '[NAME]'],
      ['RAVI KUMAR SYNTHETIC', '[NAME]'],
      ['Ravi K. Synthetic', '[NAME]'],
      ['Ravi K Synthetic', '[NAME]'],
      ['Ravi Kumar Teja Synthetic', '[NAME]'],
      ['Ravi Kumar-Rao Synthetic | Pune', '[NAME] | Pune'],
    ])('%s', (text, expected) => {
      expect(redact(text, ids).redacted).toBe(expected);
    });

    test('unrelated content stays', () => {
      const t = [
        'Ravi and Synthetic', // a joining word is not a middle name
        'Ravi worked with Synthetic', // lower-case words are not names
        'Guided by Dr. Kumar at Kumar Industries.', // the middle name is not removed elsewhere
        'Ravi Kumar Teja Rao Synthetic', // more than two words between: left to the per-part rule
        'Ravi\nKumar Synthetic', // a line break ends the name
      ].join('\n');
      expect(redact(t, ids).redacted).toBe(
        [
          '[NAME] and [NAME]',
          '[NAME] worked with [NAME]',
          'Guided by Dr. Kumar at Kumar Industries.',
          '[NAME] Kumar Teja Rao [NAME]',
          '[NAME]\nKumar [NAME]',
        ].join('\n'),
      );
    });

    test('the position map still expands a middle-name placeholder to the whole original name', () => {
      const src = 'Ravi Kumar Synthetic\nBuilt an app.';
      const r = redact(src, ids);
      const at = r.redacted.indexOf('[NAME]');
      const m = r.mapRange(at, at + 6);
      expect(src.slice(m.start, m.end)).toBe('Ravi Kumar Synthetic');
    });
  });

  test('a college named "The …" is removed with and without "The"', () => {
    const r = redact('Studied at Example University. The Example University fest.', { collegeName: 'The Example University' });
    expect(r.redacted).toBe('Studied at [COLLEGE]. [COLLEGE] fest.');
  });
});

describe('redact — position map (R11)', () => {
  const { redacted, mapRange } = redact(CV, IDS);

  test('a range inside plain text maps to the same original text', () => {
    const quote = 'Campus Event App';
    const at = redacted.indexOf(quote);
    const m = mapRange(at, at + quote.length);
    expect(CV.slice(m.start, m.end)).toBe(quote);
  });

  test('a range that touches a placeholder expands to the whole original value', () => {
    const quote = 'B.Tech, Computer Science, [COLLEGE], Pune';
    const at = redacted.indexOf(quote);
    expect(at).toBeGreaterThanOrEqual(0);
    const m = mapRange(at, at + quote.length);
    expect(CV.slice(m.start, m.end)).toBe('B.Tech, Computer Science, Example Institute of Technology, Pune');
  });

  test('a range starting inside a placeholder starts at the original value', () => {
    const at = redacted.indexOf('[NAME]');
    const m = mapRange(at + 2, at + 6);
    expect(CV.slice(m.start, m.end)).toBe('Aarav Synthetic');
  });

  test('every plain character maps back exactly (round trip)', () => {
    const r = redact(CV, IDS);
    for (const s of r.segments.filter((x) => !x.placeholder)) {
      expect(CV.slice(s.oStart, s.oEnd)).toBe(r.redacted.slice(s.rStart, s.rEnd));
    }
    expect(r.segments[0].rStart).toBe(0);
    expect(r.segments[r.segments.length - 1].oEnd).toBe(CV.length);
  });

  test('empty or out-of-range ranges give null', () => {
    expect(mapRange(5, 5)).toBeNull();
    expect(mapRange(redacted.length + 10, redacted.length + 20)).toBeNull();
  });

  test('text without identifiers is unchanged and maps 1:1', () => {
    const t = 'Built a weather app.';
    const r = redact(t);
    expect(r.redacted).toBe(t);
    expect(r.mapRange(6, 7)).toEqual({ start: 6, end: 7 });
  });
});

describe('placeholder helpers', () => {
  test('isOnlyPlaceholders and containsPlaceholder', () => {
    expect(isOnlyPlaceholders('[NAME] [EMAIL] | ')).toBe(true);
    expect(isOnlyPlaceholders('[NAME] wrote')).toBe(false);
    expect(containsPlaceholder('at [COLLEGE]')).toBe(true);
    expect(containsPlaceholder('at college')).toBe(false);
  });
});

describe('findPhoneSpans', () => {
  test('returns exact spans', () => {
    const t = 'Tel: +91 98765 43210, alt 9123456780.';
    const spans = findPhoneSpans(t).map((s) => t.slice(s.start, s.end));
    expect(spans).toEqual(['+91 98765 43210', '9123456780']);
  });
});
