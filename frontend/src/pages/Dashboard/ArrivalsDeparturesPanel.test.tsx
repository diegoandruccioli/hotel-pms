import { describe, it, expect, vi, beforeEach } from 'vitest';
import { screen, fireEvent, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { axe } from 'vitest-axe';
import { renderWithQuery } from '../../test-utils';
import { ArrivalsDeparturesPanel } from './ArrivalsDeparturesPanel';
import { reservationService, stayService } from '../../services';

// One stable `t` for every render: a new function each time would re-run anything that depends on it.
const i18nMock = vi.hoisted(() => ({ t: (key: string) => key }));
vi.mock('react-i18next', () => ({
  useTranslation: () => ({ t: i18nMock.t, i18n: { language: 'en' } }),
  initReactI18next: { type: '3rdParty', init: vi.fn() },
}));

vi.mock('../../services/reservationService', () => ({
  reservationService: { searchReservations: vi.fn() },
}));
vi.mock('../../services/stayService', () => ({
  stayService: { searchStays: vi.fn(), checkOutStay: vi.fn() },
}));
vi.mock('../../store/toastStore', () => ({
  useToastStore: (sel: (s: { addToast: () => void }) => unknown) => sel({ addToast: vi.fn() }),
}));

const EMPTY_PAGE = { content: [], totalPages: 0, totalElements: 0 };
const ARRIVAL = {
  id: 'r1', guestId: 'g1', guestFullName: 'Jane Doe', checkInDate: '2026-06-14', checkOutDate: '2026-06-16',
  status: 'CONFIRMED', expectedGuests: 1, lineItems: [{ id: 'li1', roomId: 'room1' }], active: true, version: 1,
};

const renderPanel = () => renderWithQuery(<MemoryRouter><ArrivalsDeparturesPanel /></MemoryRouter>);
const openDepartures = () => fireEvent.click(screen.getByRole('radio', { name: /dashboard_tab_departures/ }));

describe('ArrivalsDeparturesPanel', () => {
  beforeEach(() => {
    vi.resetAllMocks();
    vi.mocked(reservationService.searchReservations).mockResolvedValue(EMPTY_PAGE as never);
    vi.mocked(stayService.searchStays).mockResolvedValue(EMPTY_PAGE as never);
  });

  it('still says there are no arrivals or departures when the lists loaded and are empty', async () => {
    renderPanel();
    expect(await screen.findByText('dashboard_no_arrivals_today')).toBeInTheDocument();
    openDepartures();
    expect(await screen.findByText('dashboard_no_departures_today')).toBeInTheDocument();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('says the arrivals could not be loaded, instead of saying there are none, and retries', async () => {
    vi.mocked(reservationService.searchReservations).mockRejectedValueOnce(new Error('boom'));
    renderPanel();

    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('dashboard_arrivals_load_title');
    expect(screen.queryByText('dashboard_no_arrivals_today')).not.toBeInTheDocument();

    vi.mocked(reservationService.searchReservations).mockResolvedValue({ ...EMPTY_PAGE, content: [ARRIVAL] } as never);
    fireEvent.click(within(alert).getByRole('button', { name: 'try_again' }));

    expect(await screen.findByText('Jane Doe')).toBeInTheDocument();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('says the departures could not be loaded on that tab only, and keeps the arrivals tab clean', async () => {
    vi.mocked(stayService.searchStays).mockRejectedValue(new Error('boom'));
    renderPanel();
    expect(await screen.findByText('dashboard_no_arrivals_today')).toBeInTheDocument();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();

    openDepartures();

    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('dashboard_departures_load_title');
    expect(screen.queryByText('dashboard_no_departures_today')).not.toBeInTheDocument();
  });

  it('has no accessibility violations in the load failure state', async () => {
    vi.mocked(reservationService.searchReservations).mockRejectedValue(new Error('boom'));
    const { container } = renderPanel();
    await screen.findByRole('alert');
    expect(await axe(container)).toHaveNoViolations();
  });
});
