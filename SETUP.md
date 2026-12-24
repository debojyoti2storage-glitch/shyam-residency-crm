# Setting up the CRM (Windows, no programming needed)

Allow about 45 minutes. You need:

- the Google account that will own the data (your **owner account**),
- the original sales `.xlsx` file in Google Drive,
- the CRM site already published on GitHub Pages, with an address like `https://YOUR-NAME.github.io/REPOSITORY/`,
- the `apps-script` folder of this project on your PC.

Google and GitHub change their screens from time to time. If a button is named slightly differently, look for the closest match.

## 1. Make a Google Sheets copy of your Excel file

1. Open <https://drive.google.com> and sign in with the owner account.
2. Double-click the `.xlsx` file, then click **Open with Google Sheets**.
3. In the sheet, click **File > Save as Google Sheets**.
4. A new Google Sheet opens. **Use this new one from now on.** Your original `.xlsx` is not changed.
5. Check it has a tab named **Sales Tracking** (that is what gets imported).

Keep this sheet private. Do **not** share it with staff: they use the CRM website, and anyone who can open the sheet can see every customer.

## 2. List your staff before importing (strongly recommended)

The import happens **only once**. Each old lead goes to the person named in **Assigned To**. If nobody is an admin and a name is missing from the list, setup imports nothing and tells you which names to add. If there is an admin, unmatched leads go to the admin.

1. In the new sheet, click **+** (bottom left) to add a tab. Rename it to exactly `Staff`.
2. In row 1 type these five headings, one per cell: `email`, `name`, `role`, `mobile`, `active`
3. Add one row per person who will use the CRM:
   - `email`: the Google address they will sign in with
   - `name`: spelled exactly as in the **Assigned To** column of Sales Tracking
   - `role`: `staff`. (`admin` is optional: an admin gets the Admin screen for staff, messages and lists. Setup never makes anyone an admin.)
   - `mobile`: 10 digits (optional)
   - `active`: `TRUE`

## 3. Add the program to the sheet

1. In the sheet, click **Extensions > Apps Script**. A new browser tab opens.
2. You will see a file called `Code.gs`. In the Apps Script editor, create the files below (click **+** next to **Files > Script**, and type the name without `.gs`): `Core`, `Store`, `Auth`, `Code`, `Setup`. `Code` already exists.
3. For each one: on your PC open the matching file in the `apps-script` folder with **Notepad** (`Core.js` goes into `Core`, and so on), press **Ctrl+A**, **Ctrl+C**, then in the editor click inside the file, press **Ctrl+A**, **Ctrl+V**.
4. Click the gear icon **Project Settings** (left side) and tick **Show "appsscript.json" manifest file in editor**.
5. Go back to **Editor** (the `< >` icon), open `appsscript.json`, and replace all of it with the contents of `apps-script\appsscript.json`.
6. Click the **Save** icon for each changed file (or press **Ctrl+S** in each).

## 4. Run setup

1. Go back to the sheet tab and reload the page (**F5**). After a few seconds a **CRM** menu appears next to Help.
2. Click **CRM > Set up / repair**.
3. Google asks you to authorise the script. Choose your owner account. If you see **Google hasn't verified this app**, this is your own script: click **Advanced**, then **Go to (project name)**, then **Allow**.
4. If nothing else happens, click **CRM > Set up / repair** again.
5. A message shows how many leads, visits, follow-ups and bookings were imported, any skipped rows, and any names it did not recognise. Write these down and spot-check a few leads against Sales Tracking.

Setup only reads Sales Tracking; it never edits or deletes it. It is safe to run again (it does not import twice).

## 5. Create the Google sign-in (OAuth client ID)

1. Open <https://console.cloud.google.com> with the owner account. Create a new project (project picker at the top > **New project**), name it for example `CRM`, and make sure it is selected.
2. In the menu choose **Google Auth platform > Branding**. If it says the platform is not configured yet, click **Get Started** and fill in:
   - **App name** (for example `Shyam Residency CRM`) and **User support email**
   - **Audience**: **External** if any staff use ordinary `@gmail.com` addresses; **Internal** only if everyone is in your company's Google Workspace
   - **Contact Information**: your email
   - accept the policy, then **Create**
3. If you chose External: open **Google Auth platform > Audience** and click **Publish app**. (The CRM only asks for name and email, so no Google review is normally needed. Leave the logo empty.)
4. Open **Google Auth platform > Clients > Create client**.
5. **Application type**: **Web application**.
6. Under **Authorized JavaScript origins**, add only the first part of your site address, with no folder and no slash at the end:
   - correct: `https://YOUR-NAME.github.io`
   - wrong: `https://YOUR-NAME.github.io/REPOSITORY/`
7. Click **Create** and copy the **Client ID** (it ends in `.apps.googleusercontent.com`). The client secret is not needed; do not put it anywhere.

Changes here can take a few minutes (sometimes hours) to start working.

## 6. Tell the sheet the client ID

In the sheet: **CRM > Set client ID**, paste the Client ID, click **OK**.

## 7. Deploy the web app

1. In the Apps Script editor click **Deploy > New deployment**.
2. Click the gear next to **Select type** and choose **Web app**.
3. Set **Execute as**: **Me**, and **Who has access**: **Anyone**.
4. Click **Deploy** (authorise again if asked).
5. Copy the **Web app URL**. It ends in `/exec`. (Do not use the test address ending in `/dev`.)

