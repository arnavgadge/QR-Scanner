import { ExportPanel } from '../../features/admin';
import { useI18n } from '../../hooks/useI18n';

/** Settings › Data › Export: the button and its result, nothing else. */
export default function ExportSettings() {
  const { t } = useI18n();
  return (
    <section aria-labelledby="page-title" className="space-y-4">
      <h1 id="page-title" className="text-2xl font-bold">
        {t('nav.adminExport')}
      </h1>
      <ExportPanel />
    </section>
  );
}
