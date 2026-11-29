import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor, within } from '@testing-library/react';
import { axe } from 'vitest-axe';
import { OrderFormModal } from './OrderFormModal';
import { fbService } from '../../services';
import { stayService } from '../../services';
import { useToastStore } from '../../store';
import { mockAxiosErrorWithDetail } from '../../test-utils';

vi.mock('react-i18next', () => ({
  useTranslation: () => ({ t: (key: string) => key, i18n: { language: 'en' } }),
  initReactI18next: { type: '3rdParty', init: vi.fn() },
}));

vi.mock('../../services/fbService', () => ({
  fbService: { getMenuItems: vi.fn(), createOrder: vi.fn() },
}));

vi.mock('../../services/stayService', () => ({
  stayService: { getAllStays: vi.fn() },
}));

vi.mock('../../store/toastStore', () => ({
  useToastStore: vi.fn(),
}));

vi.mock('focus-trap-react', () => ({
  default: ({ children }: { children: React.ReactNode }) => <>{children}</>,
}));

const MENU_ITEMS = [
  { id: 'item-uuid-1', name: 'Espresso', price: 2.5, category: 'Bar', description: null, available: true },
  { id: 'item-uuid-2', name: 'Cappuccino', price: 3.0, category: 'Bar', description: null, available: true },
];

const ACTIVE_STAY = {
  id: 'stay-uuid-1', reservationId: 'r1', guestId: 'g1', roomId: 'room1', status: 'CHECKED_IN' as const,
  createdAt: '2026-01-01', updatedAt: '2026-01-01', alloggiatiSent: false, alloggiatiSendFailed: false,
  roomNumber: '101', guestDisplayName: 'Rossi Mario',
};

