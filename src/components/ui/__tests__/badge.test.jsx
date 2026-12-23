/**
 * @jest-environment jsdom
 */
/**
 * Badge must render its children and classes. A leftover TypeScript generic (`mergeProps<'span'>(...)`) in this
 * .jsx file parsed as a comparison and rendered every Badge as an empty, unstyled <span> (2026-08-17 to 2026-12-16),
 * e.g. blank "Skills required" chips in the student opportunity dialog.
 */
import React from 'react';
import { render, screen } from '@testing-library/react';
import { Badge } from '@/components/ui/badge';
import StudentOpportunityDetailModal from '@/components/student/StudentOpportunityDetailModal';

describe('Badge', () => {
  test('renders its text, variant classes and extra props', () => {
    render(
      <Badge variant="secondary" className="extra-class" data-testid="b" title="tip">
        Figma
      </Badge>,
    );
    const el = screen.getByTestId('b');
    expect(el.tagName).toBe('SPAN');
    expect(el.textContent).toBe('Figma');
    expect(el.className).toMatch(/bg-secondary/);
    expect(el.className).toMatch(/extra-class/);
    expect(el.getAttribute('title')).toBe('tip');
    expect(el.getAttribute('data-slot')).toBe('badge');
  });

  test('student opportunity dialog shows each required skill as visible text', () => {
    const row = {
      id: 'job-1',
      title: 'UI UX Design Intern',
      companyName: 'Brightpath Labs (Testing)',
      jobType: 'internship',
      status: 'published',
      skillsRequired: ['Figma', 'Wireframing', 'Prototyping'],
      description: 'Design work.',
      salaryMin: 12000,
      salaryMax: 15000,
      minCgpa: 6.5,
      vacancies: 1,
      hasApplied: false,
    };
    render(<StudentOpportunityDetailModal row={row} kind="internship" onClose={() => {}} onApply={() => {}} applyingId={null} />);
    for (const skill of row.skillsRequired) {
      const chip = screen.getByText(skill);
      expect(chip.getAttribute('data-slot')).toBe('badge');
    }
  });
});
