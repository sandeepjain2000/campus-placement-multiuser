/**
 * @jest-environment jsdom
 */
/**
 * Phase 6: the shared search box and its hook. DeepSeek is MOCKED everywhere (the `interpret`
 * transport is a jest.fn); no network call is possible from these tests.
 */
import React from 'react';
import { act, fireEvent, render, screen, within } from '@testing-library/react';
import OpportunitySearchBox from '@/components/student/OpportunitySearchBox';
import { useOpportunitySearch } from '@/hooks/useOpportunitySearch';
import { AI_SEARCH_NOTICE_STORAGE_KEY, AI_SEARCH_NOTICE_VERSION } from '@/lib/aiSearch/notice';
import { DRIVES, FIXTURE_NOW, FIXTURE_STUDENT, INTERNSHIPS, JOBS } from '@/lib/aiSearch/__fixtures__/opportunities';

const ELIG = { currentStudent: FIXTURE_STUDENT, applyOptions: {}, driveApplyOptions: { openStatuses: ['approved', 'scheduled'] }, globalBlockedReason: null, now: FIXTURE_NOW };

function memoryStorage(initial = {}) {
  const data = { ...initial };
  return {
    data,
    getItem: jest.fn((k) => (k in data ? data[k] : null)),
    setItem: jest.fn((k, v) => {
      data[k] = String(v);
    }),
  };
}

function Harness({ page = 'internship', items = INTERNSHIPS, interpret, storage, eligibility = ELIG }) {
  const search = useOpportunitySearch({ page, items, interpret, storage, eligibility, now: FIXTURE_NOW });
  return (
    <div>
      <OpportunitySearchBox search={search} />
      <ul data-testid="results">
        {search.results.map((i) => (
          <li key={i.id}>{i.id}</li>
        ))}
      </ul>
    </div>
  );
}

const ok = (intent) => jest.fn(async () => ({ status: 200, body: { ok: true, intent } }));
const reply = (body, status = 200) => jest.fn(async () => ({ status, body }));
const hangingUntilAborted = () =>
  jest.fn(
    ({ signal }) =>
      new Promise((_resolve, reject) => {
        signal.addEventListener('abort', () => reject(new DOMException('Aborted', 'AbortError')));
      }),
  );

const input = () => screen.getByRole('textbox', { name: 'Search or describe what you want' });
const ids = () => Array.from(screen.getByTestId('results').querySelectorAll('li')).map((li) => li.textContent);
const flush = () =>
  act(async () => {
    await Promise.resolve();
    await Promise.resolve();
    await Promise.resolve();
  });
const advance = (ms) =>
  act(async () => {
    jest.advanceTimersByTime(ms);
    await Promise.resolve();
  });
const type = async (text) => {
  fireEvent.change(input(), { target: { value: text } });
  await advance(150);
};
const submit = async () => {
  fireEvent.click(screen.getByRole('button', { name: 'Search' }));
  await flush();
};

beforeEach(() => {
  jest.useFakeTimers().setSystemTime(FIXTURE_NOW);
});
afterEach(() => {
  jest.useRealTimers();
});

describe('one search control', () => {
  it('renders a single labelled field, one inline submit, and no mode switch or separate AI button', () => {
    render(<Harness interpret={ok({})} storage={memoryStorage()} />);
    expect(screen.getAllByRole('textbox')).toHaveLength(1);
    expect(input()).toHaveAttribute('placeholder', expect.stringMatching(/…$/));
    expect(screen.getByRole('search')).toBeInTheDocument();
    // The only button with an empty box is the inline submit.
    expect(screen.getAllByRole('button').map((b) => b.getAttribute('aria-label') || b.textContent)).toEqual(['Search']);
    for (const role of ['tablist', 'switch', 'checkbox', 'radio', 'combobox']) expect(screen.queryByRole(role)).toBeNull();
    expect(screen.queryByRole('button', { name: /\bai\b/i })).toBeNull();
  });

  it('has a collapsed "How AI search works" disclosure that names DeepSeek and makes no retention claim', () => {
    render(<Harness interpret={ok({})} storage={memoryStorage()} />);
    const summary = screen.getByText('How AI search works');
    const details = summary.closest('details');
    expect(details).not.toHaveAttribute('open');
    fireEvent.click(summary);
    const text = details.textContent;
    expect(text).toMatch(/DeepSeek/);
    expect(text).toMatch(/only the text you typed/i);
    expect(text).toMatch(/profile and résumé are never sent/i);
    expect(text).not.toMatch(/not (stored|retained)|not used for training|deleted/i);
  });

  it('icon controls are labelled and the clear control appears only with text', async () => {
    render(<Harness interpret={ok({})} storage={memoryStorage()} />);
    expect(screen.queryByRole('button', { name: 'Clear search' })).toBeNull();
    await type('react');
    expect(screen.getByRole('button', { name: 'Clear search' })).toBeInTheDocument();
  });
});