### Is "Anyone" safe?

"Anyone" means anyone can *knock on the door*, not that they can read your data. Every request must carry a Google sign-in proof. The script checks with Google that the proof is genuine, was issued for **your** client ID and is not expired, and then that the email is an **active** person on the Staff tab.

**Important:** setup starts with the login open to every Google account (see "Who can log in" below). While it is open, anyone who finds your site can sign in and read or change every lead. Close it before you keep real customer details in the sheet. Everyone on the Staff tab sees and edits all leads. "Anyone" is needed because the website is on GitHub, not on Google.

What this depends on: your staff protecting their Google accounts (turn on 2-Step Verification), the sheet staying unshared, and you deactivating people who leave.

## 8. Connect the website

1. On GitHub open your repository, then `docs/js/config.js`, and click the pencil icon (**Edit this file**).
2. Fill in the two empty values, keeping the quotes:

   ```js
   API_URL: 'https://script.google.com/macros/s/XXXX/exec',
   CLIENT_ID: 'XXXX.apps.googleusercontent.com',
   ```

3. Click **Commit changes**.
4. Wait a few minutes, open your site and press **Ctrl+F5**. Sign in with an account listed on the Staff tab.

Both values are safe to be public. Never put customer data, the sheet's address or any password in the repository.

If the site is not published yet: in the repository go to **Settings > Pages**, under **Build and deployment** choose **Deploy from a branch**, pick your main branch and the `/docs` folder, then **Save**.

## 9. Add staff

In the CRM open **Admin > Staff > Add staff**. Enter the exact Google email, name, role and mobile. Send them the site address. They click **Sign in with Google**.

Without an admin, do all of this in the sheet instead: add people on the **Staff** tab, set `active` to `FALSE` when someone leaves, and edit WhatsApp messages and dropdown lists on the **Templates** and **Settings** tabs. Everyone sees and edits all leads, and anyone can reassign a lead in the CRM.

With an admin, when someone leaves: **Admin > Staff > Deactivate**, then reassign their leads. The last active admin cannot be removed from inside the CRM.

## Who can log in

On the **Settings** tab, the row `anyGoogleAccount` decides:

- `TRUE` (the starting value): anyone with a Google account can log in. Each new person is added to the **Staff** tab by their first login.
- `FALSE`: only people already on the **Staff** tab with `active` = `TRUE` can log in.

The **Logins** tab lists everyone who got in, with their first and last login (India time, updated at most once an hour).

To block one person, set their `active` to `FALSE`. Do not delete their row while the login is open, or they can join again.

## Adding numbers in the sheet

1. Open the **Leads** tab and type or paste numbers in the `mobile` column, one per row, below the last row. Name, source and other columns are optional. **Leave `id`, `createdAt` and `updatedAt` empty.**
2. The next time anyone opens the CRM or presses Refresh, each number gets an ID and appears under **Calls > To call**.
3. Pressing **Call** moves it to **Called: fill in details**. **Call result > Busy, Unreachable or No answer** puts it back under **To call** and counts the missed call. **Not now** moves the person to the **Wait list**.
4. **Fill details** saves the customer's details and moves the lead on to WIP.

## After a code change: publish a new version

Pasting new code is not enough; the live address keeps running the old version until you do this.

1. Paste the updated files into the Apps Script editor and save.
2. Click **Deploy > Manage deployments**.
3. Select your existing deployment and click the pencil (**Edit**).
4. In **Version** choose **New version**, then **Deploy**.

This keeps the same `/exec` address. Do **not** use "New deployment" for updates: that creates a different address and the website would still use the old one. If a new version adds sheet columns, run **CRM > Set up / repair** once.

## Troubleshooting

| What you see | What to do |
|---|---|
| The login page says it is not connected yet | `API_URL` or `CLIENT_ID` in `config.js` is empty. After editing, wait a few minutes and press Ctrl+F5. |
| "Google sign-in could not load" | Check the internet connection; turn off ad or script blockers for the site; try Chrome or Edge. |
| Sign-in window says the origin is not allowed, or is blank | Check **Authorized JavaScript origins** (step 5.6): exactly `https://YOUR-NAME.github.io`. Wait and retry. |
| "Sign-in is not set up yet" | Do step 6 (Set client ID). |
| "Please sign in again" right after signing in | The client ID in `config.js` and the one set in the sheet must be identical. |
| "Your account does not have access" | Add that exact email in **Admin > Staff** and make sure it is active. |
| "The server sent a web page instead of data" | In **Deploy > Manage deployments** check **Execute as: Me**, **Who has access: Anyone**, and that `config.js` has the `/exec` address. Open that address in a private window: it should say `CRM API is running.` |
| **Anyone** is missing from "Who has access", or staff are asked to log in at the `/exec` address | A Google Workspace administrator has blocked public web apps. Ask them to allow it, or own the sheet and script with a different account that is allowed (for example a personal Gmail account, if your company permits customer data there). Choosing "Anyone with Google account" or "Anyone within your organisation" will **not** work with this site. |
| No **CRM** menu | Reload the sheet. Check all five files were pasted and saved. |
| "The system is busy" | Someone else was saving. Try again. |
| "Someone else changed this" | Press refresh, then make your change again. |
| WhatsApp tab does not open | Allow pop-ups for the site, or use the link the CRM shows. |
