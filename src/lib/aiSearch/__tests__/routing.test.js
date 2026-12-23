import { decideSearchRoute } from '@/lib/aiSearch/routing';
import { PAGE_ITEMS } from '@/lib/aiSearch/__fixtures__/opportunities';

const route = (text, page = 'internship') => decideSearchRoute({ text, page, items: PAGE_ITEMS[page] });

describe('decideSearchRoute: local interpretation is separate from calling DeepSeek', () => {
  it.each([
    ['react developer', 'internship'],
    ['remote internships', 'internship'],
    ['hybrid jobs', 'job'],
    ['virtual drives', 'drives'],
    ['eligible opportunities', 'internship'],
    ['internships under 20k', 'internship'],
    ['jobs closing this month', 'job'],
    ['internships paying over 25k', 'internship'],
    ['on campus drives closing this month', 'drives'],
    ['hackathons i am eligible for', 'hackathon'],
    ['projects paying over 5k', 'project'],
    ['jobs paying over 12 lpa', 'job'],
    ['internships starting next month', 'internship'],
    ['drives this week', 'drives'],
  ])('%s -> local, no DeepSeek call', (q, page) => {
    expect(route(q, page)).toEqual({ route: 'local', reasons: [] });
  });

  it.each([
    ['senior java engineer', 'job'],
    ['data engineer contract', 'job'],
    ['backend java internship', 'internship'],
    ['nimbus apps react', 'internship'],
    ['quantum chemistry researcher', 'job'],
  ])('plain keywords of any length stay local: %s', (q, page) => {
    expect(route(q, page).route).toBe('local');
  });

  it.each([
    ['web developer who knows react', 'internship', 'linking_words'],
    ['something creative with figma', 'internship', 'linking_words'],
    ['remote react developer in bangalore', 'job', 'place_phrase'],
    ['python developer with 3 years experience', 'job', 'experience_phrase'],
    ['cloud roles', 'drives', 'category_noun'],
    ['visual analytics tool', 'project', 'category_noun'],
    ['ml internships', 'internship', 'unmatched_abbreviation'],
  ])('%s -> ai because of %s', (q, page, reason) => {
    const r = route(q, page);
    expect(r.route).toBe('ai');
    expect(r.reasons).toContain(reason);
  });

  it('an abbreviation that appears in a title is a keyword, not a reason to call DeepSeek', () => {
    expect(route('ai hackathon', 'hackathon').route).toBe('local');
    expect(route('iot challenge', 'hackathon').route).toBe('local');
  });

  it('a constraint phrase that local rules consume never raises a place or linking signal', () => {
    expect(route('internships closing in june', 'internship').route).toBe('local');
    expect(route('closing in 10 days', 'job').route).toBe('local');
    expect(route('internships that i can apply to', 'internship').route).toBe('local');
  });

  it('very short or empty text never calls DeepSeek', () => {
    expect(route('').route).toBe('local');
    expect(route('ab').route).toBe('local');
  });
});