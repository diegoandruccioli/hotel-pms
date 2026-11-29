import { createElement, Fragment, type ReactNode } from 'react';
import { render, screen, waitFor, fireEvent, within } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { renderGuarded } from '../../test-utils/renderGuarded';
/* eslint-disable react-perf/jsx-no-new-array-as-prop */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { axe } from 'vitest-axe';
import { CheckInForm } from './CheckInForm';
import { stayService } from '../../services';
import { guestService } from '../../services';
import { reservationService } from '../../services';
import userEvent from '@testing-library/user-event';
import type { StayResponse } from '../../types';
import type { GuestResponseDTO } from '../../types';
import type { ReservationResponse } from '../../types';

const ITALIA_STATO = { codice: '100000100', descrizione: 'ITALIA' };
const FRANCIA_STATO = { codice: '200000100', descrizione: 'FRANCIA' };
const FIANO_COMUNE = { codice: '412058036', descrizione: 'FIANO ROMANO', provincia: 'RM' };
const PASOR_TIPDOC = { codice: 'PASOR', descrizione: 'PASSAPORTO ORDINARIO' };

vi.mock('focus-trap-react', () => ({
  default: ({ children }: { children: ReactNode }) => createElement(Fragment, null, children),
}));

vi.mock('react-i18next', () => ({
  useTranslation: () => ({
    t: (key: string, opts?: Record<string, unknown>) => {
      if (opts && typeof opts === 'object') {
        return Object.entries(opts).reduce(
          (s, [k, v]) => s.replace(`{{${k}}}`, String(v)),
          key
        );
      }
      return key;
    },
    i18n: { language: 'en' },
  }),
  initReactI18next: { type: '3rdParty', init: vi.fn() },
}));

vi.mock('../../services/stayService');
vi.mock('../../services/guestService');
vi.mock('../../services/reservationService');
const mockAddToast = vi.hoisted(() => vi.fn());
vi.mock('../../store/toastStore', () => ({
  useToastStore: (sel: unknown) =>
    (sel as (s: { addToast: () => void }) => unknown)({ addToast: mockAddToast }),
}));

const mockStayResponse = (overrides: Partial<StayResponse> = {}): StayResponse => ({
  id: 'stay1',
  reservationId: 'res123',
  guestId: 'g1',
  roomId: 'r1',
  status: 'CHECKED_IN',
  alloggiatiSent: false,
  alloggiatiSendFailed: false,
  createdAt: '2026-01-01T00:00:00',
  updatedAt: '2026-01-01T00:00:00',
  invoiceCreationFailed: false,
  checkoutEmailFailed: false,
  ...overrides,
});

const baseReservation: ReservationResponse = {
  id: 'res123',
  guestId: 'g1',
  checkInDate: '2999-06-01',
  checkOutDate: '2999-06-04',
  status: 'CONFIRMED',
  expectedGuests: 1,
  lineItems: [{ id: 'li1', roomId: 'r1', price: 90, active: true, createdAt: '', updatedAt: '' }],
  active: true,
  createdAt: '2026-01-01T00:00:00',
  updatedAt: '2026-01-01T00:00:00',
  confirmationEmailFailed: false,
};

