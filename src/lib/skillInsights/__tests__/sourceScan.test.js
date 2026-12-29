const fs = require('fs');
const path = require('path');

const root = path.resolve(__dirname, '../../../..');
const AREAS = ['src/lib/skillInsights', 'src/components/skillInsights', 'src/app/api/student/skill-insights', 'src/app/api/college/reports/skills', 'src/app/dashboard/student/skill-insights', 'src/app/dashboard/college/skill-demand'];

function files(dir) {
  const abs = path.join(root, dir);
  if (!fs.existsSync(abs)) return [];
  return fs.readdirSync(abs, { withFileTypes: true }).flatMap((e) => {
    if (e.name === '__tests__' || e.name === 'node_modules') return [];
    const rel = `${dir}/${e.name}`;
    return e.isDirectory() ? files(rel) : /\.jsx?$/.test(e.name) ? [rel] : [];
  });
}
const read = (f) => fs.readFileSync(path.join(root, f), 'utf8');
const feature = AREAS.flatMap(files);
const imports = (src) => [...src.matchAll(/from\s+['"]([^'"]+)['"]/g)].map((m) => m[1]);

test('feature files exist', () => expect(feature.length).toBeGreaterThan(8));

test.each(feature)('%s stays read-only and self-contained', (f) => {
  const src = read(f);
  for (const i of imports(src)) {
    expect(i).not.toMatch(/aiSearch|skillSuggest|resumeReview|studentCv|mailer|notif|studentServer|applicationOutcomeSync|jobPostingPublishState|studentOpportunityExclusions|studentApplyClient|swr/);
  }
  expect(src).not.toMatch(/\b(INSERT INTO|UPDATE\s+\w+\s+SET|DELETE FROM|TRUNCATE|ALTER TABLE)\b/i);
  expect(src).not.toMatch(/transaction\(|getClient\(|getOrCreateStudentProfileId|suggestSkillsFromResumeText|method:\s*['"](POST|PUT|PATCH|DELETE)/);
  expect(src).not.toMatch(/https?:\/\//);
  expect(src).not.toMatch(/zepto/i);
  expect(src).not.toMatch(/emerging|rising in demand|employability/i);
});

test('existing library code does not depend on the feature', () => {
  const users = [...files('src/lib'), ...files('src/app/api')].filter((f) => !feature.includes(f) && /skillInsights/.test(read(f)));
  expect(users).toEqual([]);
});
