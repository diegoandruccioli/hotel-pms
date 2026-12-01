import { render, screen, waitFor, fireEvent } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { axe } from 'vitest-axe';
import { CityTaxApplicabilitySection } from './CityTaxApplicabilitySection';
import { stayService } from '../../../services';
import { mockAxiosErrorWithDetail } from '../../../test-utils';

const stableT = (key: string) => key;
const stableI18n = { language: 'en' };
vi.mock('react-i18next', () => ({
  useTranslation: () => ({ t: stableT, i18n: stableI18n }),
  initReactI18next: { type: '3rdParty', init: vi.fn() },
}));

vi.mock('../../../services/stayService');
const mockAddToast = vi.fn();
vi.mock('../../../store/toastStore', () => ({
  useToastStore: (sel: unknown) =>
    (sel as (s: { addToast: () => void }) => unknown)({ addToast: mockAddToast }),
}));

const SELECT_LABEL = 'city_tax_applicability_label';

describe('CityTaxApplicabilitySection', () => {
  beforeEach(() => {
    vi.resetAllMocks();
    vi.mocked(stayService.getCityTaxApplicability).mockResolvedValue({ applicability: 'UNKNOWN' });
  });

  it('loads and shows the current applicability', async () => {
    vi.mocked(stayService.getCityTaxApplicability).mockResolvedValue({ applicability: 'NOT_APPLICABLE' });
    render(<CityTaxApplicabilitySection />);

    await waitFor(() => expect(screen.getByLabelText(SELECT_LABEL)).toHaveValue('NOT_APPLICABLE'));
  });

  it('shows a load error with a retry instead of an editable select when loading fails', async () => {
    vi.mocked(stayService.getCityTaxApplicability)
      .mockRejectedValueOnce(mockAxiosErrorWithDetail('INTERNAL_SERVER_ERROR', 500));
    vi.mocked(stayService.getCityTaxApplicability).mockResolvedValueOnce({ applicability: 'APPLICABLE' });
    render(<CityTaxApplicabilitySection />);

    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('city_tax_applicability_load_title');
    expect(screen.getByRole('heading', { level: 3, name: 'city_tax_applicability_load_title' })).toBeInTheDocument();
    expect(alert).toHaveTextContent('INTERNAL_SERVER_ERROR');
    expect(screen.queryByLabelText(SELECT_LABEL)).not.toBeInTheDocument();
    expect(mockAddToast).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole('button', { name: 'common:try_again' }));

    await waitFor(() => expect(screen.getByLabelText(SELECT_LABEL)).toHaveValue('APPLICABLE'));
    expect(stayService.getCityTaxApplicability).toHaveBeenCalledTimes(2);
  });

  it('saves a new applicability on change', async () => {
    vi.mocked(stayService.updateCityTaxApplicability).mockResolvedValue({ applicability: 'APPLICABLE' });
    render(<CityTaxApplicabilitySection />);
    await waitFor(() => expect(screen.getByLabelText(SELECT_LABEL)).toHaveValue('UNKNOWN'));

    fireEvent.change(screen.getByLabelText(SELECT_LABEL), { target: { value: 'APPLICABLE' } });

    await waitFor(() => expect(stayService.updateCityTaxApplicability)
      .toHaveBeenCalledWith({ applicability: 'APPLICABLE' }));
    expect(mockAddToast).toHaveBeenCalledWith('city_tax_applicability_saved', 'success');
  });

  it('reverts the selection and shows an error toast when saving fails', async () => {
    vi.mocked(stayService.updateCityTaxApplicability)
      .mockRejectedValue(mockAxiosErrorWithDetail('INTERNAL_SERVER_ERROR', 500));
    render(<CityTaxApplicabilitySection />);
    await waitFor(() => expect(screen.getByLabelText(SELECT_LABEL)).toHaveValue('UNKNOWN'));

    fireEvent.change(screen.getByLabelText(SELECT_LABEL), { target: { value: 'APPLICABLE' } });

    await waitFor(() => expect(mockAddToast).toHaveBeenCalledWith('INTERNAL_SERVER_ERROR', 'error'));
    expect(screen.getByLabelText(SELECT_LABEL)).toHaveValue('UNKNOWN');
  });

  it('passes axe accessibility check', async () => {
    const { container } = render(<CityTaxApplicabilitySection />);
    await waitFor(() => expect(screen.getByLabelText(SELECT_LABEL)).toHaveValue('UNKNOWN'));
    expect(await axe(container)).toHaveNoViolations();
  });
});
