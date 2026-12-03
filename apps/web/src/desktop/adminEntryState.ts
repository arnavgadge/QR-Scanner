/**
 * The "Admin" button (desktop):
 *   settings        an administrator is signed in
 *   create          no administrator yet, on the main computer: "Create admin password"
 *   create-on-main  no administrator yet, on a station: the password is created on the main computer
 *   login           an administrator exists (or the main computer can't be asked): admin password
 *   loading         still finding out
 */
export type AdminEntryState = 'loading' | 'settings' | 'create' | 'create-on-main' | 'login';

export function adminEntryState(input: {
  auth: 'loading' | 'signed-in' | 'signed-out';
  /** undefined: still asking; null: the main computer could not be asked. */
  hasAdmin: boolean | null | undefined;
  isMainComputer: boolean;
}): AdminEntryState {
  if (input.auth === 'loading') return 'loading';
  if (input.auth === 'signed-in') return 'settings';
  if (input.hasAdmin === undefined) return 'loading';
  if (input.hasAdmin === false) return input.isMainComputer ? 'create' : 'create-on-main';
  return 'login';
}
