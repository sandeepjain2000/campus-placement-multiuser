/**
 * @jest-environment jsdom
 */
/** Inline skill suggestions: two groups, add one or Add all (found only), suggestions stay, no duplicates. */
import React, { useState } from 'react';
import { act, fireEvent, render, screen, within } from '@testing-library/react';
import SkillSuggestionsPanel, { SkillSuggestionsLoading } from '@/components/student/SkillSuggestionsPanel';
import { SKILL_SUGGEST_MESSAGES, SKILL_SUGGEST_PROGRESS, SKILL_SUGGEST_SELECT_NOTE } from '@/lib/skillSuggest/notice';

const RESULT = {
  suggestions: ['Python', 'Flask', 'Node.js'],
  recommendations: [
    { name: 'SQLAlchemy', kind: 'may_have', reason: 'Flask apps with PostgreSQL usually use SQLAlchemy.' },
    { name: 'Docker', kind: 'to_learn', reason: 'Useful to deploy the seat finder project.' },
  ],
  source: 'cv',
  message: 'Found 3 skills in your CV (AI) and 2 AI-recommended skills. Add the ones that apply.',
  notes: [SKILL_SUGGEST_MESSAGES.review_before_saving, SKILL_SUGGEST_MESSAGES.cv_partial],
};

/** The panel with a real skills list, as on the page. */
function Harness({ result = RESULT, initial = [], onAddSpy = () => {}, onDismiss = () => {} }) {
  const [skills, setSkills] = useState(initial);
  return (
    <>
      <ul data-testid="box">{skills.map((s) => <li key={s}>{s}</li>)}</ul>
      <SkillSuggestionsPanel
        result={result}
        currentSkills={skills}
        onAdd={(names) => {
          onAddSpy(names);
          setSkills((prev) => [...prev, ...names.filter((n) => !prev.some((p) => p.toLowerCase() === n.toLowerCase()))]);
        }}
        onDismiss={onDismiss}
      />
    </>
  );
}
const box = () => within(screen.getByTestId('box')).queryAllByRole('listitem').map((li) => li.textContent);
const click = async (el) => {
  await act(async () => {
    fireEvent.click(el);
  });
};

test('both groups, the note, kinds and reasons; Add all only for found skills', () => {
  render(<Harness />);
  expect(screen.getByText(RESULT.message)).toBeTruthy();
  expect(screen.getByTestId('skill-suggestions-note').textContent).toBe(SKILL_SUGGEST_SELECT_NOTE);
  const found = screen.getByTestId('skill-suggestions-found');
  expect(within(found).getByText('Found in your CV')).toBeTruthy();
  expect(within(found).getByRole('button', { name: 'Add all (3)' })).toBeTruthy();
  const rec = screen.getByTestId('skill-suggestions-recommended');
  expect(within(rec).getByText('AI-recommended skills')).toBeTruthy();
  expect(within(rec).getByText(/These are ideas, not confirmed skills/)).toBeTruthy();
  expect(within(rec).getByText('You may already have this')).toBeTruthy();
  expect(within(rec).getByText('Worth learning')).toBeTruthy();
  expect(within(rec).getByText('Useful to deploy the seat finder project.')).toBeTruthy();
  expect(within(rec).queryByRole('button', { name: /Add all/ })).toBeNull();
  expect(screen.getByTestId('skill-suggestions-notes').textContent).toBe(SKILL_SUGGEST_MESSAGES.cv_partial);
  expect(box()).toEqual([]);
});

