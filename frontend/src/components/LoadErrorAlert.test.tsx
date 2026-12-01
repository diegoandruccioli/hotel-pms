import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { axe } from 'vitest-axe';
import { mockAxiosErrorWithDetail } from '../test-utils';
import { LoadErrorAlert } from './LoadErrorAlert';

// One stable `t`: a new function on every render would be seen as a change by any hook that depends on it.
const i18nMock = vi.hoisted(() => ({ t: (key: string) => key }));
vi.mock('react-i18next', () => ({
  useTranslation: () => ({ t: i18nMock.t, i18n: { language: 'en' } }),
  initReactI18next: { type: '3rdParty', init: vi.fn() },
}));

describe('LoadErrorAlert', () => {
  it('shows the title, the connection hint for a generic error, and a retry button', () => {
    const onRetry = vi.fn();
    render(<LoadErrorAlert title="We couldn't load the rooms" error={new Error('boom')} onRetry={onRetry} />);
    expect(screen.getByRole('alert')).toHaveTextContent("We couldn't load the rooms");
    expect(screen.getByText('load_retry_hint')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'try_again' }));
    expect(onRetry).toHaveBeenCalledTimes(1);
  });

  it('shows the backend detail instead of the hint when the server gave one', () => {
    render(<LoadErrorAlert title="Title" error={mockAxiosErrorWithDetail('Servizio non raggiungibile', 503)} onRetry={vi.fn()} />);
    expect(screen.getByText('Servizio non raggiungibile')).toBeInTheDocument();
    expect(screen.queryByText('load_retry_hint')).not.toBeInTheDocument();
  });

  it('has no accessibility violations, also when compact', async () => {
    const { container } = render(<LoadErrorAlert compact title="Title" error={null} onRetry={vi.fn()} />);
    expect(await axe(container)).toHaveNoViolations();
  });
});
