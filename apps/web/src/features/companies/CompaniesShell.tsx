import { useCallback, useEffect, useMemo, useState } from 'react';
import { Outlet } from 'react-router-dom';
import { dataService } from '../../data';
import { errorText, toAppError } from '../../services/errors';
import { pickCompany, readLastCompany, rememberCompany } from './lastCompany';
import {
  CompaniesContext,
  type CompaniesContextValue,
  type CompaniesState,
} from './CompaniesContext';

import { msg } from '../../i18n/core';
/**
 * Route shell (mounted only for signed-in users) that loads active companies ONCE and shares
 * them, plus the selected company, with every page below it. One read, not one per component.
 */
export function CompaniesShell() {
  const [state, setState] = useState<CompaniesState>({ status: 'loading' });
  const [selectedId, setSelectedId] = useState('');

  const [attempt, setAttempt] = useState(0);
  const remember = dataService.capabilities.stationScanning;
  const select = useCallback(
    (id: string) => {
      setSelectedId(id);
      if (remember) rememberCompany(id);
    },
    [remember],
  );

  useEffect(() => {
    let cancelled = false;
    dataService
      .getActiveCompanies()
      .then((companies) => {
        if (cancelled) return;
        setState({ status: 'ready', companies });
        // Keep the current selection if it still exists; on the desktop app, otherwise the company
        // last used on this computer; otherwise the first company.
        setSelectedId((prev) => pickCompany(companies, prev, remember ? readLastCompany() : null));
      })
      .catch((e: unknown) => {
        if (cancelled) return;
        setState({
          status: 'error',
          message: errorText(toAppError(e, msg('companies.loadConfigFailed'))),
        });
      });
    return () => {
      cancelled = true;
    };
  }, [attempt, remember]);

  const reload = useCallback(() => {
    setState({ status: 'loading' });
    setAttempt((n) => n + 1);
  }, []);

  const value = useMemo<CompaniesContextValue>(
    () => ({
      ...state,
      selectedId,
      selected:
        state.status === 'ready' ? state.companies.find((c) => c.id === selectedId) : undefined,
      select,
      reload,
    }),
    [state, selectedId, select, reload],
  );

  return (
    <CompaniesContext value={value}>
      <Outlet />
    </CompaniesContext>
  );
}
