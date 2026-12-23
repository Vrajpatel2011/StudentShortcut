# StudentShortcut

A student dashboard for Schoology with a calm red theme. Sign in with a username and password, connect Schoology, submit assignments, check grades, and plan the day with an AI assistant.

## Run locally

```bash
npm install
npm start
```

Open [http://localhost:3000](http://localhost:3000).

## iPad

StudentShortcut works in Safari and Chrome on iPad. To keep it on the Home Screen:

1. Open the site in Safari or Chrome.
2. Tap Share.
3. Tap **Add to Home Screen**.

The Home Screen app uses the same login and dashboard. Browser notifications on iPad work after the site is added to the Home Screen and notifications are allowed.

## Sign in

Returning users sign in with a username and password.

New users click **New user**, then:

1. Open [https://app.schoology.com/api](https://app.schoology.com/api)
2. Copy the Consumer Key and Consumer Secret
3. Paste them into the form with a new username and password

Demo account: username `demo`, password `demo`.

## Microsoft OneDrive

Microsoft does not allow a website to open a real OneDrive account unless that website has a Microsoft app ID. That one-time ID is required by Microsoft.

Demo mode can use a sample OneDrive with no Microsoft setup.

For a real account:

1. Create an app in [Microsoft Entra](https://entra.microsoft.com/#view/Microsoft_AAD_RegisteredApps/ApplicationsListBlade) for personal and school accounts.
2. Add redirect URI `http://localhost:3000/auth/microsoft/callback`.
3. In StudentShortcut Settings, paste the Application (client) ID and click **Connect Microsoft account**.

On an assignment page, use **Choose from OneDrive**, pick the file, then submit.

## Features

- Overview with today’s workload, overall grade and GPA, and the next task
- Overdue and upcoming assignments that open a detail page for submitting and commenting
- Course grade bars, urgent items, and a horizontal day calendar
- Study Partner, Calendar, Grade Lab, messages, and a Chat with AI button
- Website popups and browser notifications when an assignment is about to be due
- Microsoft account connection and in-app OneDrive file picking for assignment submissions
