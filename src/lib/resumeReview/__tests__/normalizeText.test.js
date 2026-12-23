const { headingKey, normalizeCvText, splitSections } = require('../normalizeText');

describe('normalizeCvText', () => {
  test('cleans whitespace, zero-width characters, ligatures and line endings without changing words', () => {
    const raw = 'Aarav\u200B  Synthetic\r\n\r\n\r\n\r\nE\uFB03cient\u00A0team\tplayer\f  Skills  ';
    expect(normalizeCvText(raw)).toBe('Aarav Synthetic\n\nEfficient team player\nSkills');
  });

  test('empty input', () => {
    expect(normalizeCvText(null)).toBe('');
  });
});

describe('headingKey', () => {
  test.each([
    ['EDUCATION', 'education'],
    ['Academic Qualifications:', 'education'],
    ['Educational Qualification', 'education'],
    ['Work Experience', 'experience'],
    ['Professional Experience', 'experience'],
    ['INTERNSHIPS', 'internships'],
    ['Industrial Training', 'internships'],
    ['Summer Training', 'internships'],
    ['Academic Projects', 'projects'],
    ['Personal Projects', 'projects'],
    ['Projects & Internships', 'internships'],
    ['Technical Skills', 'skills'],
    ['Core Competencies', 'skills'],
    ['Certifications', 'certifications'],
    ['Courses and Workshops', 'certifications'],
    ['Achievements and Awards', 'achievements'],
    ['Positions of Responsibility', 'activities'],
    ['Extra-Curricular Activities', 'activities'],
    ['Hackathons', 'activities'],
    ['Career Objective', 'summary'],
    ['Professional Summary', 'summary'],
    ['Personal Details', 'personal'],
    ['Declaration', 'personal'],
    ['Hobbies', 'other'],
    ['Languages Known', 'other'],
    ['TECHNICAL PROFICIENCY', 'skills'],
    ['Areas of Expertise', 'skills'],
    ['MINI PROJECTS', 'projects'],
  ])('%p → %p', (text, key) => {
    expect(headingKey(text)).toBe(key);
  });

  test.each([
    'Python, React, SQL',
    'Built a React app for campus events.',
    'B.Tech Computer Science 2022 - 2026',
    'aarav@example.com',
    'Example Institute of Technology',
    'and of details',
    'Skills are important for a career in software because employers look for them',
  ])('%p is not a heading', (text) => {
    expect(headingKey(text)).toBeNull();
  });
});

describe('splitSections', () => {
  test('assigns lines to sections and keeps positions in the reviewed text', () => {
    const text = 'Name\nname@example.com\nEDUCATION\nB.Tech, 2022 - 2026\nSkills: Python, SQL';
    const s = splitSections(text);
    expect(s.headings.map((h) => h.key)).toEqual(['education', 'skills']);
    expect(s.lines[0].section).toBe('header');
    expect(s.lines[3].section).toBe('education');
    expect(s.lines[4].section).toBe('skills');
    expect([...s.present].sort()).toEqual(['education', 'skills']);
    for (const l of s.lines) expect(text.slice(l.start, l.end)).toBe(l.text);
  });
});
