import { useTranslation } from 'react-i18next';
import { getErrorMessage } from '../utils';
import { Alert } from './Alert';

interface LoadErrorAlertProps {
  /** What could not be read, e.g. "We couldn't load the available rooms". */
  title: string;
  /** What the loader rejected with: the server's own message is shown when it sent one. */
  error: unknown;
  onRetry: () => void;
  compact?: boolean;
  className?: string;
}

/**
 * Inline notice for data a form needs that could not be loaded: says what is missing, why when the
 * server told, and offers "Try again". Used instead of an empty list or select that would read as
 * "there are none".
 */
export const LoadErrorAlert = ({ title, error, onRetry, compact, className }: LoadErrorAlertProps) => {
  const { t } = useTranslation('common');
  return (
    <Alert
      tone="error"
      compact={compact}
      title={title}
      retryLabel={t('try_again')}
      onRetry={onRetry}
      className={className}
    >
      {getErrorMessage(error, t('load_retry_hint'))}
    </Alert>
  );
};
