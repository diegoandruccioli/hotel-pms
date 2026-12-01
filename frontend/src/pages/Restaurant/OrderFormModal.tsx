import { useFormatters } from '../../hooks';
import { useState, useCallback, memo, useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { M3Dialog } from '../../components/m3';
import { M3EmptyState } from '../../components/m3';
import { M3Button } from '../../components/m3';
import { M3Select } from '../../components/m3';
import { M3LoadingState } from '../../components/m3';
import { MaterialIcon } from '../../components/MaterialIcon';
import { fbService } from '../../services';
import { stayService } from '../../services';
import { useToastStore } from '../../store';
import { useDiscardGuard } from '../../hooks/useDiscardGuard';
import { useRetryableLoad } from '../../hooks/useRetryableLoad';
import { LoadErrorAlert } from '../../components/LoadErrorAlert';
import { getErrorMessage } from '../../utils';
import type { MenuItemResponse } from '../../types';
import type { StayResponse } from '../../types';

const ACTIVE_STAYS_PAGE_SIZE = 500;

const NO_STAYS: StayResponse[] = [];
const NO_MENU_ITEMS: MenuItemResponse[] = [];
const loadMenuItems = () => fbService.getMenuItems();
const loadActiveStays = () =>
  stayService
    .getAllStays(0, ACTIVE_STAYS_PAGE_SIZE)
    .then((page) => page.content.filter((s) => s.status === 'CHECKED_IN'));

interface Props {
  onClose: () => void;
  onCreated: () => void;
}

interface MenuItemRowProps {
  item: MenuItemResponse;
  quantity: number;
  onDecrement: (itemId: string) => void;
  onIncrement: (itemId: string) => void;
  formatCurrency: (val: number) => string;
  t: (key: string) => string;
}

const MenuItemRow = memo(
  ({ item, quantity, onDecrement, onIncrement, formatCurrency, t }: MenuItemRowProps) => {
    const handleDecrement = useCallback(() => onDecrement(item.id), [onDecrement, item.id]);
    const handleIncrement = useCallback(() => onIncrement(item.id), [onIncrement, item.id]);

    return (
      <li className="flex items-center justify-between rounded-shape-xs bg-surface-container px-4 py-2">
        <div className="flex-1 min-w-0">
          <span className="block text-sm font-medium font-body text-on-surface">{item.name}</span>
          <span className="block text-xs font-body text-on-surface-variant">
            {formatCurrency(item.price)}
          </span>
        </div>
        <div
          className="flex items-center gap-3 ml-4"
          role="group"
          aria-label={`${item.name} ${t('quantity')}`}
        >
          <button
            type="button"
            onClick={handleDecrement}
            disabled={quantity === 0}
            aria-label={`${t('decrease_quantity')} ${item.name}`}
            className="size-11 sm:pointer-fine:size-10 flex items-center justify-center rounded-full text-primary hover:bg-primary/10 disabled:opacity-40 disabled:cursor-not-allowed focus:outline-hidden focus:ring-2 focus:ring-primary focus:ring-offset-1 transition-colors"
          >
            <MaterialIcon name="remove" size={18} aria-hidden="true" />
          </button>
          <span
            className="w-6 text-center text-sm font-body font-medium text-on-surface tabular-nums"
            aria-live="polite"
          >
            {quantity}
          </span>
          <button
            type="button"
            onClick={handleIncrement}
            aria-label={`${t('increase_quantity')} ${item.name}`}
            className="size-11 sm:pointer-fine:size-10 flex items-center justify-center rounded-full text-primary hover:bg-primary/10 focus:outline-hidden focus:ring-2 focus:ring-primary focus:ring-offset-1 transition-colors"
          >
            <MaterialIcon name="add" size={18} aria-hidden="true" />
          </button>
        </div>
      </li>
    );
  },
);

MenuItemRow.displayName = 'MenuItemRow';

export const OrderFormModal = memo(({ onClose, onCreated }: Props) => {
  const { t } = useTranslation('common');
  const addToast = useToastStore((s) => s.addToast);

  const [stayId, setStayId] = useState('');
  const {
    data: activeStays, loading: staysLoading, error: staysError, retry: retryStays,
  } = useRetryableLoad(loadActiveStays, NO_STAYS);
  const {
    data: menuItems, loading: loadingMenu, error: menuError, retry: retryMenu,
  } = useRetryableLoad(loadMenuItems, NO_MENU_ITEMS);
  const [quantities, setQuantities] = useState<Record<string, number>>({});
  const [loading, setLoading] = useState(false);
  const [stayIdError, setStayIdError] = useState('');

  const hasOrderStarted = stayId !== '' || Object.keys(quantities).length > 0;
  const { requestClose, discardDialog } = useDiscardGuard(hasOrderStarted && !loading, t('unsaved_subject_order'), onClose);

  const { formatCurrency } = useFormatters();

  const handleStayIdChange = useCallback((e: React.ChangeEvent<HTMLSelectElement>) => {
    setStayId(e.target.value);
    setStayIdError('');
  }, []);

  const stayOptions = useMemo(() => activeStays.map((stay) => ({
    value: stay.id,
    label: `${stay.roomNumber}${stay.guestDisplayName ? ` — ${stay.guestDisplayName}` : ''}`,
  })), [activeStays]);

  const handleDecrement = useCallback((itemId: string) => {
    setQuantities((prev) => {
      const current = prev[itemId] ?? 0;
      const next = Math.max(0, current - 1);
      if (next === 0) {
        const updated = { ...prev };
        delete updated[itemId];
        return updated;
      }
      return { ...prev, [itemId]: next };
    });
  }, []);

  const handleIncrement = useCallback((itemId: string) => {
    setQuantities((prev) => ({ ...prev, [itemId]: (prev[itemId] ?? 0) + 1 }));
  }, []);

  const total = useMemo(
    () =>
      menuItems.reduce((sum, item) => {
        const qty = quantities[item.id] ?? 0;
        return sum + qty * item.price;
      }, 0),
    [menuItems, quantities],
  );

  const handleSubmit = useCallback(
    async (e: React.FormEvent) => {
      e.preventDefault();
      const trimmedStayId = stayId.trim();
      if (!trimmedStayId) {
        setStayIdError(t('err_room_required'));
        return;
      }
      const items = Object.entries(quantities)
        .filter(([, qty]) => qty > 0)
        .map(([menuItemId, quantity]) => ({ menuItemId, quantity }));
      if (items.length === 0) {
        addToast(t('no_items_selected'), 'error');
        return;
      }
      setLoading(true);
      try {
        await fbService.createOrder({ stayId: trimmedStayId, items });
        addToast(t('order_created_success'), 'success');
        onCreated();
        onClose();
      } catch (err: unknown) {
        addToast(getErrorMessage(err, t('order_creation_failed')), 'error');
      } finally {
        setLoading(false);
      }
    },
    [stayId, quantities, t, addToast, onCreated, onClose],
  );

  return (
    <>
    <M3Dialog
      open
      title={t('order_form_title')}
      titleId="order-form-modal-title"
      onClose={requestClose}
    >
      <form onSubmit={handleSubmit} className="space-y-5" noValidate>
        <div>
          {staysLoading ? (
            <>
              <p className="block text-sm font-medium text-on-surface mb-1">{t('room_label')}</p>
              <p className="text-sm text-on-surface-variant" role="status">{t('loading_rooms')}</p>
            </>
          ) : staysError !== null ? (
            <LoadErrorAlert title={t('order_stays_load_title')} error={staysError} onRetry={retryStays} />
          ) : activeStays.length === 0 ? (
            <>
              <p className="block text-sm font-medium text-on-surface mb-1">{t('room_label')}</p>
              <p className="text-sm text-error" role="alert">{t('no_active_stays')}</p>
            </>
          ) : (
            <M3Select
              label={t('room_label')}
              required
              options={stayOptions}
              placeholder={t('placeholder_room')}
              value={stayId}
              onChange={handleStayIdChange}
              errorText={stayIdError || undefined}
            />
          )}
        </div>

        <div>
          <p className="text-sm font-medium font-body text-on-surface mb-3" id="menu-items-label">
            {t('select_menu_items')}
          </p>

          {loadingMenu ? (
            <M3LoadingState label={t('loading')} plain className="h-auto py-6" />
          ) : menuError !== null ? (
            <LoadErrorAlert title={t('order_menu_load_title')} error={menuError} onRetry={retryMenu} />
          ) : menuItems.length === 0 ? (
            <M3EmptyState icon="restaurant_menu" title={t('no_menu_available')} className="py-6" />
          ) : (
            <ul aria-labelledby="menu-items-label" className="space-y-2">
              {menuItems.map((item) => (
                <MenuItemRow
                  key={item.id}
                  item={item}
                  quantity={quantities[item.id] ?? 0}
                  onDecrement={handleDecrement}
                  onIncrement={handleIncrement}
                  formatCurrency={formatCurrency}
                  t={t}
                />
              ))}
            </ul>
          )}
        </div>

        {total > 0 && (
          <div className="rounded-shape-sm bg-secondary-container px-4 py-3 text-sm font-body">
            <span className="text-on-secondary-container font-medium">
              {t('order_total_preview')}: {formatCurrency(total)}
            </span>
          </div>
        )}

        <div className="flex justify-end gap-3 pt-2">
          <M3Button type="button" variant="outlined" onClick={requestClose} disabled={loading}>
            {t('cancel')}
          </M3Button>
          <M3Button
            type="submit"
            loading={loading}
            disabled={staysError !== null || menuError !== null}
            icon="restaurant_menu"
          >
            {t('create_order')}
          </M3Button>
        </div>
      </form>
    </M3Dialog>
    {discardDialog}
    </>
  );
});

OrderFormModal.displayName = 'OrderFormModal';