describe('OrderFormModal', () => {
  const onClose = vi.fn();
  const onCreated = vi.fn();
  const mockAddToast = vi.fn();

  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(useToastStore).mockReturnValue(mockAddToast);
    vi.mocked(stayService.getAllStays).mockResolvedValue({ content: [ACTIVE_STAY] } as never);
  });

  it('should load and display menu items', async () => {
    vi.mocked(fbService.getMenuItems).mockResolvedValueOnce(MENU_ITEMS);
    render(<OrderFormModal onClose={onClose} onCreated={onCreated} />);

    await waitFor(() => {
      expect(screen.getByText('Espresso')).toBeInTheDocument();
      expect(screen.getByText('Cappuccino')).toBeInTheDocument();
    });
  });

  it('should show empty state when no menu items are available', async () => {
    vi.mocked(fbService.getMenuItems).mockResolvedValueOnce([]);
    render(<OrderFormModal onClose={onClose} onCreated={onCreated} />);

    await waitFor(() => {
      expect(screen.getByText('no_menu_available')).toBeInTheDocument();
    });
  });

  it('tells the menu could not be loaded, instead of saying it is empty, blocks the order and retries', async () => {
    vi.mocked(fbService.getMenuItems).mockRejectedValueOnce(new Error('boom'));
    render(<OrderFormModal onClose={onClose} onCreated={onCreated} />);

    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('order_menu_load_title');
    expect(screen.queryByText('no_menu_available')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'create_order' })).toBeDisabled();

    vi.mocked(fbService.getMenuItems).mockResolvedValue(MENU_ITEMS);
    fireEvent.click(within(alert).getByRole('button', { name: 'try_again' }));

    expect(await screen.findByText('Espresso')).toBeInTheDocument();
    expect(screen.queryByText('order_menu_load_title')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'create_order' })).toBeEnabled();
  });

  it('tells the active stays could not be loaded, instead of saying there are none, and retries', async () => {
    vi.mocked(fbService.getMenuItems).mockResolvedValue(MENU_ITEMS);
    vi.mocked(stayService.getAllStays).mockRejectedValueOnce(new Error('boom'));
    render(<OrderFormModal onClose={onClose} onCreated={onCreated} />);

    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('order_stays_load_title');
    expect(screen.queryByText('no_active_stays')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'create_order' })).toBeDisabled();

    vi.mocked(stayService.getAllStays).mockResolvedValue({ content: [ACTIVE_STAY] } as never);
    fireEvent.click(within(alert).getByRole('button', { name: 'try_again' }));

    expect(await screen.findByLabelText(/room_label/)).toBeInTheDocument();
    expect(screen.queryByText('order_stays_load_title')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'create_order' })).toBeEnabled();
  });

  it('has no accessibility violations in the load failure states', async () => {
    vi.mocked(fbService.getMenuItems).mockRejectedValue(new Error('boom'));
    vi.mocked(stayService.getAllStays).mockRejectedValue(new Error('boom'));
    const { baseElement } = render(<OrderFormModal onClose={onClose} onCreated={onCreated} />);
    await waitFor(() => expect(screen.getAllByRole('alert')).toHaveLength(2));
    expect(await axe(baseElement)).toHaveNoViolations();
  });

  describe('unsaved changes guard', () => {
    it('closes at once when nothing was chosen', async () => {
      vi.mocked(fbService.getMenuItems).mockResolvedValueOnce(MENU_ITEMS);
      render(<OrderFormModal onClose={onClose} onCreated={onCreated} />);
      await waitFor(() => expect(screen.getByText('Espresso')).toBeInTheDocument());
      fireEvent.keyDown(document, { key: 'Escape' });
      expect(onClose).toHaveBeenCalledOnce();
    });

    it('asks before closing once an item was added, naming the order', async () => {
      vi.mocked(fbService.getMenuItems).mockResolvedValueOnce(MENU_ITEMS);
      render(<OrderFormModal onClose={onClose} onCreated={onCreated} />);
      await waitFor(() => expect(screen.getByText('Espresso')).toBeInTheDocument());
      fireEvent.click(screen.getByRole('button', { name: 'increase_quantity Espresso' }));
      fireEvent.click(screen.getByRole('button', { name: 'cancel' }));

      expect(onClose).not.toHaveBeenCalled();
      expect(screen.getByText('unsaved_subject_order')).toBeInTheDocument();
      fireEvent.click(screen.getByRole('button', { name: 'unsaved_leave' }));
      expect(onClose).toHaveBeenCalledOnce();
    });

    it('asks once a room was chosen', async () => {
      vi.mocked(fbService.getMenuItems).mockResolvedValueOnce(MENU_ITEMS);
      render(<OrderFormModal onClose={onClose} onCreated={onCreated} />);
      await waitFor(() => expect(screen.getByText('Espresso')).toBeInTheDocument());
      fireEvent.change(screen.getByLabelText(/room_label/i), { target: { value: 'stay-uuid-1' } });
      fireEvent.keyDown(document, { key: 'Escape' });
      expect(onClose).not.toHaveBeenCalled();
    });

    it('does not ask when the quantity is taken back to zero', async () => {
      vi.mocked(fbService.getMenuItems).mockResolvedValueOnce(MENU_ITEMS);
      render(<OrderFormModal onClose={onClose} onCreated={onCreated} />);
      await waitFor(() => expect(screen.getByText('Espresso')).toBeInTheDocument());
      fireEvent.click(screen.getByRole('button', { name: 'increase_quantity Espresso' }));
      fireEvent.click(screen.getByRole('button', { name: 'decrease_quantity Espresso' }));
      fireEvent.keyDown(document, { key: 'Escape' });
      expect(onClose).toHaveBeenCalledOnce();
    });
  });

  it('should call createOrder with correct payload on valid submit', async () => {
    vi.mocked(fbService.getMenuItems).mockResolvedValueOnce(MENU_ITEMS);
    vi.mocked(fbService.createOrder).mockResolvedValueOnce({} as never);
    render(<OrderFormModal onClose={onClose} onCreated={onCreated} />);

    await waitFor(() => expect(screen.getByText('Espresso')).toBeInTheDocument());

    fireEvent.change(screen.getByLabelText(/room_label/i), {
      target: { value: 'stay-uuid-1' },
    });

    fireEvent.click(
      screen.getByRole('button', { name: 'increase_quantity Espresso' }),
    );

    fireEvent.click(screen.getByRole('button', { name: /create_order/ }));

    await waitFor(() => {
      expect(fbService.createOrder).toHaveBeenCalledWith({
        stayId: 'stay-uuid-1',
        items: [{ menuItemId: 'item-uuid-1', quantity: 1 }],
      });
    });
    expect(onCreated).toHaveBeenCalled();
    expect(onClose).toHaveBeenCalled();
  });

  it('should show error toast when no items are selected', async () => {
    vi.mocked(fbService.getMenuItems).mockResolvedValueOnce(MENU_ITEMS);
    render(<OrderFormModal onClose={onClose} onCreated={onCreated} />);

    await waitFor(() => expect(screen.getByText('Espresso')).toBeInTheDocument());

    fireEvent.change(screen.getByLabelText(/room_label/i), {
      target: { value: 'stay-uuid-1' },
    });

    fireEvent.click(screen.getByRole('button', { name: /create_order/ }));

    await waitFor(() => {
      expect(mockAddToast).toHaveBeenCalledWith('no_items_selected', 'error');
    });
    expect(fbService.createOrder).not.toHaveBeenCalled();
  });

  it('should show validation error when no room is selected', async () => {
    vi.mocked(fbService.getMenuItems).mockResolvedValueOnce(MENU_ITEMS);
    render(<OrderFormModal onClose={onClose} onCreated={onCreated} />);

    await waitFor(() => expect(screen.getByText('Espresso')).toBeInTheDocument());

    fireEvent.click(
      screen.getByRole('button', { name: 'increase_quantity Espresso' }),
    );

    fireEvent.click(screen.getByRole('button', { name: /create_order/ }));

    await waitFor(() => {
      expect(screen.getByText('err_room_required')).toBeInTheDocument();
    });
    expect(fbService.createOrder).not.toHaveBeenCalled();
  });

  it('should show empty state when no rooms are currently occupied', async () => {
    vi.mocked(fbService.getMenuItems).mockResolvedValueOnce(MENU_ITEMS);
    vi.mocked(stayService.getAllStays).mockResolvedValue({ content: [] } as never);
    render(<OrderFormModal onClose={onClose} onCreated={onCreated} />);

    await waitFor(() => expect(screen.getByText('no_active_stays')).toBeInTheDocument());
  });

  it('should show error toast when createOrder fails', async () => {
    vi.mocked(fbService.getMenuItems).mockResolvedValueOnce(MENU_ITEMS);
    vi.mocked(fbService.createOrder).mockRejectedValueOnce(new Error('Network error'));
    render(<OrderFormModal onClose={onClose} onCreated={onCreated} />);

    await waitFor(() => expect(screen.getByText('Espresso')).toBeInTheDocument());

    fireEvent.change(screen.getByLabelText(/room_label/i), {
      target: { value: 'stay-uuid-1' },
    });

    fireEvent.click(
      screen.getByRole('button', { name: 'increase_quantity Espresso' }),
    );

    fireEvent.click(screen.getByRole('button', { name: /create_order/ }));

    await waitFor(() => {
      expect(mockAddToast).toHaveBeenCalledWith('order_creation_failed', 'error');
    });
  });

  it('should show the backend detail instead of the generic fallback when createOrder fails', async () => {
    vi.mocked(fbService.getMenuItems).mockResolvedValueOnce(MENU_ITEMS);
    vi.mocked(fbService.createOrder).mockRejectedValueOnce(
      mockAxiosErrorWithDetail('MENU_ITEM_NOT_AVAILABLE', 409),
    );
    render(<OrderFormModal onClose={onClose} onCreated={onCreated} />);

    await waitFor(() => expect(screen.getByText('Espresso')).toBeInTheDocument());

    fireEvent.change(screen.getByLabelText(/room_label/i), {
      target: { value: 'stay-uuid-1' },
    });

    fireEvent.click(
      screen.getByRole('button', { name: 'increase_quantity Espresso' }),
    );

    fireEvent.click(screen.getByRole('button', { name: /create_order/ }));

    await waitFor(() => {
      expect(mockAddToast).toHaveBeenCalledWith('MENU_ITEM_NOT_AVAILABLE', 'error');
    });
  });

  it('should call onClose when cancel button is clicked', async () => {
    vi.mocked(fbService.getMenuItems).mockResolvedValueOnce([]);
    render(<OrderFormModal onClose={onClose} onCreated={onCreated} />);

    await waitFor(() => expect(screen.getByText('no_menu_available')).toBeInTheDocument());

    fireEvent.click(screen.getByRole('button', { name: /cancel/ }));

    expect(onClose).toHaveBeenCalled();
  });

  it('should have no accessibility violations', async () => {
    vi.mocked(fbService.getMenuItems).mockResolvedValueOnce([]);
    const { container } = render(
      <OrderFormModal onClose={onClose} onCreated={onCreated} />,
    );
    await waitFor(() => expect(screen.getByText('no_menu_available')).toBeInTheDocument());
    const results = await axe(container);
    expect(results).toHaveNoViolations();
  });
});
