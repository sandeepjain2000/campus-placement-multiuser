/**
 * @jest-environment jsdom
 */
/**
 * SuperAdmin Skill dictionary tab (Skill Dictionary Management). `fetch` is a fake API backed by the REAL change
 * rules and an in-memory record, so validation, warnings, renames and conflicts behave as on the server.
 * No request leaves the test and nothing is written anywhere.
 */
import React from 'react';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import SkillDictionarySettingsTab from '@/components/admin/SkillDictionarySettingsTab';
import AdminSettingsPage from '@/app/dashboard/admin/settings/page';
import { ToastProvider } from '@/components/ToastProvider';
import { applyDictionaryChange, currentEntries, entriesForView, SKILL_DICTIONARY_LIMITS } from '@/lib/skillDictionary/rules';
import { compileSkillDictionary, suggestSkillsFromResumeText } from '@/lib/suggestSkillsFromResume';

if (typeof window.PointerEvent === 'undefined') window.PointerEvent = window.MouseEvent;

const jsonRes = (status, body) => ({ ok: status >= 200 && status < 300, status, json: async () => body });

let store; // { version, entries | null }
let forceConflict;
let fetchMock;
const viewOf = () => {
  const entries = store.entries || currentEntries(null);
  return {
    source: store.entries ? 'stored' : 'built-in',
    version: store.version,
    updatedAt: store.entries ? '2026-12-17T10:00:00.000Z' : null,
    skipped: 0,
    entries: entriesForView(entries),
    counts: { entries: entries.length, names: entries.reduce((n, e) => n + 1 + e.aliases.length, 0) },
    limits: SKILL_DICTIONARY_LIMITS,
    cacheSeconds: 30,
  };
};

beforeEach(() => {
  store = { version: 0, entries: null };
  forceConflict = false;
  fetchMock = jest.fn(async (url, init = {}) => {
    const u = String(url);
    const body = init.body ? JSON.parse(init.body) : null;
    if (u === '/api/admin/settings/skill-dictionary' && (!init.method || init.method === 'GET')) return jsonRes(200, viewOf());
    if (u === '/api/admin/settings/skill-dictionary' && init.method === 'POST') {
      if (forceConflict || body.baseVersion !== store.version) {
        return jsonRes(409, { error: 'The dictionary was changed by someone else. Reload to see the latest version.', code: 'version_conflict' });
      }
      const r = applyDictionaryChange(store.entries, body);
      if (!r.ok) return jsonRes(r.code === 'not_found' ? 404 : 400, { error: r.message, code: r.code, fields: r.fields, warnings: r.warnings });
      store = { version: store.version + 1, entries: r.reset ? null : r.entries };
      return jsonRes(200, { success: true, summary: r.summary, keptAlias: r.keptAlias || null, ...viewOf() });
    }
    if (u === '/api/admin/settings/skill-dictionary/test') {
      let entries = store.entries || currentEntries(null);
      if (body.draft) {
        const r = applyDictionaryChange(store.entries, { ...body.draft, confirmWarnings: true });
        if (!r.ok) return jsonRes(400, { error: r.message, code: r.code, fields: r.fields });
        entries = r.entries;
      }
      const dict = compileSkillDictionary(entries);
      const suggestions = suggestSkillsFromResumeText(body.text, [], 12, dict);
      const all = suggestSkillsFromResumeText(body.text, [], 1000, dict);
      return jsonRes(200, {
        usingDraft: Boolean(body.draft),
        suggestions,
        totalFound: all.length,
        matches: all.map((name) => ({ name, fragments: [name], shown: suggestions.includes(name) })),
        ignoredInEducation: /Bachelor of Commerce/.test(body.text) ? ['Accounting', 'Taxation'] : [],
      });
    }
    if (u === '/api/admin/settings') return jsonRes(200, { platformName: 'PlacementHub', timezone: 'Asia/Kolkata' });
    return jsonRes(404, { error: 'unexpected' });
  });
  global.fetch = fetchMock;
});
afterEach(() => {
  delete global.fetch;
});

