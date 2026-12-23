# StudentShortcut

A student dashboard for Schoology. Sign in with a username and password, connect Schoology, submit assignments, check grades, plan the day, and attach OneDrive files.

GitHub stores the code. The website itself needs the Node server, so opening the repo page will not run the app.

## Run locally

```bash
npm install
npm start
```

Open [http://localhost:3000](http://localhost:3000).

## Use it on a phone, iPad, or another computer

The site has to be hosted on a public URL. After it is deployed, open that URL from any device and sign in. Schoology, Microsoft, and AI connections are saved to the account, so they come back the next time you sign in.

A free Render deploy works like this:

1. Create a free account at [https://render.com](https://render.com).
2. Click **New** → **Web Service**.
3. Connect `Vrajpatel2011/StudentShortcut`.
4. Use build command `npm install` and start command `npm start`.
5. Deploy, then open the `onrender.com` URL Render gives you.

If you connect Microsoft on the hosted site, add this redirect URI in the Microsoft app:

`https://YOUR-APP.onrender.com/auth/microsoft/callback`

## iPad

After the site is open in Safari or Chrome:

1. Tap Share.
2. Tap **Add to Home Screen**.

## Sign in

Returning users sign in with a username and password.

New users click **New user**, then:

1. Open [https://app.schoology.com/api](https://app.schoology.com/api)
2. Copy the Consumer Key and Consumer Secret
3. Paste them into the form with a new username and password

Demo account: username `demo`, password `demo`.

## Microsoft OneDrive

Microsoft does not allow a website to open a real OneDrive account unless that website has a Microsoft app ID.

Demo mode can use a sample OneDrive with no Microsoft setup.

For a real account:

1. Create an app in [Microsoft Entra](https://entra.microsoft.com/#view/Microsoft_AAD_RegisteredApps/ApplicationsListBlade) for personal and school accounts.
2. Add the redirect URI for the site you are using, such as `http://localhost:3000/auth/microsoft/callback` or the hosted `onrender.com` callback.
3. In StudentShortcut Settings, paste the Application (client) ID and click **Connect Microsoft account**.

On an assignment page, use **Choose from OneDrive**, pick the file, then submit.

## Features

- Overview with today’s workload, overall grade and GPA, and the next task
- Overdue and upcoming assignments that open a detail page for submitting and commenting
- Course grade bars, urgent items, and a horizontal day calendar
- Study Partner, Calendar, Grade Lab, messages, and a Chat with AI button
- Website popups and browser notifications when an assignment is about to be due
- Saved Schoology, Microsoft, and AI connections after sign-in
