# GetPlacify for SocioMatrix

Classes, notes, tests, a question bank and previous year papers for SocioMatrix students. This is a separate app from the main GetPlacify product, with its own database.

## Run it on your computer

```bash
npm install
npm start      # http://localhost:3000
npm test
```

Needs Node 22 or newer. Without `DATABASE_URL`, data is kept in `./data`, and the first admin's password is printed in the terminal.

## Put it online with Vercel

1. Import this repository in Vercel. No build settings are needed.
2. In **Storage**, create a Neon Postgres database near India and connect it to the project. This adds `DATABASE_URL`.
3. Redeploy and open `/staff/login` once. The first admin is created, and its temporary password is written to the project's **Logs** in Vercel, where only you can see it. To choose them yourself, set `ADMIN_EMAIL` and `ADMIN_PASSWORD` before this step.
4. Log in at `/staff/login` and choose a new password. **Add a demo student** on the Overview page gives you a student account and sample content for testing.

Other settings are listed in `.env.example`. Add the `SMTP_` settings so students receive their login codes by email. Until then, students log in with a temporary password that an admin sets on each student's page.

## Who can do what

| | Student | Faculty | Admin |
|---|---|---|---|
| Watch, read, take tests, ask doubts | Yes | | |
| Classes, questions, tests, papers, replies | | Yes | Yes |
| Student accounts, course access, devices, staff | | View students only | Yes |

## Rules built in

- **Login:** students use a one-time code, never a password. Each can register one phone and one computer, with one logged in at a time. They can change devices twice in 90 days; after that an admin resets them. A new login cannot interrupt a test that is in progress.
- **YouTube videos** are open to every logged-in student and carry no name on top. YouTube's developer policies do not allow charging for its embedded player or covering it. An unlisted link can still be shared.
- **Protected videos** (VdoCipher) are for course students, use a pass that lasts 5 minutes, and show the student's name and phone number. Set `VDOCIPHER_SECRET` to use them.
- **Notes and papers** open in a viewer with the student's name and phone number and no download button. A browser cannot stop screenshots or screen recording.
- **Tests** are timed and marked on the server. Answers save as the student goes, and time running out submits them.
- **Questions** must be approved by someone other than their author before a test can use them. If there is only one staff account, it can approve its own.
- **PDFs** can be up to 4 MB, because Vercel limits the size of an upload.

## Not built yet

Online payments, the Android and iPhone apps, live classes, SMS codes and QR login.

## Demo for meetings

An admin can press **Make a demo link** on the Overview page. It opens a separate copy at `DEMO_HOST` (default `sociomatrix-demo.vercel.app`) with made-up staff, students, classes and results. The demo keeps its data in its own tables (the `demo` schema), so it never touches real data. A link works for 3 days, and each new link starts the demo fresh. The demo needs `DATABASE_URL_UNPOOLED` when the main address is a pooled Neon one.
