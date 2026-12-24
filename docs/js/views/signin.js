// Sign-in screen. params.error (an ApiError from bootstrap) explains why the user landed here.
import { CONFIG, isConfigured } from '../config.js';
import { renderButton, signOut, currentEmail, getToken, onChange } from '../auth.js';
import { h } from '../ui.js';
import { call } from '../api.js';

export function render(container, params = {}) {
  let alive = true;
  const message = h('div', { class: 'stack', role: 'alert' });
  const buttonBox = h('div');
  const card = h('section', { class: 'card stack signin' },
    h('h1', null, `${CONFIG.PROJECT_NAME} CRM`),
    h('p', { class: 'muted' }, 'Sign in with your Google account to continue.'),
    message,
    buttonBox,
    h('p', { class: 'small' }, h('a', { href: 'privacy.html' }, 'Privacy policy')));
  container.replaceChildren(card);

  const showButton = () => {
    buttonBox.replaceChildren();
    if (isConfigured()) renderButton(buttonBox);
    else {
      buttonBox.append(h('div', { class: 'stack' },
        h('button', { type: 'button', class: 'btn', disabled: true }, 'Sign in with Google'),
        h('p', { class: 'muted small' }, 'The login is not connected to Google yet.')));
    }
  };

  const showNotStaff = () => {
    const who = currentEmail();
    message.replaceChildren(
      h('p', null, h('strong', null, who || 'This Google account'), ' does not have access to this CRM.'),
      h('p', null, 'Ask the owner of the CRM sheet to add this email to the Staff tab or set it active, or use a different account.'),
      h('button', {
        type: 'button',
        class: 'btn',
        onclick: () => { signOut(); message.replaceChildren(h('p', null, 'Signed out. Choose another account below. If Google offers only the old one, pick "Use another account" in its window.')); showButton(); },
      }, 'Use a different account'));
    buttonBox.replaceChildren();
  };

  const showError = (err) => {
    if (err?.code === 'FORBIDDEN') showNotStaff();
    else {
      message.replaceChildren(err?.message ? h('p', null, err.message) : '');
      showButton();
    }
  };

  if (params.error || params.code) showError(params.error || params);
  else if (getToken()) {
    // Signed in but still here: ask the server why.
    message.replaceChildren(h('p', { class: 'muted' }, 'Checking your access...'));
    call('bootstrap', {}).then(
      () => { if (alive) { message.replaceChildren(h('p', null, 'You are signed in.'), h('a', { class: 'btn btn-primary', href: '#/' }, 'Open the CRM')); } },
      (err) => { if (alive) showError(err); });
  } else showButton();

  const unsubscribe = onChange((s) => {
    if (s.reason === 'signin') message.replaceChildren(h('p', { class: 'muted' }, 'Signed in. Loading...'));
  });
  return () => { alive = false; unsubscribe(); };
}
