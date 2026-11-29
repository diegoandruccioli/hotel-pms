import { useRetryableLoad } from '../../hooks/useRetryableLoad';
import { stayService } from '../../services';
import type { AlloggiatiStato, AlloggiatiTipdoc } from '../../types';

interface StayLookups {
  stati: AlloggiatiStato[];
  tipdoc: AlloggiatiTipdoc[];
}

const NO_LOOKUPS: StayLookups = { stati: [], tipdoc: [] };

const loadLookups = (): Promise<StayLookups> =>
  Promise.all([stayService.getLookupStati(), stayService.getLookupTipdoc()])
    .then(([stati, tipdoc]) => ({ stati, tipdoc }));

/**
 * Alloggiati country and document-type tables for the check-in forms. Without them the document
 * type is a required select with nothing to pick, so a failed read is reported, not swallowed.
 */
export function useStayLookups() {
  const { data, loading, error, retry } = useRetryableLoad(loadLookups, NO_LOOKUPS);
  return { stati: data.stati, tipdoc: data.tipdoc, loading, error, retry };
}
