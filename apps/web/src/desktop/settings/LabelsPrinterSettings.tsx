import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { Button } from '../../components/ui/Button';
import { codeTypeKey } from '../../features/companies/codeTypeLabel';
import { PrintableLabel } from '../../features/printing/PrintableLabel';
import { useI18n } from '../../hooks/useI18n';
import { msg, type Text } from '../../i18n';
import {
  generateLabelCode,
  PrintError,
  printLabel,
  type GeneratedCode,
  type LabelData,
} from '../../services/printing';
import type { Company } from '../../types';
import { logError } from '../../utils/log';
import { desktopBridge } from '../bridge';
import { desktopCall } from '../call';
import { testLabel } from './testLabel';

/** THIS computer's label printer (saved on this computer; each station chooses its own). */
function PrinterChoice() {
  const { t, text } = useI18n();
  const [printers, setPrinters] = useState<string[]>([]);
  const [printer, setPrinter] = useState('');
  const [message, setMessage] = useState<{ ok: boolean; text: Text } | null>(null);
  useEffect(() => {
    const bridge = desktopBridge();
    if (!bridge) return;
    void bridge.listPrinters().then(setPrinters);
    void bridge.getPrinter().then((p) => setPrinter(p ?? ''));
  }, []);
  const choose = async (name: string) => {
    setPrinter(name);
    const r = await desktopBridge()!.setPrinter(name);
    setMessage(
      r.ok
        ? { ok: true, text: msg('settings.printerSaved') }
        : { ok: false, text: r.error.msg ?? msg('errors.generic') },
    );
  };
  return (
    <div>
      <label htmlFor="label-printer" className="block text-sm font-semibold">
        {t('settings.printer')}
      </label>
      <select
        id="label-printer"
        data-testid="printer-select"
        value={printer}
        onChange={(e) => void choose(e.target.value)}
        className="mt-1 min-h-14 w-full max-w-xl rounded-md border border-line bg-surface px-3 text-lg"
      >
        <option value="">{t('labels.windowsDefault')}</option>
        {printers.map((p) => (
          <option key={p} value={p}>
            {p}
          </option>
        ))}
      </select>
      <p className="mt-1 text-sm text-ink-muted">{t('labels.printerHelp')}</p>
      {message && (
        <p
          role={message.ok ? 'status' : 'alert'}
          className={
            message.ok ? 'mt-1 font-semibold text-success' : 'mt-1 font-semibold text-danger'
          }
        >
          {text(message.text)}
        </p>
      )}
    </div>
  );
}

/** Each company's label size, and a test print on this computer's printer. */
function SizesAndTestPrint() {
  const { t, text } = useI18n();
  const [companies, setCompanies] = useState<Company[]>([]);
  const [companyId, setCompanyId] = useState('');
  const [job, setJob] = useState<{ label: LabelData; code: GeneratedCode } | null>(null);
  const [message, setMessage] = useState<{ ok: boolean; text: Text } | null>(null);
  useEffect(() => {
    void desktopCall('companies.all', {})
      .then((all) => {
        const active = all.filter((c) => c.active);
        setCompanies(active);
        setCompanyId((id) => id || (active[0]?.id ?? ''));
      })
      .catch(() => undefined);
  }, []);
  const company = useMemo(() => companies.find((c) => c.id === companyId), [companies, companyId]);

  // Prints once the print copy of the label is rendered.
  useEffect(() => {
    if (!job) return;
    void printLabel(job.label)
      .then(() => setMessage({ ok: true, text: msg('labels.testSent') }))
      .catch((e) => {
        logError('Test print failed', e);
        const noPrinter = e instanceof PrintError && e.code === 'no-printer';
        setMessage({ ok: false, text: msg(noPrinter ? 'print.noPrinter' : 'print.failed') });
      })
      .finally(() => setJob(null));
  }, [job]);

  const testPrint = () => {
    setMessage(null);
    const label = company ? testLabel(company, new Date()) : null;
    if (!label) return setMessage({ ok: false, text: msg('codeType.notConfiguredLong') });
    setJob({ label, code: generateLabelCode(label) });
  };

  return (
    <div className="space-y-4">
      <table className="w-full max-w-xl text-left">
        <thead>
          <tr className="border-b border-line text-sm text-ink-muted">
            <th className="py-2">{t('common.company')}</th>
            <th className="py-2">{t('labels.code')}</th>
            <th className="py-2">{t('labels.size')}</th>
          </tr>
        </thead>
        <tbody>
          {companies.map((c) => (
            <tr key={c.id} className="border-b border-line">
              <td className="py-2 font-semibold">{c.name}</td>
              <td className="py-2">{c.codeType ? t(codeTypeKey(c.codeType)) : '—'}</td>
              <td className="py-2">
                {c.labelSize ? `${c.labelSize.widthMm} × ${c.labelSize.heightMm} mm` : '70 × 35 mm'}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      <p className="text-sm text-ink-muted">
        {t('labels.sizeHelp')}{' '}
        <Link to="/settings/companies" className="underline">
          {t('settings.companies')}
        </Link>
      </p>
      <div className="flex max-w-xl flex-wrap items-end gap-3">
        <div className="min-w-48 flex-1">
          <label htmlFor="test-company" className="block text-sm font-semibold">
            {t('common.company')}
          </label>
          <select
            id="test-company"
            value={companyId}
            onChange={(e) => setCompanyId(e.target.value)}
            className="mt-1 min-h-14 w-full rounded-md border border-line bg-surface px-3 text-lg"
          >
            {companies.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
        </div>
        <Button
          onClick={testPrint}
          disabled={!company || !!job}
          className="min-h-14"
          data-testid="test-print"
        >
          {t('labels.testPrint')}
        </Button>
      </div>
      {message && (
        <p
          role={message.ok ? 'status' : 'alert'}
          className={message.ok ? 'font-semibold text-success' : 'font-semibold text-danger'}
        >
          {text(message.text)}
        </p>
      )}
      {job && <PrintableLabel label={job.label} code={job.code} />}
    </div>
  );
}

/** Settings › Labels & printer. */
export default function LabelsPrinterSettings() {
  const { t } = useI18n();
  return (
    <section aria-labelledby="page-title" className="space-y-8">
      <h1 id="page-title" className="text-2xl font-bold sm:text-3xl">
        {t('settings.labels')}
      </h1>
      <PrinterChoice />
      <SizesAndTestPrint />
    </section>
  );
}
