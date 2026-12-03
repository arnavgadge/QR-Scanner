import { useI18n } from '../../hooks/useI18n';
import type { Company } from '../../types';
import { codeTypeKey } from './codeTypeLabel';

/** Desktop scan page: the active company and what its label prints ("Dana · Barcode"). */
export function CompanyBadge({ company }: { company: Company }) {
  const { t } = useI18n();
  const configured = company.codeType !== null;
  return (
    <span
      className={`inline-flex items-center gap-1 rounded-full px-3 py-1 text-sm font-semibold ${
        configured ? 'bg-info-soft text-info' : 'bg-danger-soft text-danger'
      }`}
      data-testid="company-badge"
    >
      {company.name}
      <span aria-hidden="true">·</span>
      {configured ? t(codeTypeKey(company.codeType!)) : t('companyCard.notSet')}
    </span>
  );
}
