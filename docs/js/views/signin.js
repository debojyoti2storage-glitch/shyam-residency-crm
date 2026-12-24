// Sign-in screen. params.error (an ApiError from bootstrap) explains why the user landed here.
import { CONFIG } from '../config.js';
import { renderButton, signOut, currentEmail, getToken, onChange } from '../auth.js';
import { h } from '../ui.js';
import { call, isDemo } from '../api.js';

export function render(container, params = {}) {
  let alive = true;
  const message = h('div', { class: 'stack', role: 'alert' });
  const buttonBox = h('div');
  const card = h('section', { class: 'card stack signin' },
    h('h1', null, `${CONFIG.PROJECT_NAME} CRM`),
    h('p', { class: 'muted' }, 'Sign in with the Google account your admin added to the staff list.'),
    message,
    buttonBox);
  container.replaceChildren(card);

  const showButton = () => {
    buttonBox.replaceChildren();
    if (isDemo) buttonBox.append(h('a', { class: 'btn btn-primary', href: '#/' }, 'Continue to the demo'));
    else renderButton(buttonBox);
  };

  const showNotStaff = () => {
    const who = currentEmail();
    message.replaceChildren(
      h('p', null, h('strong', null, who || 'This Google account'), ' is not on the staff list, or has been deactivated.'),
      h('p', null, 'Ask your admin to add this email under Admin > Staff, or use a different account.'),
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
  else if (!isDemo && getToken()) {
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