describe('CheckInForm', () => {
  beforeEach(() => {
    vi.resetAllMocks();
    vi.mocked(reservationService.getReservationById).mockResolvedValue(baseReservation);
    // Lookup tables return empty arrays (non-blocking; form still renders)
    vi.mocked(stayService.getLookupStati).mockResolvedValue([]);
    vi.mocked(stayService.getLookupTipdoc).mockResolvedValue([]);
    vi.mocked(stayService.getLastCompletedStayForGuest).mockResolvedValue(null);
    vi.mocked(stayService.getCityTaxConfigurationStatus).mockResolvedValue({ configured: true });
  });

  const renderComponent = (expectedGuests = 1) =>
    render(
      <MemoryRouter
        initialEntries={[{
          pathname: '/stays/checkin/res123',
          state: { guestId: 'g1', roomId: 'r1', expectedGuests },
        }]}
      >
        <Routes>
          <Route path="/stays/checkin/:reservationId" element={<CheckInForm />} />
        </Routes>
      </MemoryRouter>
    );

  it('renders correctly with initial expected guests', async () => {
    renderComponent(2);
    await waitFor(() => expect(screen.getByText('checkin_title')).toBeInTheDocument());
    expect(screen.getAllByText('guest_number')).toHaveLength(2);
  });

  it('tells the country and document lists could not be loaded, blocks the check-in and retries', async () => {
    vi.mocked(stayService.getLookupStati).mockRejectedValueOnce(new Error('boom'));
    const { container } = renderComponent(1);

    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('lookups_load_title');
    expect(screen.getByRole('button', { name: 'btn_complete_checkin' })).toBeDisabled();

    vi.mocked(stayService.getLookupTipdoc).mockResolvedValue([{ codice: 'PASOR', descrizione: 'PASSAPORTO ORDINARIO' }]);
    fireEvent.click(within(alert).getByRole('button', { name: 'try_again' }));

    await waitFor(() => expect(screen.queryByText('lookups_load_title')).not.toBeInTheDocument());
    expect(screen.getByRole('button', { name: 'btn_complete_checkin' })).toBeEnabled();
    const docType = container.querySelector('select[name="documentType"]') as HTMLSelectElement;
    expect(within(docType).getByText(/PASOR/)).toBeInTheDocument();
  });

  it('shows the pre-flight city-tax banner when the tourist tax is not configured', async () => {
    vi.mocked(stayService.getCityTaxConfigurationStatus).mockResolvedValue({
      configured: false, reason: 'CATEGORY_NOT_RECORDED',
    });
    renderComponent(1);
    expect(await screen.findByText('city_tax_preflight_title')).toBeInTheDocument();
    expect(screen.getByText('city_tax_preflight_reason_category_not_recorded')).toBeInTheDocument();
  });

  it('shows no pre-flight banner when the hotel has declared the tax not applicable', async () => {
    vi.mocked(stayService.getCityTaxConfigurationStatus).mockResolvedValue({ configured: true, reason: null });
    renderComponent(1);
    await waitFor(() => expect(screen.getByText('checkin_title')).toBeInTheDocument());
    expect(screen.queryByText('city_tax_preflight_title')).not.toBeInTheDocument();
  });

  it('adds and removes guest cards dynamically', async () => {
    renderComponent(1);
    await waitFor(() => expect(screen.getByText('checkin_title')).toBeInTheDocument());
    const user = userEvent.setup();

    expect(screen.getAllByText('guest_number')).toHaveLength(1);

    await user.click(screen.getByRole('button', { name: 'btn_add_guest' }));
    expect(screen.getAllByText('guest_number')).toHaveLength(2);

    const removeBtns = screen.getAllByRole('button', { name: 'btn_remove' });
    expect(removeBtns).toHaveLength(2);
    await user.click(removeBtns[1]);
    expect(screen.getAllByText('guest_number')).toHaveLength(1);
  });

  describe('unsaved changes guard', () => {
    const renderGuardedForm = async () => {
      const view = renderGuarded(<CheckInForm />, undefined, { guestId: 'g1', roomId: 'r1', expectedGuests: 1 });
      await waitFor(() => expect(screen.getByText('checkin_title')).toBeInTheDocument());
      return view;
    };

    it('lets the user leave a form they did not touch', async () => {
      const { router } = await renderGuardedForm();
      fireEvent.click(screen.getByText('leave page'));
      expect(router.state.location.pathname).toBe('/elsewhere');
    });

    it('asks before leaving after typing a guest detail, naming the check-in', async () => {
      const { router } = await renderGuardedForm();
      fireEvent.change(screen.getByLabelText('label_first_name'), { target: { value: 'Mario' } });
      fireEvent.click(screen.getByText('leave page'));

      expect(router.state.location.pathname).toBe('/page');
      expect(screen.getByText('common:unsaved_subject_check_in')).toBeInTheDocument();
    });

    it('asks after adding a guest card', async () => {
      const { router } = await renderGuardedForm();
      fireEvent.click(screen.getByRole('button', { name: 'btn_add_guest' }));
      fireEvent.click(screen.getByText('leave page'));
      expect(router.state.location.pathname).toBe('/page');
    });
  });

  describe('deep-link / refresh without location.state', () => {
    // 2026-08-24 follow-up (REPORT.md §6 #5): roomId/guestId/expectedGuests used to come
    // ONLY from React Router location.state (set by Reservations.tsx's handleCheckIn) — a
    // direct navigation, bookmark, or page refresh lost them entirely. Now falls back to
    // fetching the reservation itself.
    const mockReservation = (overrides: Partial<ReservationResponse> = {}): ReservationResponse => ({
      ...baseReservation,
      checkInDate: '2026-06-01',
      checkOutDate: '2026-06-02',
      ...overrides,
    });

    const renderWithoutState = () =>
      render(
        <MemoryRouter initialEntries={['/stays/checkin/res123']}>
          <Routes>
            <Route path="/stays/checkin/:reservationId" element={<CheckInForm />} />
          </Routes>
        </MemoryRouter>
      );

    it('fetches the reservation and renders the form once resolved', async () => {
      vi.mocked(reservationService.getReservationById).mockResolvedValue(mockReservation());

      renderWithoutState();

      expect(reservationService.getReservationById).toHaveBeenCalledWith('res123');
      await waitFor(() => expect(screen.getByText('checkin_title')).toBeInTheDocument());
      expect(screen.getAllByText('guest_number')).toHaveLength(1);
      expect(screen.queryByText('err_missing_context')).not.toBeInTheDocument();
    });

    it('shows err_missing_context when the reservation fetch fails and the form is submitted', async () => {
      vi.mocked(reservationService.getReservationById).mockRejectedValue(new Error('not found'));
      const { container } = renderWithoutState();

      await waitFor(() => expect(screen.getByText('checkin_title')).toBeInTheDocument());
      fireEvent.submit(container.querySelector('form')!);

      await waitFor(() => expect(screen.getByText('err_missing_context')).toBeInTheDocument());
      expect(stayService.createStay).not.toHaveBeenCalled();
    });
  });

  it('should have no accessibility violations', async () => {
    const { container } = renderComponent(1);
    await waitFor(() => expect(screen.getByText('checkin_title')).toBeInTheDocument());
    const results = await axe(container);
    expect(results).toHaveNoViolations();
  });

  it('blocks submit when no primary guest is set', async () => {
    vi.mocked(stayService.createStay).mockResolvedValue(mockStayResponse());
    const { container } = renderComponent(1);
    await waitFor(() => expect(screen.getByText('checkin_title')).toBeInTheDocument());
    const user = userEvent.setup({ delay: null });

    // Uncheck the primary guest checkbox (first guest is primary by default)
    const primaryCheckbox = screen.getByRole('checkbox', { name: 'label_primary_guest' });
    await user.click(primaryCheckbox);

    // Use fireEvent.submit to bypass HTML5 required validation and test custom logic
    fireEvent.submit(container.querySelector('form')!);

    await waitFor(() => {
      expect(screen.getByText('err_primary_guest_required')).toBeInTheDocument();
    });
    expect(stayService.createStay).not.toHaveBeenCalled();
  });

  it('blocks submit and shows validation error when stato nascita is not selected', async () => {
    vi.mocked(stayService.createStay).mockResolvedValue(mockStayResponse());
    const { container } = renderComponent(1);
    await waitFor(() => expect(screen.getByText('checkin_title')).toBeInTheDocument());

    // Primary guest is set, but _statoDiNascita is empty — Alloggiati validation must block
    fireEvent.submit(container.querySelector('form')!);

    await waitFor(() => {
      expect(screen.getByText('err_stato_nascita_required')).toBeInTheDocument();
    });
    expect(stayService.createStay).not.toHaveBeenCalled();
  });

  describe('Alloggiati validation and full submit flow', () => {
    async function selectStato(label: string, statoLabel: string) {
      const combo = screen.getByLabelText(new RegExp(`^${label}`), { selector: 'input' });
      fireEvent.change(combo, { target: { value: statoLabel.slice(0, 3) } });
      const option = await screen.findByRole('option', { name: new RegExp(statoLabel) });
      fireEvent.mouseDown(option);
    }

    async function selectComune(label: string) {
      const combo = screen.getByLabelText(new RegExp(`^${label}`), { selector: 'input' });
      fireEvent.change(combo, { target: { value: 'FIA' } });
      const option = await screen.findByRole('option', { name: /FIANO ROMANO/ });
      fireEvent.mouseDown(option);
    }

    it('blocks submit when Italian-born but comune di nascita is not selected', async () => {
      vi.mocked(stayService.getLookupStati).mockResolvedValue([ITALIA_STATO]);
      vi.mocked(stayService.createStay).mockResolvedValue(mockStayResponse());
      const { container } = renderComponent(1);
      await waitFor(() => expect(screen.getByText('checkin_title')).toBeInTheDocument());

      await selectStato('label_stato_nascita', 'ITALIA');

      fireEvent.submit(container.querySelector('form')!);

      await waitFor(() => {
        expect(screen.getByText('err_comune_nascita_required')).toBeInTheDocument();
      });
      expect(stayService.createStay).not.toHaveBeenCalled();
    });

    it('blocks submit when a document is required but stato rilascio is not selected', async () => {
      vi.mocked(stayService.getLookupStati).mockResolvedValue([FRANCIA_STATO]);
      vi.mocked(stayService.createStay).mockResolvedValue(mockStayResponse());
      const { container } = renderComponent(1);
      await waitFor(() => expect(screen.getByText('checkin_title')).toBeInTheDocument());

      // Non-Italian birth — no comune di nascita required, clears that check.
      await selectStato('label_stato_nascita', 'FRANCIA');

      fireEvent.submit(container.querySelector('form')!);

      await waitFor(() => {
        expect(screen.getByText('err_stato_rilascio_required')).toBeInTheDocument();
      });
      expect(stayService.createStay).not.toHaveBeenCalled();
    });

    it('blocks submit when document was issued in Italy but comune rilascio is not selected', async () => {
      vi.mocked(stayService.getLookupStati).mockResolvedValue([FRANCIA_STATO, ITALIA_STATO]);
      vi.mocked(stayService.createStay).mockResolvedValue(mockStayResponse());
      const { container } = renderComponent(1);
      await waitFor(() => expect(screen.getByText('checkin_title')).toBeInTheDocument());

      await selectStato('label_stato_nascita', 'FRANCIA');
      await selectStato('label_stato_rilascio_doc', 'ITALIA');

      fireEvent.submit(container.querySelector('form')!);

      await waitFor(() => {
        expect(screen.getByText('err_comune_rilascio_required')).toBeInTheDocument();
      });
      expect(stayService.createStay).not.toHaveBeenCalled();
    });

    /** Renders the form with the given router state and fills every required Alloggiati field. */
    const fillRequiredFieldsAndSubmit = async (state: Record<string, unknown>) => {
      vi.mocked(stayService.getLookupStati).mockResolvedValue([ITALIA_STATO, FRANCIA_STATO]);
      vi.mocked(stayService.getLookupTipdoc).mockResolvedValue([PASOR_TIPDOC]);
      vi.mocked(stayService.searchLookupComuni).mockResolvedValue([FIANO_COMUNE]);

      render(
        <MemoryRouter initialEntries={[{ pathname: '/stays/checkin/res123', state }]}>
          <Routes>
            <Route path="/stays/checkin/:reservationId" element={<CheckInForm />} />
            <Route path="/stays" element={<div>stays_page</div>} />
            <Route path="/reservations/groups/:id" element={<div>group_page</div>} />
          </Routes>
        </MemoryRouter>,
      );
      await waitFor(() => expect(screen.getByText('checkin_title')).toBeInTheDocument());

      fireEvent.change(screen.getByLabelText('label_first_name'), { target: { value: 'Mario' } });
      fireEvent.change(screen.getByLabelText('label_last_name'), { target: { value: 'Rossi' } });
      fireEvent.change(screen.getByLabelText(/^label_gender/, { selector: 'select' }), { target: { value: '1' } });
      fireEvent.change(screen.getByLabelText('label_date_of_birth'), { target: { value: '1990-01-01' } });
      await selectStato('label_citizenship', 'ITALIA');
      await selectStato('label_stato_nascita', 'ITALIA');
      await selectComune('label_comune_nascita');
      fireEvent.change(screen.getByLabelText(/^label_doc_type/, { selector: 'select' }), { target: { value: 'PASOR' } });
      fireEvent.change(screen.getByLabelText('label_doc_number'), { target: { value: 'AB123456' } });
      await selectStato('label_stato_rilascio_doc', 'ITALIA');
      await selectComune('label_comune_rilascio_doc');

      fireEvent.submit(document.querySelector('form')!);
    };

    it('submits successfully once all required Alloggiati fields are filled, then navigates to /stays', async () => {
      // cityTaxWarning on the response exercises the post-checkin warning toast
      // (Parte 5.3) as part of this same full-flow test, rather than duplicating
      // the whole fill sequence in a second test just to reach the same call.
      vi.mocked(stayService.createStay).mockResolvedValue(mockStayResponse({ cityTaxWarning: 'NO_RATE_FOR_DATE' }));

      await fillRequiredFieldsAndSubmit({ guestId: 'g1', roomId: 'r1', expectedGuests: 1 });

      await waitFor(() => {
        expect(stayService.createStay).toHaveBeenCalledWith(expect.objectContaining({
          reservationId: 'res123',
          guestId: 'g1',
          roomId: 'r1',
          status: 'CHECKED_IN',
          guests: [expect.objectContaining({
            firstName: 'Mario',
            lastName: 'Rossi',
            placeOfBirth: FIANO_COMUNE.codice,
            documentType: 'PASOR',
            documentNumber: 'AB123456',
            documentPlaceOfIssue: FIANO_COMUNE.codice,
            isPrimaryGuest: true,
          })],
        }));
      });
      await waitFor(() => expect(screen.getByText('stays_page')).toBeInTheDocument());
      expect(mockAddToast).toHaveBeenCalledWith('city_tax_post_checkin_warning_no_rate_for_date', 'info');
    }, 15000); // multi-field form fill + several async lookups — tight under --coverage instrumentation overhead

    it('returns to the page named by returnTo (a group) instead of /stays after a successful check-in', async () => {
      vi.mocked(stayService.createStay).mockResolvedValue(mockStayResponse());

      await fillRequiredFieldsAndSubmit({
        guestId: 'g1', roomId: 'r1', expectedGuests: 1, returnTo: '/reservations/groups/grp1',
      });

      await waitFor(() => expect(screen.getByText('group_page')).toBeInTheDocument());
      expect(screen.queryByText('stays_page')).not.toBeInTheDocument();
    }, 15000);

    it('shows the API error detail when the check-in request fails', async () => {
      vi.mocked(stayService.getLookupStati).mockResolvedValue([FRANCIA_STATO]);
      vi.mocked(stayService.createStay).mockRejectedValue({
        response: { data: { detail: 'ROOM_ALREADY_OCCUPIED' } },
      });
      const { container } = renderComponent(1);
      await waitFor(() => expect(screen.getByText('checkin_title')).toBeInTheDocument());

      // Switch the primary guest to FAMILIARE so no document is required, simplifying the path to submit.
      fireEvent.change(screen.getByLabelText(/^label_guest_type/, { selector: 'select' }), { target: { value: 'FAMILIARE' } });
      fireEvent.change(screen.getByLabelText('label_first_name'), { target: { value: 'Mario' } });
      fireEvent.change(screen.getByLabelText('label_last_name'), { target: { value: 'Rossi' } });
      fireEvent.change(screen.getByLabelText(/^label_gender/, { selector: 'select' }), { target: { value: '1' } });
      fireEvent.change(screen.getByLabelText('label_date_of_birth'), { target: { value: '1990-01-01' } });
      await selectStato('label_citizenship', 'FRANCIA');
      await selectStato('label_stato_nascita', 'FRANCIA');

      fireEvent.submit(container.querySelector('form')!);

      await waitFor(() => {
        expect(screen.getByText('ROOM_ALREADY_OCCUPIED')).toBeInTheDocument();
      });
    });
  });

  describe('strict submit and checklist', () => {
    // The mocked translator returns bare keys, so these assert on keys, not interpolated values.
    async function selectStato(label: string, statoLabel: string) {
      const combo = screen.getByLabelText(new RegExp(`^${label}`), { selector: 'input' });
      fireEvent.change(combo, { target: { value: statoLabel.slice(0, 3) } });
      fireEvent.mouseDown(await screen.findByRole('option', { name: new RegExp(statoLabel) }));
    }

    it('blocks submit with the required-fields error once the place data is filled', async () => {
      vi.mocked(stayService.getLookupStati).mockResolvedValue([FRANCIA_STATO]);
      const { container } = renderComponent(1);
      await waitFor(() => expect(screen.getByText('checkin_title')).toBeInTheDocument());

      fireEvent.change(screen.getByLabelText(/^label_guest_type/, { selector: 'select' }), { target: { value: 'FAMILIARE' } });
      fireEvent.change(screen.getByLabelText('label_date_of_birth'), { target: { value: '1990-01-01' } });
      await selectStato('label_stato_nascita', 'FRANCIA');
      fireEvent.submit(container.querySelector('form')!);

      expect(await screen.findByText('err_guest_fields_required')).toBeInTheDocument();
      expect(stayService.createStay).not.toHaveBeenCalled();
    });

    it('shows the checklist and flips the guest to complete once every field is filled', async () => {
      vi.mocked(stayService.getLookupStati).mockResolvedValue([FRANCIA_STATO]);
      renderComponent(1);
      await waitFor(() => expect(screen.getByText('checklist_title', { selector: 'h2' })).toBeInTheDocument());

      // header chip + checklist detail
      expect(screen.getAllByText('checklist_status_missing')).toHaveLength(2);
      expect(screen.getByText('checklist_progress')).toBeInTheDocument();

      fireEvent.change(screen.getByLabelText(/^label_guest_type/, { selector: 'select' }), { target: { value: 'FAMILIARE' } });
      fireEvent.change(screen.getByLabelText('label_first_name'), { target: { value: 'Mario' } });
      fireEvent.change(screen.getByLabelText('label_last_name'), { target: { value: 'Rossi' } });
      fireEvent.change(screen.getByLabelText(/^label_gender/, { selector: 'select' }), { target: { value: '1' } });
      fireEvent.change(screen.getByLabelText('label_date_of_birth'), { target: { value: '1990-01-01' } });
      await selectStato('label_citizenship', 'FRANCIA');
      await selectStato('label_stato_nascita', 'FRANCIA');

      await waitFor(() => expect(screen.getAllByText('checklist_status_complete')).toHaveLength(2));
      expect(screen.queryByText('checklist_status_missing')).not.toBeInTheDocument();
    });

    it('shows the reservation dates in the header subtitle', async () => {
      renderComponent(1);
      expect(await screen.findByText('checkin_subtitle')).toBeInTheDocument();
    });

    it('reports the tourist tax as configured once the check resolves', async () => {
      renderComponent(1);
      expect(await screen.findByText('checklist_city_tax_configured')).toBeInTheDocument();
    });

    it('prefills the document expiry from the profile and blocks submit when it has passed', async () => {
      vi.mocked(stayService.getLookupTipdoc).mockResolvedValue([{ codice: 'CARTE', descrizione: 'CARTA' }]);
      vi.mocked(guestService.getGuestById).mockResolvedValue({
        id: 'g1', firstName: 'Anna', lastName: 'Bianchi', createdAt: '', updatedAt: '', active: true,
        identityDocuments: [{
          id: 'd', documentType: 'NATIONAL_ID', documentNumber: 'CA1', issueDate: '1990-01-01',
          expiryDate: '2000-01-01', createdAt: '', updatedAt: '', active: true,
        }],
      } as GuestResponseDTO);
      renderComponent(1);

      await waitFor(() => expect(screen.getByLabelText('label_doc_expiry')).toHaveValue('2000-01-01'));
      expect(await screen.findByText('checklist_doc_expired')).toBeInTheDocument();
    });
  });

  describe('multi-guest Alloggiati fields (BUG-3 regression — live QA, 2026-09)', () => {
    // Live QA flagged "comune di nascita never appears for a Membro Gruppo guest" —
    // reading the source showed the render condition (GuestFieldSection.tsx,
    // `isItalianBorn = guest._statoDiNascita === CODICE_ITALIA`) is identical for
    // every guest index and traveller type, so this exercises the ONE thing that
    // actually differs for a non-first guest: a real typed-and-clicked selection
    // (not just a prop set directly), addressed at index 1 specifically, the same
    // way a second/third check-in guest is filled in the real form.
    async function selectStatoAt(index: number, label: string, statoLabel: string) {
      const combo = screen.getAllByLabelText(new RegExp(`^${label}`), { selector: 'input' })[index];
      fireEvent.change(combo, { target: { value: statoLabel.slice(0, 3) } });
      const option = await screen.findByRole('option', { name: new RegExp(statoLabel) });
      fireEvent.mouseDown(option);
    }

    it('shows comune di nascita for a second guest set to Membro Gruppo after a real stato-nascita selection', async () => {
      vi.mocked(stayService.getLookupStati).mockResolvedValue([ITALIA_STATO]);
      renderComponent(1);
      await waitFor(() => expect(screen.getByText('checkin_title')).toBeInTheDocument());
      const user = userEvent.setup();

      await user.click(screen.getByRole('button', { name: 'btn_add_guest' }));
      expect(screen.getAllByText('guest_number')).toHaveLength(2);

      const travellerTypeSelects = screen.getAllByLabelText(/^label_guest_type/, { selector: 'select' });
      fireEvent.change(travellerTypeSelects[1], { target: { value: 'MEMBRO_GRUPPO' } });

      // Membro Gruppo suppresses the whole document block (correct, by design —
      // TYPES_WITHOUT_DOC), but citizenship/birth fields are unaffected by it.
      await selectStatoAt(1, 'label_stato_nascita', 'ITALIA');

      // Guest 1 (index 0) never had its own stato di nascita touched, so exactly
      // one comune-nascita field should exist — confirms the field tracks the
      // guest that was actually edited, not every guest indiscriminately, and
      // that it isn't suppressed by Membro Gruppo (only the document block is).
      expect(await screen.findAllByLabelText(/^label_comune_nascita/)).toHaveLength(1);
    });
  });

  describe('prefill from guest profile', () => {
    const mockProfile = (overrides: Partial<GuestResponseDTO> = {}): GuestResponseDTO => ({
      id: 'g1', firstName: 'Anna', lastName: 'Bianchi', email: 'anna@test.com',
      createdAt: '2026-01-01T00:00:00', updatedAt: '2026-01-01T00:00:00', active: true,
      identityDocuments: [{
        id: 'doc1', documentType: 'PASSPORT', documentNumber: 'X123', issueDate: '2020-01-01',
        expiryDate: '2030-01-01', createdAt: '2020-01-01T00:00:00', updatedAt: '2020-01-01T00:00:00', active: true,
      }],
      ...overrides,
    });

    it('pre-fills name and document from the guest profile when no prior stay exists', async () => {
      vi.mocked(stayService.getLastCompletedStayForGuest).mockResolvedValue(null);
      vi.mocked(guestService.getGuestById).mockResolvedValue(mockProfile());
      renderComponent(1);

      await waitFor(() => {
        expect(screen.getByText('prefill_banner_profile')).toBeInTheDocument();
      });
      expect(screen.getByLabelText('label_first_name')).toHaveValue('Anna');
      expect(screen.getByLabelText('label_last_name')).toHaveValue('Bianchi');
    });

    it('pre-fills the Alloggiati document type from a national ID in the guest profile', async () => {
      vi.mocked(stayService.getLookupTipdoc).mockResolvedValue([
        { codice: 'CARTE', descrizione: "CARTA D'IDENTITA'" },
      ]);
      vi.mocked(stayService.getLastCompletedStayForGuest).mockResolvedValue(null);
      vi.mocked(guestService.getGuestById).mockResolvedValue(mockProfile({
        identityDocuments: [{
          id: 'doc2', documentType: 'NATIONAL_ID', documentNumber: 'CA00001', issueDate: '2020-01-01',
          expiryDate: '2030-01-01', createdAt: '2020-01-01T00:00:00', updatedAt: '2020-01-01T00:00:00', active: true,
        }],
      }));
      renderComponent(1);

      await waitFor(() => {
        expect(screen.getByLabelText(/^label_doc_type/, { selector: 'select' })).toHaveValue('CARTE');
      });
    });

    it('does not show a prefill banner when the profile lookup fails and there is no prior stay', async () => {
      vi.mocked(stayService.getLastCompletedStayForGuest).mockResolvedValue(null);
      vi.mocked(guestService.getGuestById).mockRejectedValue(new Error('not found'));
      renderComponent(1);

      await waitFor(() => expect(screen.getByText('checkin_title')).toBeInTheDocument());
      expect(screen.queryByText('prefill_banner_profile')).not.toBeInTheDocument();
      expect(screen.queryByText('prefill_banner_stay')).not.toBeInTheDocument();
    });
  });
});