test('adding one skill keeps the others visible and removes only that one', async () => {
  const spy = jest.fn();
  render(<Harness onAddSpy={spy} />);
  await click(screen.getByRole('button', { name: 'Add Flask' }));
  expect(spy).toHaveBeenLastCalledWith(['Flask']);
  expect(box()).toEqual(['Flask']);
  expect(screen.queryByRole('button', { name: 'Add Flask' })).toBeNull();
  expect(screen.getByRole('button', { name: 'Add Python' })).toBeTruthy();
  expect(screen.getByRole('button', { name: 'Add Docker' })).toBeTruthy();
  expect(screen.getByRole('button', { name: 'Add all (2)' })).toBeTruthy();
  expect(screen.getByTestId('skill-suggestions-live').textContent).toBe('Added Flask.');
  // An AI recommendation is added one at a time too.
  await click(screen.getByRole('button', { name: 'Add Docker' }));
  expect(box()).toEqual(['Flask', 'Docker']);
  expect(screen.getByRole('button', { name: 'Add SQLAlchemy' })).toBeTruthy();
});

test('Add all adds every remaining found skill, never the AI ones; then says all are in the list', async () => {
  const spy = jest.fn();
  render(<Harness onAddSpy={spy} />);
  await click(screen.getByRole('button', { name: 'Add all (3)' }));
  expect(spy).toHaveBeenLastCalledWith(['Python', 'Flask', 'Node.js']);
  expect(box()).toEqual(['Python', 'Flask', 'Node.js']);
  expect(screen.getByText('All found skills are in your list.')).toBeTruthy();
  expect(screen.getByRole('button', { name: 'Add Docker' })).toBeTruthy();
});

test('skills already in the box (any case or spacing) are not offered', () => {
  const result = { ...RESULT, suggestions: [...RESULT.suggestions, 'Machine Learning', 'Problem-Solving'] };
  render(<Harness result={result} initial={['python', 'NODE.JS', 'docker', 'machine   learning', 'problem solving']} />);
  expect(screen.queryByRole('button', { name: 'Add Python' })).toBeNull();
  expect(screen.queryByRole('button', { name: 'Add Node.js' })).toBeNull();
  expect(screen.queryByRole('button', { name: 'Add Docker' })).toBeNull();
  expect(screen.queryByRole('button', { name: 'Add Machine Learning' })).toBeNull();
  expect(screen.queryByRole('button', { name: 'Add Problem-Solving' })).toBeNull();
  expect(screen.getByRole('button', { name: 'Add Flask' })).toBeTruthy();
  expect(screen.getByRole('button', { name: 'Add SQLAlchemy' })).toBeTruthy();
});

test('extraction only: no AI group; profile source labelled; Hide suggestions works', async () => {
  const onDismiss = jest.fn();
  render(
    <Harness
      onDismiss={onDismiss}
      result={{ suggestions: ['Tally'], recommendations: [], source: 'profile', message: 'Found 1 skill in your profile (extracted). Add the ones that apply.', notes: [] }}
    />,
  );
  expect(screen.queryByTestId('skill-suggestions-recommended')).toBeNull();
  expect(screen.getByText('Found in your profile')).toBeTruthy();
  expect(screen.queryByRole('button', { name: /Add all/ })).toBeNull(); // one skill: no Add all
  await click(screen.getByRole('button', { name: 'Hide suggestions' }));
  expect(onDismiss).toHaveBeenCalled();
});

test('loading state says what is running (extraction vs AI) and is announced as busy', () => {
  const { rerender } = render(<SkillSuggestionsLoading mode="keywords" />);
  const el = screen.getByRole('status');
  expect(el.getAttribute('aria-busy')).toBe('true');
  expect(el.textContent).toContain(SKILL_SUGGEST_PROGRESS.keywords.title);
  expect(el.textContent).toContain(SKILL_SUGGEST_PROGRESS.keywords.detail);
  expect(el.textContent).not.toMatch(/AI/);
  rerender(<SkillSuggestionsLoading mode="ai" />);
  expect(screen.getByRole('status').textContent).toContain(SKILL_SUGGEST_PROGRESS.ai.title);
  expect(screen.getByRole('status').textContent).toContain(SKILL_SUGGEST_PROGRESS.ai.detail);
});
