/**
 * Which printer a label goes to. The choice is saved per computer (config.json, Admin › Settings ›
 * Labels & printer); until one is chosen, Windows' default printer is used.
 */

/**
 * Print options for the printer: the chosen one, or (none chosen) no deviceName, which makes
 * Electron print on the system's default printer. null when this computer has no printer at all.
 * A chosen printer is kept even if Windows no longer lists it: printing then fails with a message
 * rather than silently printing somewhere else.
 */
export function printerFor(
  saved: string | null,
  installedPrinters: number,
): { deviceName?: string } | null {
  if (saved) return { deviceName: saved };
  return installedPrinters > 0 ? {} : null;
}
