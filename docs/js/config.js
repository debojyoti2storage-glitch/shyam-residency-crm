// Fill in the two values below after deploying (see SETUP.md). Both are public identifiers, not secrets.
export const CONFIG = {
  API_URL: '',     // Apps Script web app URL, ends with /exec
  CLIENT_ID: '',   // Google OAuth web client ID, ends with .apps.googleusercontent.com
  PROJECT_NAME: 'Shyam Residency',
};

/** Demo mode: no API_URL configured yet, or ?demo=1 in the address. */
export function demoMode() {
  if (!CONFIG.API_URL) return true;
  if (typeof location === 'undefined') return false;
  return new URLSearchParams(location.search).get('demo') === '1';
}
