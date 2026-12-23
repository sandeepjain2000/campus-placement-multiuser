/**
 * @jest-environment jsdom
 */
/**
 * CV review UI, local first (Stage C: R14, R15; design §15.6, §15.11). `fetch` is mocked; no request
 * leaves the test.
 */
import React from 'react';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { SWRConfig } from 'swr';
import CvReviewDialog from '@/components/student/cvReview/CvReviewDialog';
import CvReviewResults from '@/components/student/cvReview/CvReviewResults';
import StudentMyCvsPage from '@/components/student/StudentMyCvsPage';
import { ToastProvider } from '@/components/ToastProvider';
import { CV_REVIEW_NOTICE_VERSION } from '@/lib/resumeReview/notice';

const CV = { id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', label: 'Product CV', createdAt: '2026-12-01T10:00:00.000Z' };
const CONFIG_AI = { enabled: true, aiAvailable: true, noticeVersion: CV_REVIEW_NOTICE_VERSION, approvedNoticeVersions: [CV_REVIEW_NOTICE_VERSION] };
const CONFIG_LOCAL = { enabled: true, aiAvailable: false, noticeVersion: CV_REVIEW_NOTICE_VERSION, approvedNoticeVersions: [] };

const category = (status, findings = [], note = null) => ({ status, count: findings.length, note, findings });
const finding = (i, over = {}) => ({
  id: `local:${i}`, category: 'best_practices', type: 'long_paragraph', severity: i === 0 ? 'fix' : 'optional', section: 'Projects',
  quote: null, issue: `Issue ${i}.`, suggestion: 'Shorten it.', source: 'local', ...over,
});
const REVIEW_AI = {
  cvId: CV.id,
  label: 'Product CV',
  uploadedAt: '2026-12-01T10:00:00.000Z',
  reviewedAt: '2026-12-15T10:00:00.000Z',
  localReviewedAt: '2026-12-15T10:00:00.000Z',
  aiReviewedAt: '2026-12-15T10:00:00.000Z',
  aiNoticeVersion: CV_REVIEW_NOTICE_VERSION,
  aiPreviouslyGenerated: false,
  stored: false,
  fromCache: false,
  extraction: { readable: true, kind: 'pdf', pagesTotal: 1, pagesRead: 1, partial: false, partialReason: null, partialMessage: null },
  ai: { status: 'done', message: null },
  localOnly: false,
  categories: {
    best_practices: category('none'),
    spelling_grammar: category('issues', [
      { id: 'ai:0', category: 'spelling_grammar', type: 'spelling', severity: 'fix', section: 'Projects', quote: 'Devloped <b>bold</b>', issue: '"Devloped" is misspelled.', suggestion: 'Correct the spelling.', replacement: 'Developed', source: 'ai' },
    ]),
    missing_details: category('issues', [
      { id: 'local:missing_phone', category: 'missing_details', type: 'missing_phone', severity: 'fix', section: 'Top of CV', quote: null, issue: 'No phone number was found.', suggestion: 'Add a mobile number.', source: 'local' },
    ]),
  },
};
const REVIEW_LOCAL = {
  ...REVIEW_AI,
  aiReviewedAt: null,
  aiNoticeVersion: null,
  ai: { status: 'not_requested', message: 'AI-assisted checks have not been run for this review.' },
  localOnly: true,
  categories: {
    best_practices: category('issues', [0, 1, 2, 3].map((i) => finding(i))),
    spelling_grammar: category('not_checked', [], 'Not checked: spelling, grammar, punctuation, verb tense, mixed spelling styles.'),
    missing_details: category('none_limited', [], 'Not checked: entries without descriptions.'),
  },
};

const jsonRes = (status, body) => ({ ok: status >= 200 && status < 300, status, json: async () => body });

// Base UI controls dispatch pointer events, which jsdom lacks.
if (typeof window.PointerEvent === 'undefined') window.PointerEvent = window.MouseEvent;

let fetchMock;
beforeEach(() => {
  fetchMock = jest.fn();
  global.fetch = fetchMock;
});
afterEach(() => {
  delete global.fetch;
});

const reviewPosts = () =>
  fetchMock.mock.calls.filter(([u, init]) => /^\/api\/student\/cv-review\/[0-9a-f-]{36}$/.test(String(u)) && init?.method === 'POST');
const bodyOf = (call) => JSON.parse(call[1].body);

function renderDialog(props = {}) {
  const onClose = jest.fn();
  const onReview = jest.fn();
  const onReplaced = jest.fn();
  render(
    <CvReviewDialog cv={CV} open config={CONFIG_AI} onClose={onClose} onReview={onReview} onReplaced={onReplaced} {...props} />,
  );
  return { onClose, onReview, onReplaced };
}

describe('CvReviewDialog — local first', () => {
  test('opening runs only the local stage; no consent; AI action offered; nothing is sent to AI', async () => {
    fetchMock.mockResolvedValue(jsonRes(200, { ok: true, review: REVIEW_LOCAL }));
    const { onReview } = renderDialog();
    expect(screen.getByText('Review "Product CV"')).toBeTruthy();
    await screen.findByTestId('cv-review-results');
    expect(reviewPosts()).toHaveLength(1);
    expect(bodyOf(reviewPosts()[0])).toEqual({ stage: 'local' });
    expect(onReview).toHaveBeenCalledWith(REVIEW_LOCAL);
    expect(screen.queryByTestId('cv-review-consent')).toBeNull();
    expect(screen.getByRole('button', { name: 'Enhance review with AI' })).toBeTruthy();
    expect(screen.getByText(/PlacementHub's checks only/)).toBeTruthy();
    // AC14.2: three categories with status words; AI-only category says "Not checked yet".
    expect(screen.getByText('Best practices')).toBeTruthy();
    expect(screen.getByText('Spelling and grammar')).toBeTruthy();
    expect(screen.getByText('Missing information')).toBeTruthy();
    expect(screen.getByText('4 issues found')).toBeTruthy();
    expect(screen.getByText('Not checked yet')).toBeTruthy();
    expect(within(screen.getByTestId('cv-review-severity-key')).getByText('Recommended')).toBeTruthy();
    // Storage notice under every result, without the provider.
    const storageBox = screen.getByTestId('cv-review-storage-notice');
    const storage = storageBox.textContent;
    expect(storage).toMatch(/Your latest review is saved while your CV remains active\./);
    expect(storage).toMatch(/not visual layout or design/);
    expect(storage).not.toMatch(/180 days|7 days/);
    expect(storage).not.toMatch(/DeepSeek/);
    // The full v3 disclosure is kept, collapsed behind "More details".
    const more = within(storageBox).getByRole('button', { name: 'More details' });
    expect(more.getAttribute('aria-expanded')).toBe('false');
    const list = document.getElementById(more.getAttribute('aria-controls'));
    expect(list.hidden).toBe(true);
    expect(list.textContent).toMatch(/archive the CV, its review is deleted straight away/);
    fireEvent.click(more);
    expect(more.getAttribute('aria-expanded')).toBe('true');
    expect(list.hidden).toBe(false);
  });

  test('with AI unavailable: no AI action and the AI-only checks say "Could not check"', async () => {
    fetchMock.mockResolvedValue(jsonRes(200, { ok: true, review: { ...REVIEW_LOCAL, ai: { status: 'disabled', message: 'x' } } }));
    renderDialog({ config: CONFIG_LOCAL });
    await screen.findByTestId('cv-review-results');
    expect(screen.queryByRole('button', { name: 'Enhance review with AI' })).toBeNull();
    expect(screen.getByText('Could not check')).toBeTruthy();
  });

  test('"Enhance review with AI" shows the consent panel first; Cancel sends nothing and returns focus', async () => {
    fetchMock.mockResolvedValue(jsonRes(200, { ok: true, review: REVIEW_LOCAL }));
    renderDialog();
    fireEvent.click(await screen.findByRole('button', { name: 'Enhance review with AI' }));
    const consent = screen.getByTestId('cv-review-consent');
    // Key facts visible without expanding anything.
    expect(screen.getByText(/Your CV text is shared with DeepSeek, our external AI provider/)).toBeTruthy();
    expect(screen.getByText(/allow it to use inputs and outputs to develop and train its models unless/)).toBeTruthy();
    expect(screen.getByText(/Suggestions may be inaccurate and should be reviewed before use/)).toBeTruthy();
    // Full disclosure one click away, collapsed by default.
    const details = within(consent).getByRole('button', { name: 'What is removed and what is sent' });
    expect(details.getAttribute('aria-expanded')).toBe('false');
    const list = document.getElementById(details.getAttribute('aria-controls'));
    expect(list.hidden).toBe(true);
    expect(list.textContent).toMatch(/try to remove/);
    expect(list.textContent).toMatch(/can't guarantee/);
    expect(list.textContent).toMatch(/kept on the same terms/);
    fireEvent.click(details);
    expect(list.hidden).toBe(false);
    expect(reviewPosts()).toHaveLength(1);
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(screen.queryByTestId('cv-review-consent')).toBeNull();
    expect(reviewPosts()).toHaveLength(1);
    await waitFor(() => expect(document.activeElement?.textContent).toMatch(/Enhance review with AI/));
  });

  test('"Agree and enhance" sends the AI stage with the current notice version and shows labelled AI findings', async () => {
    fetchMock.mockResolvedValueOnce(jsonRes(200, { ok: true, review: REVIEW_LOCAL }));
    const { onReview } = renderDialog();
    fireEvent.click(await screen.findByRole('button', { name: 'Enhance review with AI' }));
    fetchMock.mockResolvedValueOnce(jsonRes(200, { ok: true, review: REVIEW_AI }));
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Agree and enhance' }));
    });
    expect(bodyOf(reviewPosts()[1])).toEqual({ stage: 'ai', noticeVersion: CV_REVIEW_NOTICE_VERSION });
    await screen.findByText(/Generated with the help of AI/);
    expect(screen.getAllByText('AI-assisted').length).toBeGreaterThan(0);
    expect(screen.queryByRole('button', { name: 'Enhance review with AI' })).toBeNull();
    expect(onReview).toHaveBeenLastCalledWith(REVIEW_AI);
  });

  test('a refused AI stage keeps the PlacementHub review on screen and explains why', async () => {
    fetchMock.mockResolvedValueOnce(jsonRes(200, { ok: true, review: REVIEW_LOCAL }));
    renderDialog();
    fireEvent.click(await screen.findByRole('button', { name: 'Enhance review with AI' }));
    fetchMock.mockResolvedValueOnce(jsonRes(429, { ok: false, reason: 'ai_rate_limited', retryAfterSec: 600 }));
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Agree and enhance' }));
    });
    expect(screen.getByText(/AI-enhanced review limit/)).toBeTruthy();
    expect(screen.getByText(/10 minutes/)).toBeTruthy();
    expect(screen.getByTestId('cv-review-results')).toBeTruthy();
  });

  test('findings collapse above three; the toggle is a button with aria-expanded and aria-controls', async () => {
    fetchMock.mockResolvedValue(jsonRes(200, { ok: true, review: REVIEW_LOCAL }));
    renderDialog();
    const section = await screen.findByTestId('cv-review-category-best_practices');
    const toggle = within(section).getByRole('button', { name: /Show/ });
    expect(toggle.getAttribute('aria-expanded')).toBe('false');
    const region = document.getElementById(toggle.getAttribute('aria-controls'));
    expect(region.hidden).toBe(true);
    fireEvent.click(toggle);
    expect(toggle.getAttribute('aria-expanded')).toBe('true');
    expect(region.hidden).toBe(false);
    // Fix first.
    expect(within(region).getAllByText(/^(Fix|Optional)$/)[0].textContent).toBe('Fix');
  });

  test('Next step: "Upload revised CV" replaces THIS CV through the shared replace endpoint', async () => {
    fetchMock.mockImplementation(async (url) =>
      /cv-replace/.test(String(url))
        ? jsonRes(201, { item: { id: 'dddddddd-dddd-4ddd-8ddd-dddddddddddd', label: 'Product CV' }, replacedId: CV.id })
        : jsonRes(200, { ok: true, review: REVIEW_LOCAL }),
    );
    const { onReplaced } = renderDialog();
    const next = await screen.findByTestId('cv-review-next-step');
    expect(next.textContent).toMatch(/Edit your CV file to address these points, then upload the new version\./);
    const input = within(next).getByLabelText('Upload revised CV: Product CV');
    const file = new File(['%PDF-1.4 revised'], 'revised.pdf', { type: 'application/pdf' });
    await act(async () => {
      fireEvent.change(input, { target: { files: [file] } });
    });
    const replaceCall = fetchMock.mock.calls.find(([u]) => /cv-replace/.test(String(u)));
    expect(replaceCall[0]).toBe(`/api/student/cv-replace/${CV.id}`);
    expect(replaceCall[1].method).toBe('POST');
    expect(replaceCall[1].body.get('file')).toBe(file);
    await waitFor(() => expect(onReplaced).toHaveBeenCalledWith({ item: expect.objectContaining({ id: 'dddddddd-dddd-4ddd-8ddd-dddddddddddd' }), unchanged: false, replacedId: CV.id }));
    // No new review was started by replacing.
    expect(reviewPosts()).toHaveLength(1);
  });

  test('"Upload revised CV" with an identical file reports "unchanged" to the page', async () => {
    fetchMock.mockImplementation(async (url) =>
      /cv-replace/.test(String(url)) ? jsonRes(200, { item: { id: CV.id, label: 'Product CV' }, unchanged: true }) : jsonRes(200, { ok: true, review: REVIEW_LOCAL }),
    );
    const { onReplaced } = renderDialog();
    const next = await screen.findByTestId('cv-review-next-step');
    await act(async () => {
      fireEvent.change(within(next).getByLabelText('Upload revised CV: Product CV'), { target: { files: [new File(['x'], 'same.pdf')] } });
    });
    await waitFor(() => expect(onReplaced).toHaveBeenCalledWith(expect.objectContaining({ unchanged: true })));
  });

  test('a very old saved review is still shown (no expiry)', async () => {
    const old = { ...REVIEW_AI, stored: true, localReviewedAt: '2020-01-01T10:00:00.000Z', reviewedAt: '2020-01-01T10:00:00.000Z' };
    fetchMock.mockResolvedValue(jsonRes(200, { ok: true, review: old }));
    renderDialog({ cv: { ...CV, lastReviewedAt: '2020-01-01T10:00:00.000Z' } });
    await screen.findByTestId('cv-review-results');
    expect(screen.getByTestId('cv-review-dates').textContent).toMatch(/2020/);
    expect(reviewPosts()).toHaveLength(0);
  });

  test('page memory: an initial review is shown without any request; "Run review again" runs the local stage', async () => {
    fetchMock.mockResolvedValue(jsonRes(200, { ok: true, review: REVIEW_LOCAL }));
    renderDialog({ initialReview: REVIEW_AI });
    expect(screen.getByTestId('cv-review-results')).toBeTruthy();
    expect(fetchMock).not.toHaveBeenCalled();
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Run review again' }));
    });
    expect(bodyOf(reviewPosts()[0])).toEqual({ stage: 'local' });
  });

  test('a stored review is fetched (GET) when the list says one exists, and shown with its dates', async () => {
    const stored = { ...REVIEW_AI, stored: true, aiPreviouslyGenerated: true, aiReviewedAt: '2026-12-10T08:00:00.000Z' };
    fetchMock.mockResolvedValue(jsonRes(200, { ok: true, review: stored }));
    renderDialog({ cv: { ...CV, lastReviewedAt: '2026-12-15T10:00:00.000Z' } });
    await screen.findByTestId('cv-review-results');
    expect(fetchMock.mock.calls[0][1]).toMatchObject({ method: 'GET' });
    expect(reviewPosts()).toHaveLength(0);
    const dates = screen.getByTestId('cv-review-dates').textContent;
    expect(dates).toMatch(/Saved review/);
    expect(dates).toMatch(/AI-assisted findings from .* \(previously generated\)/);
  });

  test('no stored review (review: null): falls back to the local stage', async () => {
    fetchMock.mockResolvedValueOnce(jsonRes(200, { ok: true, review: null }));
    fetchMock.mockResolvedValueOnce(jsonRes(200, { ok: true, review: REVIEW_LOCAL }));
    renderDialog({ cv: { ...CV, lastReviewedAt: '2026-12-15T10:00:00.000Z' } });
    await screen.findByTestId('cv-review-results');
    expect(bodyOf(reviewPosts()[0])).toEqual({ stage: 'local' });
  });

  test('feature off: "isn\'t available right now" and nothing is sent', () => {
    renderDialog({ config: { enabled: false } });
    expect(screen.getByText("CV review isn't available right now.")).toBeTruthy();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  test('a local refusal shows when to try again; a network failure shows a fixed message', async () => {
    fetchMock.mockResolvedValueOnce(jsonRes(429, { ok: false, reason: 'rate_limited', retryAfterSec: 600 }));
    renderDialog();
    const alert = await screen.findByRole('alert');
    expect(alert.textContent).toMatch(/review limit/);
    expect(alert.textContent).toMatch(/10 minutes/);
  });

  test('a network failure shows a fixed message', async () => {
    fetchMock.mockRejectedValue(new Error('network down'));
    renderDialog();
    expect((await screen.findByRole('alert')).textContent).toMatch(/couldn't be completed/);
  });
});

describe('CvReviewResults', () => {
  test('statuses, counts, severity with icon text, quote, suggestion and replacement', () => {
    render(<CvReviewResults review={REVIEW_AI} />);
    expect(screen.getByText('No issues found')).toBeTruthy();
    expect(screen.getAllByText('1 issue found')).toHaveLength(2);
    expect(screen.getByText('Suggested:', { exact: false })).toBeTruthy();
    expect(screen.getByText('Developed')).toBeTruthy();
  });

  test('every finding shows its source: "PlacementHub check" for rule-based, "AI-assisted" for AI', () => {
    render(<CvReviewResults review={REVIEW_AI} />);
    const local = screen.getByText('No phone number was found.').closest('li');
    const ai = screen.getByText('"Devloped" is misspelled.').closest('li');
    expect(within(local).getByText('PlacementHub check')).toBeTruthy();
    expect(within(local).queryByText('AI-assisted')).toBeNull();
    expect(within(ai).getByText('AI-assisted')).toBeTruthy();
    expect(within(ai).queryByText('PlacementHub check')).toBeNull();
  });

  test('"No issues found by the checks that ran" and "Could not check" look different (colour + icon)', () => {
    render(<CvReviewResults review={{ ...REVIEW_LOCAL, ai: { status: 'disabled', message: 'x' } }} />);
    const limited = screen.getByText('No issues found by the checks that ran').closest('[data-slot="badge"]');
    const notChecked = screen.getByText('Could not check').closest('[data-slot="badge"]');
    expect(limited.className).toMatch(/text-blue-600/);
    expect(notChecked.className).toMatch(/text-muted-foreground/);
    expect(limited.className).not.toBe(notChecked.className);
    expect(limited.querySelector('svg').getAttribute('class')).not.toBe(notChecked.querySelector('svg').getAttribute('class'));
  });

  test('quotes are plain text: HTML in a quote is not rendered', () => {
    const { container } = render(<CvReviewResults review={REVIEW_AI} />);
    expect(container.querySelector('blockquote b')).toBeNull();
    expect(container.querySelector('blockquote').textContent).toBe('Devloped <b>bold</b>');
  });

  test('no score, percentage, grade or rank anywhere', () => {
    const { container } = render(<CvReviewResults review={REVIEW_AI} />);
    expect(container.textContent).not.toMatch(/score|%|grade|rank/i);
  });

  test('unreadable file: one clear message and no categories', () => {
    render(<CvReviewResults review={{ ...REVIEW_AI, extraction: { readable: false, reason: 'no_text' }, categories: {} }} />);
    expect(screen.getByText(/couldn't read any text in this file/)).toBeTruthy();
    expect(screen.queryByText('Best practices')).toBeNull();
  });

  test('partly read text is announced; incomplete AI keeps its reason', () => {
    render(
      <CvReviewResults
        review={{ ...REVIEW_LOCAL, ai: { status: 'timeout', message: 'The AI checks took too long and were stopped.' }, extraction: { ...REVIEW_AI.extraction, partial: true, partialMessage: 'We read the first 6 of 9 pages.' } }}
      />,
    );
    expect(screen.getByText('We read the first 6 of 9 pages.')).toBeTruthy();
    expect(screen.getByText(/took too long/)).toBeTruthy();
  });
});

describe('My CVs page', () => {
  const CV_LIST = {
    items: [
      { id: CV.id, label: 'Product CV', isDefault: true, archivedAt: null, hasFile: true, createdAt: CV.createdAt, lastReviewedAt: null },
      { id: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', label: 'Old CV', isDefault: false, archivedAt: '2026-11-01T00:00:00Z', hasFile: true },
    ],
  };
  const NEW_CV = { id: 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee', label: 'New CV', createdAt: '2026-12-15T09:00:00.000Z' };
  function route(configBody, list = CV_LIST) {
    fetchMock.mockImplementation(async (url, init = {}) => {
      const u = String(url);
      if (u.startsWith('/api/student/cv-review/config')) return jsonRes(200, configBody);
      if (u.startsWith('/api/student/cv-list')) return jsonRes(200, list);
      if (u.startsWith('/api/student/cv-review/') && init.method === 'POST') return jsonRes(200, { ok: true, review: REVIEW_LOCAL });
      if (u.includes('upload') || init.method === 'POST') return jsonRes(201, { item: NEW_CV });
      return jsonRes(404, {});
    });
  }
  const renderPage = () =>
    render(
      <SWRConfig value={{ provider: () => new Map(), dedupingInterval: 0 }}>
        <ToastProvider>
          <StudentMyCvsPage />
        </ToastProvider>
      </SWRConfig>,
    );

  test('the button appears on active CVs only when the feature is on; opening loads the review UI on demand and runs local checks', async () => {
    route(CONFIG_LOCAL);
    renderPage();
    const buttons = await screen.findAllByRole('button', { name: 'Review this CV' });
    expect(buttons).toHaveLength(1); // the archived CV has none
    for (const name of ['Edit label', 'Archive', 'View']) expect(screen.getAllByText(name).length).toBeGreaterThan(0);
    // Nothing review-related beyond the small config call before the student acts.
    expect(reviewPosts()).toHaveLength(0);
    await act(async () => {
      fireEvent.click(buttons[0]);
    });
    const dialog = await screen.findByRole('dialog');
    expect(within(dialog).getByText('Review "Product CV"')).toBeTruthy();
    await within(dialog).findByTestId('cv-review-results');
    expect(reviewPosts()).toHaveLength(1);
    // The config is revalidated on open.
    expect(fetchMock.mock.calls.filter(([u]) => String(u).includes('cv-review/config')).length).toBeGreaterThanOrEqual(2);
  });

  test('page memory: reopening within 5 minutes shows the last result without a new review', async () => {
    route(CONFIG_LOCAL);
    renderPage();
    const [btn] = await screen.findAllByRole('button', { name: 'Review this CV' });
    await act(async () => {
      fireEvent.click(btn);
    });
    await screen.findByTestId('cv-review-results');
    fireEvent.click(within(screen.getByRole('dialog')).getAllByRole('button', { name: 'Close' }).pop());
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(screen.getByText(/Last reviewed/)).toBeTruthy();
    await act(async () => {
      fireEvent.click(screen.getAllByRole('button', { name: 'Review this CV' })[0]);
    });
    await screen.findByTestId('cv-review-results');
    expect(reviewPosts()).toHaveLength(1);
  });

  test('the button is hidden and no review runs when the feature is off', async () => {
    route({ enabled: false, aiAvailable: false, noticeVersion: CV_REVIEW_NOTICE_VERSION, approvedNoticeVersions: [] });
    renderPage();
    await screen.findByText('Product CV');
    await waitFor(() => expect(fetchMock.mock.calls.some(([u]) => String(u).includes('cv-review/config'))).toBe(true));
    expect(screen.queryByRole('button', { name: 'Review this CV' })).toBeNull();
  });

  test('"Last reviewed" date from the list (no findings loaded)', async () => {
    route(CONFIG_LOCAL, { items: [{ ...CV_LIST.items[0], lastReviewedAt: '2026-12-14T10:00:00.000Z' }] });
    renderPage();
    expect(await screen.findByText(/Last reviewed/)).toBeTruthy();
    expect(fetchMock.mock.calls.some(([u, i]) => String(u).startsWith('/api/student/cv-review/a') && (!i || i.method === 'GET'))).toBe(false);
  });

  test('after an upload: an invitation for that CV that never starts a review by itself', async () => {
    route(CONFIG_LOCAL);
    renderPage();
    await screen.findAllByRole('button', { name: 'Review this CV' });
    fireEvent.change(screen.getByPlaceholderText('e.g. Product resume'), { target: { value: 'New CV' } });
    const file = new File(['%PDF-1.4'], 'new.pdf', { type: 'application/pdf' });
    await act(async () => {
      fireEvent.change(document.getElementById('new-cv-file'), { target: { files: [file] } });
    });
    const invite = await screen.findByTestId('cv-review-invitation');
    expect(invite.textContent).toMatch(/"New CV" uploaded/);
    expect(reviewPosts()).toHaveLength(0);
    await act(async () => {
      fireEvent.click(within(invite).getByRole('button', { name: 'Review this CV' }));
    });
    const dialog = await screen.findByRole('dialog');
    expect(within(dialog).getByText('Review "New CV"')).toBeTruthy();
    await within(dialog).findByTestId('cv-review-results');
    expect(String(reviewPosts()[0][0])).toContain(NEW_CV.id);
  });

  test('no invitation when the feature is off', async () => {
    route({ enabled: false, aiAvailable: false, noticeVersion: CV_REVIEW_NOTICE_VERSION, approvedNoticeVersions: [] });
    renderPage();
    await screen.findByText('Product CV');
    fireEvent.change(screen.getByPlaceholderText('e.g. Product resume'), { target: { value: 'New CV' } });
    await act(async () => {
      fireEvent.change(document.getElementById('new-cv-file'), { target: { files: [new File(['x'], 'n.pdf')] } });
    });
    await waitFor(() => expect(fetchMock.mock.calls.some(([, i]) => i?.method === 'POST')).toBe(true));
    expect(screen.queryByTestId('cv-review-invitation')).toBeNull();
  });

  test('narrow screens: the dialog keeps its scroll area and wraps long titles (375 px layout classes)', async () => {
    route(CONFIG_LOCAL);
    renderPage();
    await act(async () => {
      fireEvent.click((await screen.findAllByRole('button', { name: 'Review this CV' }))[0]);
    });
    const dialog = await screen.findByRole('dialog');
    expect(dialog.className).toMatch(/max-h-\[90vh\]/);
    expect(within(dialog).getByText('Review "Product CV"').className).toMatch(/break-words/);
  });

  test('"Replace CV" on active CVs only; a replacement refreshes the list and invites a review of the NEW CV', async () => {
    const NEW_ID = 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee';
    let replaced = false;
    fetchMock.mockImplementation(async (url, init = {}) => {
      const u = String(url);
      if (u.startsWith('/api/student/cv-replace/')) {
        replaced = true;
        return jsonRes(201, { item: { id: NEW_ID, label: 'Product CV', isDefault: true, createdAt: '2026-12-16T09:00:00.000Z' }, replacedId: CV.id });
      }
      if (u.startsWith('/api/student/cv-review/config')) return jsonRes(200, CONFIG_LOCAL);
      if (u.startsWith('/api/student/cv-list')) {
        return jsonRes(200, replaced
          ? { items: [{ ...CV_LIST.items[0], id: NEW_ID, lastReviewedAt: null }, { ...CV_LIST.items[0], isDefault: false, archivedAt: '2026-12-16T09:00:00Z', lastReviewedAt: null }, CV_LIST.items[1]] }
          : { items: [{ ...CV_LIST.items[0], lastReviewedAt: '2026-12-14T10:00:00.000Z' }, CV_LIST.items[1]] });
      }
      if (u.startsWith('/api/student/cv-review/') && init.method === 'POST') return jsonRes(200, { ok: true, review: REVIEW_LOCAL });
      return jsonRes(404, {});
    });
    renderPage();
    await screen.findAllByRole('button', { name: 'Review this CV' });
    // One active CV, so one Replace CV control (archived CVs have none).
    const inputs = screen.getAllByLabelText(/^Replace CV: /);
    expect(inputs).toHaveLength(1);
    expect(screen.getByText(/Last reviewed/)).toBeTruthy();
    await act(async () => {
      fireEvent.change(inputs[0], { target: { files: [new File(['%PDF-1.4 revised'], 'revised.pdf', { type: 'application/pdf' })] } });
    });
    const call = fetchMock.mock.calls.find(([u]) => String(u).startsWith('/api/student/cv-replace/'));
    expect(call[0]).toBe(`/api/student/cv-replace/${CV.id}`);
    const invite = await screen.findByTestId('cv-review-invitation');
    expect(invite.textContent).toMatch(/"Product CV" uploaded/);
    // The revised CV carries no earlier review date, and replacing never starts a review by itself.
    await waitFor(() => expect(screen.queryByText(/Last reviewed/)).toBeNull());
    expect(reviewPosts()).toHaveLength(0);
    await act(async () => {
      fireEvent.click(within(invite).getByRole('button', { name: 'Review this CV' }));
    });
    await within(await screen.findByRole('dialog')).findByTestId('cv-review-results');
    expect(String(reviewPosts()[0][0])).toContain(NEW_ID);
  });
});
