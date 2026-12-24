# Shyam Residency CRM

A small sales CRM for flat bookings: leads, site visits, follow-ups, bookings, a "Today" list and WhatsApp click-to-chat.

Static website on GitHub Pages (`docs/`) -> Google Apps Script web app (`apps-script/`) -> a private Google Sheet. No build step. The only outside library is Google Identity Services, for sign-in.

To install it for real use, follow [SETUP.md](SETUP.md).

## Demo mode

While `API_URL` in `docs/js/config.js` is empty, or when the address has `?demo=1`, the site runs on invented data in your browser tab. Nothing is sent to a server and nothing reaches a real sheet.

To try it locally, serve `docs/` with any static web server (opening `index.html` as a file will not work), for example:

```
python -m http.server 8000 --directory docs
```

then open <http://localhost:8000/>.

## Structure

| Path | What it is |
|---|---|
| `docs/` | The website: screens in `js/views/`, API, sign-in and WhatsApp in `js/` |
| `docs/demo/` | Invented demo data and a generated copy of the business rules |
| `apps-script/` | Server code that lives inside the Google Sheet. `Core.js` holds the rules |
| `tests/` | Automated tests |
| `design/CONTRACT.md` | Design and interfaces |

After editing `apps-script/Core.js`, run `npm run sync-core`.

## Tests

Node 20 or newer, nothing to install:

```
node --test
```

## Privacy and its limits

- The **code is public** (GitHub); the **data is private** (your Google Sheet). Never commit real names, numbers, emails, sheet IDs or secrets.
- The web app URL and OAuth client ID are public by design. Access is controlled on the server: a verified Google sign-in from an active person on the Staff tab. Everyone on that tab sees and edits all leads.
- Anyone who can open the Google Sheet itself sees everything. Keep it unshared.
- Staff can copy whatever they are allowed to see. Deactivating someone stops new access; it cannot recall what they already saw.
- The sign-in token is held in memory only, so reloading the page may ask you to sign in again.

## WhatsApp limit

The CRM opens WhatsApp with a message filled in, using the staff member's own WhatsApp. It **cannot know** whether the message was sent, delivered or read, and does not receive replies. The activity log records only that WhatsApp was opened.
