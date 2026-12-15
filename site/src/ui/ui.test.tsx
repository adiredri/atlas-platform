import { render, screen, fireEvent } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { Button, Callout, Iso, LessonCard, ProgressRing, QuizOption, Stepper, LinkProvider } from './index';

describe('components', () => {
  it('Button: loading keeps its label for layout and is disabled and busy', () => {
    render(<Button loading>הרץ</Button>);
    const b = screen.getByRole('button');
    expect(b).toBeDisabled();
    expect(b).toHaveAttribute('aria-busy', 'true');
    expect(b).toHaveTextContent('הרץ');
  });

  it('Button: click handler fires unless disabled', () => {
    const fn = vi.fn();
    const { rerender } = render(<Button onClick={fn}>לחץ</Button>);
    fireEvent.click(screen.getByRole('button'));
    expect(fn).toHaveBeenCalledTimes(1);
    rerender(<Button onClick={fn} disabled>לחץ</Button>);
    fireEvent.click(screen.getByRole('button'));
    expect(fn).toHaveBeenCalledTimes(1);
  });

  it('ProgressRing exposes the value to assistive tech and as text', () => {
    render(<ProgressRing value={62} />);
    expect(screen.getByRole('progressbar')).toHaveAttribute('aria-valuenow', '62');
    expect(screen.getByText('62%')).toBeInTheDocument();
  });

  it('ProgressRing clamps out-of-range values', () => {
    render(<ProgressRing value={140} />);
    expect(screen.getByRole('progressbar')).toHaveAttribute('aria-valuenow', '100');
  });

  it('Stepper marks exactly one current step', () => {
    const { container } = render(<Stepper current={4} />);
    expect(container.querySelectorAll('li')).toHaveLength(10);
    expect(container.querySelectorAll('[aria-current="step"]')).toHaveLength(1);
    expect(screen.getByRole('list', { name: 'שלב 4 מתוך 10 בשיעור' })).toBeInTheDocument();
  });

  it('QuizOption shows the explanation only once an answer is revealed', () => {
    const { rerender } = render(<QuizOption letter="א" explanation="כי כך">תשובה</QuizOption>);
    expect(screen.queryByText('כי כך')).toBeNull();
    rerender(<QuizOption letter="א" state="wrong" explanation="כי כך">תשובה</QuizOption>);
    expect(screen.getByText('כי כך')).toBeInTheDocument();
    expect(screen.getByText('תשובה שגויה')).toBeInTheDocument();
  });

  it('Callout always has a title in words', () => {
    render(<Callout kind="trap">זהירות</Callout>);
    expect(screen.getByText('מלכודת נפוצה')).toBeInTheDocument();
  });

  it('LessonCard: a locked lesson is not a link and says why', () => {
    render(<LessonCard title="שיעור" domain="storage" level={2} minutes={10} status="locked" lockedReason="קודם מודול 5" to="/lesson/x" />);
    expect(screen.queryByRole('link')).toBeNull();
    expect(screen.getByText('קודם מודול 5')).toBeInTheDocument();
  });

  it('LessonCard links through the provided router link', () => {
    render(
      <LinkProvider render={({ to, ...rest }) => <a data-router="1" href={`/app${to}`} {...rest} />}>
        <LessonCard title="שיעור" domain="storage" level={2} minutes={10} to="/lesson/x" />
      </LinkProvider>,
    );
    expect(screen.getByRole('link')).toHaveAttribute('href', '/app/lesson/x');
  });

  it('Iso wraps Latin runs in <bdi>', () => {
    const { container } = render(<Iso>הטבלה Delta Lake מהירה</Iso>);
    expect(container.querySelector('bdi')?.textContent).toBe('Delta Lake');
  });
});
