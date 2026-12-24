// Fill in the two values below after deploying (see SETUP.md). Both are public identifiers, not secrets.
export const CONFIG = {
  API_URL: '',     // Apps Script web app URL, ends with /exec
  CLIENT_ID: '',   // Google OAuth web client ID, ends with .apps.googleusercontent.com
  PROJECT_NAME: 'Shyam Residency',
};

/** Both values are needed before anyone can sign in. */
export const isConfigured = () => !!(CONFIG.API_URL && CONFIG.CLIENT_ID);