const posts = (u = '/api/admin/settings/skill-dictionary') =>
  fetchMock.mock.calls.filter(([url, init]) => String(url) === u && init?.method === 'POST').map(([, init]) => JSON.parse(init.body));

async function renderTab() {
  render(<SkillDictionarySettingsTab />);
  await screen.findByTestId('sd-table');
}
const dialog = () => screen.getByTestId('sd-dialog');
const type = (el, value) => fireEvent.change(el, { target: { value } });
const click = async (el) => {
  await act(async () => {
    fireEvent.click(el);
  });
};

describe('view, search and paging (R6, R7)', () => {
  test('built-in list: counts, 50 rows per page, paging', async () => {
    await renderTab();
    expect(screen.getByTestId('sd-summary').textContent).toContain('305 skills · 421 names');
    expect(screen.getByTestId('sd-summary').textContent).toContain('Built-in list');
    expect(screen.queryByTestId('sd-reset')).toBeNull();
    expect(screen.getAllByTestId('sd-row')).toHaveLength(50);
    expect(screen.getByTestId('sd-page').textContent).toBe('Page 1 of 7');
    await click(screen.getByTestId('sd-next'));
    expect(screen.getByTestId('sd-page').textContent).toBe('Page 2 of 7');
  });

  test('search matches names and aliases, ignoring case and hyphens', async () => {
    await renderTab();
    type(screen.getByTestId('sd-search'), 'ms-excel');
    const rows = screen.getAllByTestId('sd-row');
    expect(rows).toHaveLength(1);
    expect(rows[0].textContent).toContain('Microsoft Excel');
    expect(rows[0].textContent).toContain('MS Excel, Excel');
    expect(rows[0].textContent).toContain('Exact');
    type(screen.getByTestId('sd-search'), 'nothing like this');
    expect(screen.getByText('No skills match this search.')).toBeTruthy();
    type(screen.getByTestId('sd-search'), 'golang');
    expect(screen.getAllByTestId('sd-row')[0].textContent).toContain('Go');
  });

  test('icon buttons have accessible names', async () => {
    await renderTab();
    expect(screen.getByRole('button', { name: 'Edit Python' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Delete Python' })).toBeTruthy();
  });
});

describe('add, warnings, conflicts (R9, R16, R17)', () => {
  test('add a skill: saved at once with the shown version; summary becomes customised', async () => {
    await renderTab();
    await click(screen.getByTestId('sd-add'));
    type(screen.getByTestId('sd-name'), 'LangChain');
    type(screen.getByTestId('sd-aliases'), 'Lang Chain\n\n');
    await click(screen.getByTestId('sd-save'));
    await waitFor(() => expect(screen.queryByTestId('sd-dialog')).toBeNull());
    expect(posts()).toEqual([{ op: 'add', baseVersion: 0, entry: { name: 'LangChain', aliases: ['Lang Chain'], matchCase: false } }]);
    expect(screen.getByTestId('sd-notice').textContent).toBe('Added skill "LangChain". Suggest Skills uses the change within 30 seconds.');
    expect(screen.getByTestId('sd-summary').textContent).toContain('306 skills · 423 names');
    expect(screen.getByTestId('sd-summary').textContent).toContain('Customised');
    expect(screen.getByTestId('sd-summary').textContent).toContain('Version 1');
    expect(screen.getByTestId('sd-reset')).toBeTruthy();
  });

  test('a false-positive warning needs "Save anyway"', async () => {
    await renderTab();
    await click(screen.getByTestId('sd-add'));
    type(screen.getByTestId('sd-name'), 'Shell');
    await click(screen.getByTestId('sd-save'));
    expect(screen.getByTestId('sd-warnings').textContent).toContain('"Shell" is also an ordinary English word');
    expect(store.entries).toBeNull();
    await click(screen.getByTestId('sd-save-anyway'));
    await waitFor(() => expect(screen.queryByTestId('sd-dialog')).toBeNull());
    expect(posts()[1]).toMatchObject({ op: 'add', confirmWarnings: true });
    expect(store.entries.at(-1)).toEqual({ name: 'Shell', aliases: [], matchCase: false });
  });

  test('match case removes that warning', async () => {
    await renderTab();
    await click(screen.getByTestId('sd-add'));
    type(screen.getByTestId('sd-name'), 'Shell');
    await click(screen.getByTestId('sd-match-case'));
    await click(screen.getByTestId('sd-save'));
    await waitFor(() => expect(screen.queryByTestId('sd-dialog')).toBeNull());
    expect(store.entries.at(-1)).toEqual({ name: 'Shell', aliases: [], matchCase: true });
  });

  test('a name used by another skill is refused with a field message; nothing saved', async () => {
    await renderTab();
    await click(screen.getByTestId('sd-add'));
    type(screen.getByTestId('sd-name'), 'Spreadsheets');
    type(screen.getByTestId('sd-aliases'), 'Excel');
    await click(screen.getByTestId('sd-save'));
    expect(within(dialog()).getByText('"Excel" is already used by "Microsoft Excel".')).toBeTruthy();
    expect(screen.getByTestId('sd-aliases').getAttribute('aria-invalid')).toBe('true');
    expect(store.entries).toBeNull();
  });
});

describe('edit, delete, reset (R10–R13, R20)', () => {
  test('rename shows the note and keeps the previous name as an alias', async () => {
    await renderTab();
    type(screen.getByTestId('sd-search'), 'power bi');
    await click(screen.getByRole('button', { name: 'Edit Power BI' }));
    expect(screen.queryByTestId('sd-rename-note')).toBeNull();
    type(screen.getByTestId('sd-name'), 'Microsoft Power BI');
    expect(screen.getByTestId('sd-rename-note').textContent).toContain('The previous name “Power BI” will be kept as an alias');
    await click(screen.getByTestId('sd-save'));
    await waitFor(() => expect(screen.queryByTestId('sd-dialog')).toBeNull());
    expect(store.entries.find((e) => e.name === 'Microsoft Power BI').aliases).toEqual(['PowerBI', 'Power BI']);
    expect(screen.getByTestId('sd-notice').textContent).toContain('kept the previous name as an alias');
  });

  test('delete asks for confirmation and states the effects', async () => {
    await renderTab();
    type(screen.getByTestId('sd-search'), 'microsoft excel');
    await click(screen.getByRole('button', { name: 'Delete Microsoft Excel' }));
    const effects = screen.getByTestId('sd-delete-effects').textContent;
    expect(effects).toContain('Keyword-only suggestions will no longer find these names.');
    expect(effects).toContain('AI suggestions can still suggest this skill when the CV shows it.');
    expect(effects).toContain('already saved are not changed');
    expect(within(dialog()).getByText('Names removed: Microsoft Excel, MS Excel, Excel.')).toBeTruthy();
    // Cancel changes nothing.
    await click(within(dialog()).getByRole('button', { name: 'Cancel' }));
    expect(posts()).toEqual([]);
    await click(screen.getByRole('button', { name: 'Delete Microsoft Excel' }));
    await click(screen.getByTestId('sd-confirm-delete'));
    await waitFor(() => expect(screen.queryByTestId('sd-dialog')).toBeNull());
    expect(posts()).toEqual([{ op: 'delete', baseVersion: 0, key: 'microsoft excel' }]);
    expect(screen.getByTestId('sd-summary').textContent).toContain('304 skills');
  });

  test('reset to the built-in list, with confirmation', async () => {
    store = { version: 4, entries: currentEntries(null).slice(0, 10) };
    await renderTab();
    expect(screen.getByTestId('sd-summary').textContent).toContain('10 skills');
    await click(screen.getByTestId('sd-reset'));
    expect(within(dialog()).getByText(/replaced by the built-in list of 305 skills/)).toBeTruthy();
    await click(screen.getByTestId('sd-confirm-reset'));
    await waitFor(() => expect(screen.queryByTestId('sd-dialog')).toBeNull());
    expect(posts()).toEqual([{ op: 'reset', baseVersion: 4 }]);
    expect(screen.getByTestId('sd-summary').textContent).toContain('305 skills · 421 names');
    expect(screen.getByTestId('sd-summary').textContent).toContain('Built-in list');
  });

  test('someone else saved first: the conflict message and Reload; the input is kept', async () => {
    await renderTab();
    forceConflict = true;
    await click(screen.getByTestId('sd-add'));
    type(screen.getByTestId('sd-name'), 'LangChain');
    await click(screen.getByTestId('sd-save'));
    expect(screen.getByTestId('sd-dialog-error').textContent).toContain('The dictionary was changed by someone else. Reload to see the latest version.');
    expect(screen.getByTestId('sd-name').value).toBe('LangChain');
    forceConflict = false;
    store = { version: 9, entries: currentEntries(null) };
    await click(within(screen.getByTestId('sd-dialog-error')).getByRole('button', { name: 'Reload' }));
    await waitFor(() => expect(screen.getByTestId('sd-summary').textContent).toContain('Version 9'));
  });
});

describe('Test text (R8)', () => {
  test('saved dictionary: results, the 12 limit and education entries; nothing saved', async () => {
    await renderTab();
    await click(screen.getByTestId('sd-test'));
    type(screen.getByLabelText('Sample text'), 'Bachelor of Commerce, Accounting and Taxation\nSkills: Tally, GST, Python, SQL, Java, Git, Docker, AWS, Figma, Jira, Linux, Kubernetes, Terraform');
    await click(screen.getByTestId('sd-saved-test-run'));
    const result = await screen.findByTestId('sd-saved-test-result');
    expect(result.textContent).toContain('Suggest Skills would add 12 skills (keyword matching):');
    expect(result.textContent).toContain('1 more skill found but not added');
    expect(screen.getByTestId('sd-saved-test-ignored').textContent).toContain('Accounting, Taxation');
    expect(posts()).toEqual([]);
    expect(posts('/api/admin/settings/skill-dictionary/test')).toHaveLength(1);
  });

  test('inside Add: tests the unsaved draft', async () => {
    await renderTab();
    await click(screen.getByTestId('sd-add'));
    type(screen.getByTestId('sd-name'), 'LangChain');
    type(screen.getByLabelText('Test this change on sample text'), 'Built agents with LangChain.');
    await click(screen.getByTestId('sd-draft-test-run'));
    const result = await screen.findByTestId('sd-draft-test-result');
    expect(result.textContent).toContain('LangChain');
    expect(posts('/api/admin/settings/skill-dictionary/test')[0]).toEqual({
      text: 'Built agents with LangChain.',
      draft: { op: 'add', entry: { name: 'LangChain', aliases: [], matchCase: false } },
    });
    expect(store.entries).toBeNull();
  });
});

describe('place on Platform Settings', () => {
  test('the tab loads only when opened and hides the page Save button', async () => {
    render(
      <ToastProvider>
        <AdminSettingsPage />
      </ToastProvider>,
    );
    await screen.findByRole('tab', { name: 'Skill dictionary' });
    expect(fetchMock.mock.calls.map(([u]) => String(u))).not.toContain('/api/admin/settings/skill-dictionary');
    await act(async () => {
      fireEvent.click(screen.getByRole('tab', { name: 'Skill dictionary' }));
    });
    await screen.findByTestId('sd-table');
    expect(screen.queryByRole('button', { name: 'Save settings' })).toBeNull();
  });
});
