/** Desktop: the company last used on this computer (localStorage belongs to this computer). */
export const LAST_COMPANY_KEY = 'vicimus.lastCompanyId';

/**
 * The company to select: the current one if it still exists, else the one last used on this
 * computer if it is still active, else the first.
 */
export function pickCompany(
  companies: readonly { id: string }[],
  current: string,
  remembered: string | null,
): string {
  if (companies.some((c) => c.id === current)) return current;
  if (remembered && companies.some((c) => c.id === remembered)) return remembered;
  return companies[0]?.id ?? '';
}

type KeyValueStore = Pick<Storage, 'getItem' | 'setItem'>;

const storage = (): KeyValueStore | null => {
  try {
    return typeof localStorage === 'undefined' ? null : localStorage;
  } catch {
    return null;
  }
};

export function readLastCompany(store: KeyValueStore | null = storage()): string | null {
  try {
    return store?.getItem(LAST_COMPANY_KEY) ?? null;
  } catch {
    return null;
  }
}

export function rememberCompany(id: string, store: KeyValueStore | null = storage()): void {
  try {
    if (id) store?.setItem(LAST_COMPANY_KEY, id);
  } catch {
    // Not remembering is harmless.
  }
}