describe('typing and keyword search never call DeepSeek', () => {
  it('ranks locally after a short debounce and never calls the transport while typing', async () => {
    const interpret = ok({});
    render(<Harness interpret={interpret} storage={memoryStorage()} />);
    const all = ids();
    expect(all).toHaveLength(INTERNSHIPS.length);
    fireEvent.change(input(), { target: { value: 'web developer who knows react in pune' } });
    expect(ids()).toEqual(all); // not yet: debounced
    await advance(150);
    expect(ids()).not.toEqual(all);
    await type('react developer');
    expect(ids()[0]).toBe('int-react-thin');
    expect(interpret).not.toHaveBeenCalled();
  });

  it('submitting a plain keyword query makes no call and no notice appears', async () => {
    const interpret = ok({});
    render(<Harness interpret={interpret} storage={memoryStorage()} />);
    await type('react developer');
    await submit();
    expect(interpret).not.toHaveBeenCalled();
    expect(screen.queryByText('Before your first AI search')).toBeNull();
    expect(ids()).toContain('int-react-thin');
  });

  it.each([
    ['internships under 15k', /Stipend under ₹15,000\/month/],
    ['internships closing this month', /Closing this month/],
    ['eligible opportunities', /Can apply now/],
  ])('"%s" is interpreted locally: chip shown, no call, no notice', async (q, chip) => {
    const interpret = ok({});
    render(<Harness interpret={interpret} storage={memoryStorage()} />);
    await type(q);
    await submit();
    expect(interpret).not.toHaveBeenCalled();
    expect(screen.queryByText('Before your first AI search')).toBeNull();
    expect(screen.getByRole('list', { name: 'Search criteria' }).textContent).toMatch(chip);
  });

  it('removing a chip drops that filter and updates the list', async () => {
    render(<Harness interpret={ok({})} storage={memoryStorage()} />);
    await type('internships under 15k');
    const filtered = ids();
    expect(filtered.length).toBeLessThan(INTERNSHIPS.length);
    fireEvent.click(screen.getByRole('button', { name: /Remove filter: Stipend under/ }));
    await flush();
    expect(screen.queryByRole('button', { name: /Remove filter: Stipend under/ })).toBeNull();
    expect(ids().length).toBeGreaterThan(filtered.length);
  });

  it('missing-data items are counted and can be included, then un-included', async () => {
    render(<Harness interpret={ok({})} storage={memoryStorage()} />);
    await type('internships paying over 25k');
    const before = ids();
    expect(screen.getByText(/do not list stipend/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Include them' }));
    await flush();
    expect(ids().length).toBeGreaterThan(before.length);
    const undo = screen.getByRole('button', { name: /Stop including postings with no stipend/ });
    fireEvent.click(undo);
    await flush();
    expect(ids()).toEqual(before);
  });

  it('a mode the page cannot honour is reported as not applied, with its reason in plain text', async () => {
    render(<Harness interpret={ok({})} storage={memoryStorage()} />);
    await type('remote internships');
    const list = screen.getByRole('list', { name: 'Not applied' });
    expect(list.textContent).toMatch(/Not applied: remote\./);
    expect(list.textContent).toMatch(/not listed for this kind of opportunity/);
    expect(ids()).toContain('int-remote-support');
  });

  it('zero results gives guidance, not a broken list', async () => {
    render(<Harness interpret={ok({})} storage={memoryStorage()} />);
    await type('veterinary doctor');
    expect(ids()).toEqual([]);
    expect(screen.getByText(/No matches\./)).toBeInTheDocument();
  });

  it('refinement chips narrow the list, are keyboard-operable buttons, and each leaves results', async () => {
    render(<Harness interpret={ok({})} storage={memoryStorage()} />);
    await type('developer');
    const group = screen.getByRole('group', { name: 'Narrow down results' });
    const buttons = within(group).getAllByRole('button');
    expect(buttons.length).toBeGreaterThan(0);
    expect(buttons.length).toBeLessThanOrEqual(6);
    const before = ids().length;
    const first = buttons[0];
    expect(first.tagName).toBe('BUTTON');
    fireEvent.click(first);
    await flush();
    expect(ids().length).toBeLessThan(before);
    expect(ids().length).toBeGreaterThan(0);
  });
});

describe('the privacy notice gates the first AI call', () => {
  const NL = 'ml internships';
  const intent = { mustGroups: [['ml', 'machine learning']] };

  it('first AI-worthy submit shows the notice naming DeepSeek and makes NO call until Continue', async () => {
    const interpret = ok(intent);
    const storage = memoryStorage();
    render(<Harness interpret={interpret} storage={storage} />);
    await type(NL);
    await submit();
    expect(interpret).not.toHaveBeenCalled();
    const group = screen.getByRole('group', { name: 'Before your first AI search' });
    expect(group.textContent).toMatch(/DeepSeek, an external AI provider/);
    expect(group.textContent).toMatch(/Short keyword searches are not sent/);
    expect(group.textContent).not.toMatch(/not (stored|retained)|not used for training/i);
    expect(screen.getByRole('button', { name: 'Continue' })).toHaveFocus();

    fireEvent.click(screen.getByRole('button', { name: 'Continue' }));
    await flush();
    expect(interpret).toHaveBeenCalledTimes(1);
    expect(storage.setItem).toHaveBeenCalledWith(AI_SEARCH_NOTICE_STORAGE_KEY, AI_SEARCH_NOTICE_VERSION);
    expect(screen.queryByRole('group', { name: 'Before your first AI search' })).toBeNull();
    expect(input()).toHaveFocus();
  });

  it('sends only the page and the cleaned text, applies the validated intent, and announces it', async () => {
    const interpret = ok({ ...intent, sneaky: 'x', mustGroups: [['ml', 'machine learning', '<b>x</b>']] });
    render(<Harness interpret={interpret} storage={memoryStorage({ [AI_SEARCH_NOTICE_STORAGE_KEY]: AI_SEARCH_NOTICE_VERSION })} />);
    await type('  ml   internships ');
    await submit();
    expect(interpret).toHaveBeenCalledTimes(1);
    const arg = interpret.mock.calls[0][0];
    expect(Object.keys(arg).sort()).toEqual(['page', 'signal', 'text']);
    expect(arg.page).toBe('internship');
    expect(arg.text).toBe('ml internships');
    expect(arg.signal).toBeInstanceOf(AbortSignal);
    expect(ids()[0]).toBe('int-ml');
    expect(screen.getAllByRole('status').map((n) => n.textContent).join(' ')).toMatch(/AI interpreted your search/);
    // the unsafe term from the (mock) model never reaches the screen
    expect(document.body.textContent).not.toMatch(/<b>/);
  });

  it('the same text again is served from the session cache with no second call; new text is a new call', async () => {
    const interpret = ok(intent);
    render(<Harness interpret={interpret} storage={memoryStorage({ [AI_SEARCH_NOTICE_STORAGE_KEY]: AI_SEARCH_NOTICE_VERSION })} />);
    await type(NL);
    await submit();
    await submit();
    expect(interpret).toHaveBeenCalledTimes(1);
    await type('ML  Internships'); // same normalised text
    await submit();
    expect(interpret).toHaveBeenCalledTimes(1);
  });

  it('"Search without AI" makes no call, keeps the local results, closes the notice and asks again next time', async () => {
    const interpret = ok(intent);
    const storage = memoryStorage();
    render(<Harness interpret={interpret} storage={storage} />);
    await type(NL);
    await submit();
    fireEvent.click(screen.getByRole('button', { name: 'Search without AI' }));
    await flush();
    expect(interpret).not.toHaveBeenCalled();
    expect(storage.setItem).not.toHaveBeenCalled();
    expect(screen.queryByRole('group', { name: 'Before your first AI search' })).toBeNull();
    expect(input()).toHaveFocus();
    await submit();
    expect(screen.getByRole('group', { name: 'Before your first AI search' })).toBeInTheDocument();
  });

  it('an acknowledgement for an older notice version is not accepted', async () => {
    const interpret = ok(intent);
    render(<Harness interpret={interpret} storage={memoryStorage({ [AI_SEARCH_NOTICE_STORAGE_KEY]: 'v0-old' })} />);
    await type(NL);
    await submit();
    expect(interpret).not.toHaveBeenCalled();
    expect(screen.getByRole('group', { name: 'Before your first AI search' })).toBeInTheDocument();
  });

  it('with no usable storage the notice is still shown once per session and never throws', async () => {
    const interpret = ok(intent);
    render(<Harness interpret={interpret} storage={null} />);
    await type(NL);
    await submit();
    fireEvent.click(screen.getByRole('button', { name: 'Continue' }));
    await flush();
    expect(interpret).toHaveBeenCalledTimes(1);
    await type('mobile roles');
    await submit();
    expect(screen.queryByRole('group', { name: 'Before your first AI search' })).toBeNull();
  });
});

describe('an unavailable or disabled AI service never blocks local search', () => {
  const ACK = { [AI_SEARCH_NOTICE_STORAGE_KEY]: AI_SEARCH_NOTICE_VERSION };
  const NL = 'ml internships';

  async function runWith(interpret) {
    render(<Harness interpret={interpret} storage={memoryStorage(ACK)} />);
    await type(NL);
    const localIds = ids();
    await submit();
    return localIds;
  }

  it.each([
    ['unavailable', { ok: false, reason: 'unavailable' }, 200, /AI search is unavailable right now\. Showing keyword results\./],
    ['rate limited', { ok: false, reason: 'rate_limited', retryAfterSec: 12 }, 200, /AI search limit\. Try again in 12 seconds\. Showing keyword results\./],
    ['budget', { ok: false, reason: 'budget' }, 200, /reached its limit for today\. Showing keyword results\./],
    ['invalid input', { ok: false, reason: 'invalid_input' }, 400, /3 to 300 characters/],
    ['server error without a body', null, 500, /AI search is unavailable right now/],
  ])('%s: a short notice, results unchanged', async (_n, body, status, message) => {
    const localIds = await runWith(reply(body, status));
    expect(screen.getAllByRole('status').map((n) => n.textContent).join(' ')).toMatch(message);
    expect(ids()).toEqual(localIds);
  });

  it('a network error is treated as unavailable', async () => {
    const localIds = await runWith(jest.fn(async () => { throw new TypeError('Failed to fetch'); }));
    expect(screen.getAllByRole('status').map((n) => n.textContent).join(' ')).toMatch(/unavailable right now/);
    expect(ids()).toEqual(localIds);
  });

  it('a model answer that fails validation is treated as unavailable', async () => {
    const localIds = await runWith(reply({ ok: true, intent: 'not an object' }));
    expect(screen.getAllByRole('status').map((n) => n.textContent).join(' ')).toMatch(/unavailable right now/);
    expect(ids()).toEqual(localIds);
  });

  it('"disabled" is quiet, and the page stops calling for the rest of the session', async () => {
    const interpret = reply({ ok: false, reason: 'disabled' });
    const localIds = await runWith(interpret);
    expect(interpret).toHaveBeenCalledTimes(1);
    expect(screen.queryByText(/unavailable right now/)).toBeNull();
    expect(ids()).toEqual(localIds);
    await type('mobile app roles');
    await submit();
    await type('cloud roles');
    await submit();
    expect(interpret).toHaveBeenCalledTimes(1);
  });

  it('a signed-out or forbidden answer is treated as unavailable, with local results intact', async () => {
    for (const status of [401, 403]) {
      const { unmount } = render(<Harness interpret={reply({ error: 'x' }, status)} storage={memoryStorage(ACK)} />);
      await type(NL);
      const localIds = ids();
      await submit();
      expect(ids()).toEqual(localIds);
      unmount();
    }
  });

  it('browse_blocked is quiet and local results stay', async () => {
    const localIds = await runWith(reply({ ok: false, reason: 'browse_blocked' }));
    expect(ids()).toEqual(localIds);
    expect(screen.queryByText(/unavailable right now/)).toBeNull();
  });
});

describe('progress, cancel and timeout', () => {
  const ACK = { [AI_SEARCH_NOTICE_STORAGE_KEY]: AI_SEARCH_NOTICE_VERSION };

  it('shows progress, and Escape cancels without an error notice or any change to results', async () => {
    const interpret = hangingUntilAborted();
    render(<Harness interpret={interpret} storage={memoryStorage(ACK)} />);
    await type('ml internships');
    const localIds = ids();
    await submit();
    expect(screen.getAllByText('Interpreting your search…').length).toBeGreaterThan(0);
    fireEvent.keyDown(input(), { key: 'Escape' });
    await flush();
    expect(interpret.mock.calls[0][0].signal.aborted).toBe(true);
    expect(screen.queryByText('Interpreting your search…')).toBeNull();
    expect(screen.queryByText(/unavailable right now/)).toBeNull();
    expect(ids()).toEqual(localIds);
  });

  it('the visible Cancel control does the same', async () => {
    const interpret = hangingUntilAborted();
    render(<Harness interpret={interpret} storage={memoryStorage(ACK)} />);
    await type('ml internships');
    await submit();
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    await flush();
    expect(interpret.mock.calls[0][0].signal.aborted).toBe(true);
    expect(screen.queryByText('Interpreting your search…')).toBeNull();
  });

  it('gives up after 12 seconds with the unavailable notice and keeps local results', async () => {
    const interpret = hangingUntilAborted();
    render(<Harness interpret={interpret} storage={memoryStorage(ACK)} />);
    await type('ml internships');
    const localIds = ids();
    await submit();
    await advance(11_000);
    expect(screen.getAllByText('Interpreting your search…').length).toBeGreaterThan(0);
    await advance(1_500);
    await flush();
    expect(screen.getAllByRole('status').map((n) => n.textContent).join(' ')).toMatch(/unavailable right now/);
    expect(ids()).toEqual(localIds);
  });

  it('unmounting during a request aborts it', async () => {
    const interpret = hangingUntilAborted();
    const { unmount } = render(<Harness interpret={interpret} storage={memoryStorage(ACK)} />);
    await type('ml internships');
    await submit();
    const { signal } = interpret.mock.calls[0][0];
    unmount();
    expect(signal.aborted).toBe(true);
  });
});

describe('editing, clearing and results', () => {
  const ACK = { [AI_SEARCH_NOTICE_STORAGE_KEY]: AI_SEARCH_NOTICE_VERSION };

  it('editing the text after an AI result drops that interpretation and its notice', async () => {
    const interpret = ok({ mustGroups: [['ml', 'machine learning']] });
    render(<Harness interpret={interpret} storage={memoryStorage(ACK)} />);
    await type('ml internships');
    await submit();
    expect(screen.getByRole('list', { name: 'Search criteria' })).toBeInTheDocument();
    await type('ml internshipss');
    expect(screen.queryByRole('list', { name: 'Search criteria' })).toBeNull();
    expect(interpret).toHaveBeenCalledTimes(1);
  });

  it('Clear restores the page list exactly, and removes chips and notices', async () => {
    render(<Harness interpret={ok({})} storage={memoryStorage(ACK)} />);
    const original = ids();
    await type('internships under 15k');
    expect(ids()).not.toEqual(original);
    fireEvent.click(screen.getByRole('button', { name: 'Clear search' }));
    await flush();
    expect(input()).toHaveValue('');
    expect(ids()).toEqual(original);
    expect(screen.queryByRole('list', { name: 'Search criteria' })).toBeNull();
  });

  it('an empty box leaves the list untouched and announces nothing', async () => {
    render(<Harness interpret={ok({})} storage={memoryStorage(ACK)} />);
    expect(ids()).toEqual(INTERNSHIPS.map((i) => i.id));
    expect(screen.getAllByRole('status').every((n) => n.textContent === '')).toBe(true);
  });

  it('an empty list (browse gate closed) never triggers a call', async () => {
    const interpret = ok({});
    render(<Harness items={[]} interpret={interpret} storage={memoryStorage(ACK)} />);
    await type('ml internships');
    await submit();
    expect(interpret).not.toHaveBeenCalled();
  });

  it('the live region announces the result count politely', async () => {
    render(<Harness interpret={ok({})} storage={memoryStorage(ACK)} />);
    await type('react');
    const live = screen.getAllByRole('status').find((n) => /results?$/.test(n.textContent));
    expect(live).toHaveAttribute('aria-live', 'polite');
    expect(live.textContent).toBe(`${ids().length} results`);
  });

  it('a global eligibility block (for example no résumé) is explained, not shown as an empty list', async () => {
    const blocked = { ...ELIG, globalBlockedReason: 'Upload your CV to apply.' };
    render(<Harness interpret={ok({})} storage={memoryStorage(ACK)} eligibility={blocked} />);
    await type('eligible opportunities');
    expect(screen.getByText('Eligibility filter')).toBeInTheDocument();
    expect(screen.getAllByText('Upload your CV to apply.').length).toBeGreaterThan(0);
    expect(ids()).toEqual([]);
    expect(screen.queryByText(/No matches\./)).toBeNull();
  });
});

describe('other pages use the same control', () => {
  const ACK = { [AI_SEARCH_NOTICE_STORAGE_KEY]: AI_SEARCH_NOTICE_VERSION };

  it('Alumni Jobs: "hybrid jobs" filters by work mode locally', async () => {
    const interpret = ok({});
    render(<Harness page="job" items={JOBS} interpret={interpret} storage={memoryStorage(ACK)} />);
    await type('hybrid jobs');
    await submit();
    expect(interpret).not.toHaveBeenCalled();
    expect(ids()).toContain('job-java-hybrid');
    expect(ids()).not.toContain('job-react-remote');
    expect(screen.getByRole('button', { name: /Remove filter: Hybrid/ })).toBeInTheDocument();
  });

  it('Drives: "virtual drives" filters by drive mode locally', async () => {
    const interpret = ok({});
    render(<Harness page="drives" items={DRIVES} interpret={interpret} storage={memoryStorage(ACK)} />);
    await type('virtual drives');
    await submit();
    expect(interpret).not.toHaveBeenCalled();
    expect(ids()).toContain('drv-beta-virtual');
    expect(ids()).not.toContain('drv-acme-swe');
  });

  it('keeps the long-standing placeholder wording that existing QA locators rely on, and adds the natural-language hint', () => {
    const cases = [
      ['internship', INTERNSHIPS, /Search company, role, or status/i, /describe what you want…$/],
      ['job', JOBS, /Search company, role, or status/i, /describe what you want…$/],
      ['drives', DRIVES, /Search company or role/i, /describe what you want…$/],
    ];
    for (const [page, items, legacyLocator, hint] of cases) {
      const { unmount } = render(<Harness page={page} items={items} interpret={ok({})} storage={memoryStorage()} />);
      const ph = input().getAttribute('placeholder');
      expect(ph).toMatch(legacyLocator); // the exact regexes used by qa/tests and guided playbooks
      expect(ph).toMatch(hint);
      unmount();
    }
  });

  it('Projects and Hackathons (no search today) get an example placeholder', () => {
    const { unmount } = render(<Harness page="project" items={INTERNSHIPS.map((i) => ({ ...i, jobType: 'short_project' }))} interpret={ok({})} storage={memoryStorage()} />);
    expect(input().getAttribute('placeholder')).toMatch(/dashboard project/);
    unmount();
    render(<Harness page="hackathon" items={INTERNSHIPS.map((i) => ({ ...i, jobType: 'hackathon' }))} interpret={ok({})} storage={memoryStorage()} />);
    expect(input().getAttribute('placeholder')).toMatch(/AI hackathon/);
  });

});

describe('default transport', () => {
  it('POSTs the text in the body (never in the URL) to the interpret route', async () => {
    const realFetch = global.fetch;
    global.fetch = jest.fn(async () => ({ status: 200, json: async () => ({ ok: true, intent: { mustGroups: [['ml']] } }) }));
    try {
      render(<Harness storage={memoryStorage({ [AI_SEARCH_NOTICE_STORAGE_KEY]: AI_SEARCH_NOTICE_VERSION })} />);
      await type('ml internships');
      await submit();
      expect(global.fetch).toHaveBeenCalledTimes(1);
      const [url, init] = global.fetch.mock.calls[0];
      expect(url).toBe('/api/student/opportunity-search/interpret');
      expect(url).not.toMatch(/[?#]/);
      expect(init.method).toBe('POST');
      expect(JSON.parse(init.body)).toEqual({ page: 'internship', text: 'ml internships' });
    } finally {
      global.fetch = realFetch;
    }
  });
});
