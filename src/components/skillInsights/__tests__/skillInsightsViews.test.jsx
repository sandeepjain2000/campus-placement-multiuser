/** @jest-environment jsdom */
const React = require('react');
const { render, screen, fireEvent, waitFor, within, act } = require('@testing-library/react');

if (typeof window.PointerEvent === 'undefined') window.PointerEvent = window.MouseEvent;

let mockSwr;
let mockExports;
let mockSwrKeys = [];
jest.mock('swr', () => ({ __esModule: true, default: (key) => { mockSwrKeys.push(key); return mockSwr; } }));
jest.mock('@/components/mobile/MobileHeader', () => ({ __esModule: true, default: () => null }));
jest.mock('@/components/ToastProvider', () => ({ useToast: () => ({ addToast: jest.fn() }) }));
jest.mock('@/components/export/ExportCsvSplitButton', () => ({
  ExportCsvSplitButton: ({ exportMenus }) => {
    mockExports = exportMenus;
    return null;
  },
}));
jest.mock('@/components/AdminFilterSelect', () => ({
  __esModule: true,
  default: ({ id, items, value, onValueChange }) => (
    <select id={id} value={value || 'all'} onChange={(e) => onValueChange(e.target.value === 'all' ? '' : e.target.value)}>
      {items.map((i) => <option key={i.value} value={i.value}>{i.label}</option>)}
    </select>
  ),
}));

const Page = require('@/app/dashboard/student/skill-insights/page').default;
const Section = require('../CollegeSkillDemandSection').default;
const DemandPage = require('@/app/dashboard/college/skill-demand/page').default;
const Reports = require('@/components/college/CollegeReportsView').default;

const fx = (name) => JSON.parse(JSON.stringify(require(`../../../../qa/fixtures/skill-insights/${name}.json`)));
const ok = (body) => Promise.resolve({ ok: true, json: async () => body });
const fail = (error) => Promise.resolve({ ok: false, status: 503, json: async () => ({ error }) });
const serve = (reply) => {
  global.fetch = jest.fn((url, init) => (typeof reply === 'function' ? reply(url, init) : ok(typeof reply === 'string' ? fx(reply) : reply)));
};
const table = () => within(screen.getByTestId('skills-table'));
const BANNED = /\b(gaps?|missing|lack(s|ing)?|weak(ness)?|deficien\w*|score|trending|market|emerging)\b/i;

