import { safeInternalPath } from '@/lib/safeInternalPath';

describe('safeInternalPath', () => {
  test.each([
    '/dashboard/student/drives',
    '/dashboard/student/internships',
    '/dashboard/alumni/jobs',
    '/dashboard/alerts',
    '/dashboard/student/projects?filter=open',
    '/dashboard/student/hackathons#top',
    '/',
  ])('accepts %s', (v) => {
    expect(safeInternalPath(v)).toBe(v);
  });

  test('trims surrounding whitespace on a valid path', () => {
    expect(safeInternalPath('  /dashboard/student/drives \n')).toBe('/dashboard/student/drives');
  });

  test.each([
    ['protocol-relative', '//evil.test/x'],
    ['absolute https', 'https://evil.test/dashboard'],
    ['absolute http', 'http://localhost:3000/dashboard'],
    ['javascript scheme', 'javascript:alert(1)'],
    ['data scheme', 'data:text/html,<script>1</script>'],
    ['mailto', 'mailto:a@b.test'],
    ['relative without slash', 'dashboard/student/drives'],
    ['backslash', '/dashboard\\evil'],
    ['leading backslash trick', '/\\evil.test'],
    ['tab inside', '/dash\tboard'],
    ['newline inside', '/dashboard\n/x'],
    ['null byte', '/dashboard/\u0000x'],
    ['space inside', '/dash board'],
    ['dot dot segment', '/dashboard/../admin'],
    ['dot segment', '/dashboard/./x'],
    ['encoded dot dot', '/dashboard/%2e%2e/admin'],
    ['encoded slash', '/dashboard%2f%2fevil.test'],
    ['encoded backslash', '/dashboard%5cevil'],
    ['encoded null', '/dashboard/%00'],
    ['empty', ''],
    ['only spaces', '   '],
    ['over 255 characters', `/${'a'.repeat(260)}`],
  ])('rejects %s', (_name, v) => {
    expect(safeInternalPath(v)).toBeNull();
  });

  test.each([null, undefined, 42, {}, [], true])('rejects non-string %p', (v) => {
    expect(safeInternalPath(v)).toBeNull();
  });
});
