import { useState, useEffect, useCallback, useMemo, type ChangeEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { stayService } from '../../../services';
import type { CityTaxApplicability } from '../../../types';
import { M3Card } from '../../../components/m3';
import { M3LoadingState } from '../../../components/m3';
import { M3ErrorState } from '../../../components/m3';
import { M3Select } from '../../../components/m3';
import { useToastStore } from '../../../store';
import { getErrorMessage } from '../../../utils';

/** The tri-state that lets a hotel in a comune with no tourist tax silence the "not configured"
 * warnings for good (Parte 5.2), without that silence also hiding a hotel that simply forgot to
 * configure a real rate. */
export const CityTaxApplicabilitySection = () => {
  const { t } = useTranslation(['settings', 'common']);
  const addToast = useToastStore((s) => s.addToast);

  const [applicability, setApplicability] = useState<CityTaxApplicability | ''>('');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);

  const loadApplicability = useCallback(() => {
    setLoading(true);
    setLoadError(null);
    stayService.getCityTaxApplicability()
      .then((data) => setApplicability(data.applicability))
      .catch((err: unknown) => setLoadError(getErrorMessage(err, t('city_tax_err_loading_applicability'))))
      .finally(() => setLoading(false));
  }, [t]);

  useEffect(() => {
    loadApplicability();
  }, [loadApplicability]);

  const options = useMemo(() => [
    { value: 'UNKNOWN', label: t('city_tax_applicability_unknown') },
    { value: 'APPLICABLE', label: t('city_tax_applicability_applicable') },
    { value: 'NOT_APPLICABLE', label: t('city_tax_applicability_not_applicable') },
  ], [t]);

  const handleChange = useCallback(async (e: ChangeEvent<HTMLSelectElement>) => {
    const next = e.target.value as CityTaxApplicability;
    const previous = applicability;
    setApplicability(next);
    setSaving(true);
    try {
      await stayService.updateCityTaxApplicability({ applicability: next });
      addToast(t('city_tax_applicability_saved'), 'success');
    } catch (err: unknown) {
      setApplicability(previous);
      addToast(getErrorMessage(err, t('city_tax_err_save')), 'error');
    } finally {
      setSaving(false);
    }
  }, [applicability, addToast, t]);

  return (
    <M3Card variant="solid" className="p-6 space-y-4">
      <div>
        <h3 className="text-sm font-semibold text-on-surface">{t('city_tax_applicability_section_title')}</h3>
        <p className="text-xs text-on-surface-variant mt-0.5">{t('city_tax_applicability_section_desc')}</p>
      </div>

      {loading ? (
        <M3LoadingState label={t('common:loading')} plain className="h-16" />
      ) : loadError !== null ? (
        <M3ErrorState
          title={t('city_tax_applicability_load_title')}
          headingLevel={3}
          message={loadError}
          retryLabel={t('common:try_again')}
          onRetry={loadApplicability}
        />
      ) : (
        <M3Select
          label={t('city_tax_applicability_label')}
          options={options}
          value={applicability}
          onChange={handleChange}
          disabled={saving}
          className="max-w-sm"
        />
      )}
    </M3Card>
  );
};