describe('student page', () => {
  test('loading, then populated list and toggle', async () => {
    const body = fx('student-ready');
    serve(body);
    const { container } = render(<Page />);
    expect(screen.getByText('Loading skill insights…')).toBeInTheDocument();
    expect(await screen.findByText('Most requested skills')).toBeInTheDocument();
    expect(screen.queryByText('Test environment: sample data')).toBeNull();
    const row = table().getByText('Power BI').closest('tr');
    expect(row).toHaveTextContent('13 of 40');
    expect(row).toHaveTextContent('33%');
    expect(row).toHaveTextContent('Not recorded in your profile');
    expect(screen.getByText(/5 more postings listed no skills/)).toBeInTheDocument();
    expect(screen.getByRole('checkbox', { name: 'Hackathons' })).not.toBeChecked();
    expect(screen.getByRole('checkbox', { name: 'Only openings for my branch and batch' })).toBeChecked();
    fireEvent.click(screen.getByRole('tab', { name: 'Not recorded' }));
    expect(table().queryByText('Python')).toBeNull();
    expect(table().getByText('Power BI')).toBeInTheDocument();
    expect(global.fetch).toHaveBeenCalledTimes(1);
    expect(screen.getByText(/Not recorded means this skill isn't listed in your profile/)).toBeInTheDocument();
    expect(screen.getByText('Go to My Profile').closest('a')).toHaveAttribute('href', '/dashboard/student/profile');
    expect(container.textContent).not.toMatch(BANNED);
  });

  test('an empty toggle view', async () => {
    const body = fx('student-ready');
    body.skills.forEach((s) => { s.recorded = true; });
    body.testDataNotice = false;
    serve(body);
    render(<Page />);
    fireEvent.click(await screen.findByRole('tab', { name: 'Not recorded' }));
    expect(screen.getByText('None of the listed skills are in this view.')).toBeInTheDocument();
    expect(screen.queryByTestId('skill-insights-test-notice')).toBeNull();
  });

  test('no profile skills and no eligibility group', async () => {
    serve('student-no-profile-skills');
    const { container } = render(<Page />);
    expect(await screen.findByRole('checkbox', { name: 'Only openings for my batch' })).toBeInTheDocument();
    expect(screen.getByText(/Branch filtering can’t be applied/)).toBeInTheDocument();
    expect(screen.getByText(/Filtered by batch only/)).toBeInTheDocument();
    expect(screen.queryByText(/for my branch/)).toBeNull();
    expect(screen.queryByRole('tab')).toBeNull();
    expect(screen.queryByText('Recorded in your profile')).toBeNull();
    expect(screen.getByText('Limited sample')).toBeInTheDocument();
    expect(container.textContent).not.toMatch(BANNED);
  });

  test('alumni variant', async () => {
    serve('student-alumni');
    render(<Page />);
    expect(await screen.findByRole('checkbox', { name: 'Contract jobs' })).toBeChecked();
    expect(screen.getAllByRole('checkbox')).toHaveLength(2);
    expect(screen.getByText(/alumni jobs approved for your campus/)).toBeInTheDocument();
  });

  test('gate', async () => {
    const noise = jest.spyOn(console, 'error').mockImplementation(() => {});
    serve('student-gated');
    render(<Page />);
    expect(await screen.findByText('Complete your profile to see Skill Insights')).toBeInTheDocument();
    expect(screen.getByText('Please add your branch in Profile before Skill Insights can be shown.')).toBeInTheDocument();
    expect(screen.getByText('Skill Insights stays hidden until the requirements above are satisfied.')).toBeInTheDocument();
    expect(screen.queryByText(/browse opportunities|campus listings/)).toBeNull();
    expect(screen.queryByRole('checkbox')).toBeNull();
    // Only the shared gate panel's known dev warning is tolerated.
    for (const [msg] of noise.mock.calls) expect(String(msg)).toMatch(/nativeButton/);
    noise.mockRestore();
  });

  test('filters refetch, abort stale requests and reset', async () => {
    const signals = [];
    serve((url, init) => {
      signals.push(init.signal);
      if (url.includes('days=180')) return new Promise(() => {});
      if (url.includes('days=90')) return ok(fx('student-90-days'));
      if (url.includes('types=')) return ok(fx('student-insufficient'));
      return ok(fx('student-ready'));
    });
    render(<Page />);
    const period = await screen.findByLabelText('Period');
    fireEvent.change(period, { target: { value: '180' } });
    expect(screen.getByText('Loading skill insights…')).toBeInTheDocument();
    expect(screen.queryByTestId('skills-table')).toBeNull();
    fireEvent.change(screen.getByLabelText('Period'), { target: { value: '90' } });
    expect(signals[1].aborted).toBe(true);
    expect(await screen.findByText(/in the last 90 days/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Reset filters' }));
    await screen.findByText(/in the last 365 days/);
    fireEvent.click(screen.getByRole('checkbox', { name: 'Hackathons' }));
    await screen.findByText('Not enough postings yet');
    expect(global.fetch.mock.calls.at(-1)[0]).toBe('/api/student/skill-insights?types=drive%2Cinternship%2Cshort_project%2Chackathon');
  });

  test('the last type cannot be cleared; too-large state', async () => {
    serve({ ...fx('student-insufficient'), state: 'too_large', sample: null, tooLargeReason: 'opportunities' });
    render(<Page />);
    expect(await screen.findByText('Too many postings to show')).toBeInTheDocument();
    expect(screen.getByRole('checkbox', { name: 'Projects' })).toHaveAttribute('aria-disabled', 'true');
  });

  test('error and retry', async () => {
    let n = 0;
    serve(() => {
      n += 1;
      if (n === 1) return fail('Skill insights could not be loaded.');
      if (n === 2) return Promise.reject(new Error('offline'));
      return ok(fx('student-ready'));
    });
    render(<Page />);
    await screen.findByText('Skill insights could not be loaded.');
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    await screen.findByText(/Check your connection/);
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    await screen.findByTestId('skills-table');
  });
});

beforeEach(() => {
  mockExports = undefined;
  mockSwrKeys = [];
});

describe('college section', () => {
  test.each([false, true])('populated coverage and priorities (mobile=%s)', async (mobile) => {
    serve('college-ready');
    const { container } = render(<Section mobile={mobile} />);
    const box = within(await screen.findByTestId('skill-priorities'));
    expect(box.getByText('Power BI')).toBeInTheDocument();
    expect(screen.queryByText('Test environment: sample data')).toBeNull();
    expect(screen.getAllByText('Possible priority')).toHaveLength(fx('college-ready').priorities.items.length);
    expect(Boolean(container.querySelector('table'))).toBe(!mobile);
    expect(screen.getByText(/3 students have no department recorded/)).toBeInTheDocument();
    expect(container.textContent).not.toMatch(BANNED);
  });

  test('department filter, withheld coverage and branch notice', async () => {
    serve((url) => ok(fx(url.includes('department') ? 'college-withheld' : 'college-ready')));
    const { container } = render(<Section />);
    const department = await screen.findByLabelText('Department');
    expect(mockExports[0].rowCount).toBe(fx('college-ready').skills.length);
    mockExports = undefined;
    fireEvent.change(department, { target: { value: 'd:mechanical' } });
    expect(screen.getByText('Loading skill demand…')).toBeInTheDocument();
    expect(mockExports).toBeUndefined();
    await screen.findByText("Student coverage isn’t shown");
    expect(global.fetch).toHaveBeenLastCalledWith('/api/college/reports/skills?department=mechanical', expect.anything());
    expect(screen.getByText('Branch filtering can’t be applied')).toBeInTheDocument();
    expect(screen.queryByText('Recorded by students')).toBeNull();
    expect(screen.queryByTestId('skill-priorities')).toBeNull();
    expect(container.textContent).not.toMatch(BANNED);
    expect(mockExports[0].rowCount).toBe(fx('college-withheld').skills.length);
  });

  test('sparse, none found, partial group and other states', async () => {
    let body = fx('college-sparse');
    body.filters.batch = 2027;
    body.students.withoutEligibilityGroup = 1;
    body.students.withoutBatch = 1;
    const pick = async (b, text) => {
      serve(b);
      const r = render(<Section />);
      await screen.findByText(text);
      expect(r.container.textContent).not.toMatch(BANNED);
      r.unmount();
    };
    await pick(body, 'Branch filtering is only partly applied');
    await pick(body, /fewer than half/);
    await pick({ ...body, priorities: { status: 'none_found', items: [] } }, /No skill meets/);
    await pick(fx('college-insufficient'), 'Not enough postings yet');
    await pick({ ...body, state: 'too_large', tooLargeReason: 'students', sample: null, students: null }, /more student records/);
  });

  test('batch filter', async () => {
    serve('college-ready');
    render(<Section />);
    fireEvent.change(await screen.findByLabelText('Graduation batch'), { target: { value: '2028' } });
    await waitFor(() => expect(global.fetch).toHaveBeenLastCalledWith('/api/college/reports/skills?batch=2028', expect.anything()));
    fireEvent.change(screen.getByLabelText('Graduation batch'), { target: { value: 'all' } });
    await waitFor(() => expect(global.fetch).toHaveBeenLastCalledWith('/api/college/reports/skills', expect.anything()));
  });
});

describe('Skill Demand page', () => {
  const width = window.innerWidth;
  const matchMedia = window.matchMedia;
  const setWidth = (w) => {
    window.innerWidth = w;
    window.matchMedia = () => ({ matches: w < 768, addEventListener() {}, removeEventListener() {} });
  };
  afterEach(() => {
    window.innerWidth = width;
    window.matchMedia = matchMedia;
  });

  test.each([1280, 375])('loads only skill analytics and offers its export at %spx', async (w) => {
    setWidth(w);
    serve('college-ready');
    const { container } = render(<DemandPage />);
    expect(screen.getByRole('heading', { level: 1, name: 'Skill Demand' })).toBeInTheDocument();
    await screen.findByTestId('skill-priorities');
    expect(Boolean(container.querySelector('table'))).toBe(w >= 768);
    expect(screen.getByRole('heading', { level: 2, name: 'Most requested skills' })).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText('Department'), { target: { value: 'd:mechanical' } });
    await act(async () => {});
    expect(global.fetch.mock.calls.map((c) => c[0])).toEqual(['/api/college/reports/skills', '/api/college/reports/skills?department=mechanical']);
    expect(mockSwrKeys).toEqual([]);
    expect(mockExports.map((e) => [e.id, e.filename])).toEqual([['skill_demand', 'reports_skill_demand']]);
    expect(mockExports[0].rowCount).toBe(fx('college-ready').skills.length);
    expect(mockExports[0].getRows().headers).not.toContain('Data_note');
  });

  test('error, retry and no export without data', async () => {
    setWidth(1280);
    let n = 0;
    serve(() => {
      n += 1;
      return n === 1 ? fail('Skill demand could not be loaded.') : ok(fx('college-insufficient'));
    });
    render(<DemandPage />);
    await screen.findByText('Skill demand could not be loaded');
    expect(mockExports).toBeUndefined();
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    await screen.findByRole('heading', { level: 2, name: 'Not enough postings yet' });
    expect(mockExports).toBeUndefined();
  });
});

describe('Reports', () => {
  test.each([false, true])('neither shows nor loads skill demand (mobile=%s)', async (mobile) => {
    mockSwr = { data: {}, isLoading: false };
    serve('college-ready');
    render(<Reports mobile={mobile} />);
    await act(async () => {});
    expect(screen.getByText('Season summary')).toBeInTheDocument();
    expect(screen.queryByTestId('skill-demand')).toBeNull();
    expect(global.fetch).not.toHaveBeenCalled();
    expect([...new Set(mockSwrKeys)]).toEqual(['/api/college/reports']);
    // The mocked mobile header drops its action, as the real one does.
    if (mobile) expect(mockExports).toBeUndefined();
    else expect(mockExports.map((e) => e.id)).toEqual(['dept', 'salary', 'recruiters', 'yoy', 'student_events']);
  });

  test('student events are paged and the export keeps every row', async () => {
    const events = Array.from({ length: 12 }, (_, i) => ({
      student: `Student ${String(i + 1).padStart(2, '0')}`,
      roll: `R${i + 1}`,
      dept: 'Computer Science',
      company: 'Brightpath Labs (Testing)',
      eventType: 'Internship',
      eventDate: '2026-12-26',
      attended: 'Yes',
      outcome: 'Applied',
    }));
    mockSwr = { data: { studentCompanyEvents: events }, isLoading: false };
    serve('college-ready');
    render(<Reports />);
    expect(await screen.findByText('Student 01')).toBeInTheDocument();
    expect(screen.getByText('Student 10')).toBeInTheDocument();
    expect(screen.queryByText('Student 11')).toBeNull();
    expect(screen.getByText('1–10 of 12')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Next' }));
    expect(screen.getByText('Student 11')).toBeInTheDocument();
    expect(screen.queryByText('Student 01')).toBeNull();
    expect(screen.getByText('11–12 of 12')).toBeInTheDocument();
    expect(mockExports.find((item) => item.id === 'student_events').rowCount).toBe(12);
  });
});
