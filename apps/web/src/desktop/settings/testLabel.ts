import { buildLabelData, type LabelData } from '../../services/printing';
import type { Company } from '../../types';

/** A sample label for a company (nothing is registered or logged). */
export function testLabel(company: Company, now: Date): LabelData | null {
  const built = buildLabelData({
    result: 'new',
    serial: 'TEST0000000001',
    company,
    partNo: '',
    source: 'manual',
    scannedBy: 'test',
    scannedByName: '',
    scannedAt: now.toISOString(),
  });
  return built.ok ? built.label : null;
}
