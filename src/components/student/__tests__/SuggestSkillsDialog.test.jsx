/**
 * @jest-environment jsdom
 */
/** AI consent dialog (PH-SEC-02): approved notice text unchanged, nothing sent until "Get AI suggestions". */
import React from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import SuggestSkillsDialog from '@/components/student/SuggestSkillsDialog';
import {
  SKILL_SUGGEST_AI_INTRO,
  SKILL_SUGGEST_AI_UNAVAILABLE_TEXT,
  SKILL_SUGGEST_NOTICE_TEXT,
  SKILL_SUGGEST_NOTICE_VERSION,
  SKILL_SUGGEST_PROGRESS,
} from '@/lib/skillSuggest/notice';

const APPROVED_NOTICE =
  'Your CV or profile text is shared with DeepSeek, our external AI provider, to identify relevant skills. We attempt to remove personal identifiers, but some identifiable information may remain. DeepSeek may process and store data in China. DeepSeek’s published terms allow it to use inputs and outputs to develop and train its models unless a separate written agreement says otherwise. DeepSeek does not publish a fixed retention period for API data. Review the suggested skills before saving. Only continue if you are comfortable sharing this text on those terms.';

function setup(aiAvailable) {
  const onChoose = jest.fn();
  const onOpenChange = jest.fn();
  render(<SuggestSkillsDialog open aiAvailable={aiAvailable} onChoose={onChoose} onOpenChange={onOpenChange} />);
  return { onChoose, onOpenChange };
}

test('the notice is exactly the owner-approved text, under the same version', () => {
  expect(SKILL_SUGGEST_NOTICE_TEXT).toBe(APPROVED_NOTICE);
  expect(SKILL_SUGGEST_NOTICE_VERSION).toBe('skills-v2-2026-12-23');
});

test('AI available: title, what AI does, the notice; Get AI suggestions or Cancel', () => {
  const { onChoose, onOpenChange } = setup(true);
  expect(screen.getByRole('heading', { name: 'Get AI skill suggestions' })).toBeTruthy();
  expect(screen.getByText(SKILL_SUGGEST_AI_INTRO)).toBeTruthy();
  expect(screen.getByText(APPROVED_NOTICE)).toBeTruthy();
  expect(screen.getByText('What is shared')).toBeTruthy();
  expect(screen.queryByRole('button', { name: /Keywords only|Extract skills/ })).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
  expect(onOpenChange).toHaveBeenCalledWith(false);
  expect(onChoose).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole('button', { name: 'Get AI suggestions' }));
  expect(onChoose).toHaveBeenCalledWith('ai');
});

test('still checking: Get AI suggestions is disabled until availability is known', () => {
  const { onChoose } = setup(null);
  const useAi = screen.getByRole('button', { name: 'Get AI suggestions' });
  expect(useAi.disabled).toBe(true);
  expect(useAi.getAttribute('aria-busy')).toBe('true');
  expect(screen.getByTestId('suggest-skills-checking').textContent).toBe(SKILL_SUGGEST_PROGRESS.checking);
  fireEvent.click(useAi);
  expect(onChoose).not.toHaveBeenCalled();
});

test('AI unavailable: no AI button and no notice; extraction offered instead', () => {
  const { onChoose } = setup(false);
  expect(screen.queryByRole('button', { name: 'Get AI suggestions' })).toBeNull();
  expect(screen.queryByText(APPROVED_NOTICE)).toBeNull();
  expect(screen.getByText(SKILL_SUGGEST_AI_UNAVAILABLE_TEXT)).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: 'Extract skills from CV' }));
  expect(onChoose).toHaveBeenCalledWith('keywords');
});
