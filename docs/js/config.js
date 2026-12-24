// Fill in the two values below after deploying (see SETUP.md). Both are public identifiers, not secrets.
export const CONFIG = {
  API_URL: 'https://script.google.com/macros/s/AKfycbyszjeZYGeCeNYj5J25aZL1M-lnztee3nM9sJCLSF82IxzPk6kOEB76s6u-DVIUtZJc/exec',     // Apps Script web app URL, ends with /exec
  CLIENT_ID: '546391675159-1eoksgjd9qn0l5g8dokbahj9v1cqg0ap.apps.googleusercontent.com',   // Google OAuth web client ID, ends with .apps.googleusercontent.com
  PROJECT_NAME: 'Shyam Residency',
};

/** Both values are needed before anyone can sign in. */
export const isConfigured = () => !!(CONFIG.API_URL && CONFIG.CLIENT_ID);
