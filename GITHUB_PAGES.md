# Publishing JEKPE on GitHub Pages

GitHub Pages is a **static host**. It cannot run `server.js`, so the app automatically switches to **Offline mode** there: all data is saved in each visitor's browser only. The School records page and its seven cards still work.

## Correct upload (this is what makes the link appear)

1. Create a **public** GitHub repository (a private repo needs a paid plan for Pages).
2. Open the extracted web folder.
3. Go **inside the `public` folder** and select **all of its contents**:
   - `index.html`
   - `css/`
   - `js/`
   - `manifest.json`
   - `sw.js`
   - `icon-192.png`, `icon-512.png`
   - `.nojekyll` (hidden file; if your uploader skips it, create an empty `.nojekyll` in the repo root)
4. Drag those items into the repository root. Do **not** upload the ZIP, and do not create an extra folder such as `JEKPE_web2_improved/`.
5. Commit the files.
6. Repository **Settings → Pages → Build and deployment**:
   - Source: **Deploy from a branch**
   - Branch: `main` (or `master`)
   - Folder: **/ (root)**
   - Save
7. After 1–2 minutes GitHub shows: `https://YOUR-USERNAME.github.io/YOUR-REPOSITORY/`

## Demo logins on the GitHub link

Use the offline demo accounts shown on the login page:

| Account | Password | Role |
|---|---|---|
| `school@jekpe.local` | `School123!` | School admin — sees School records |
| `admin@jekpe.local` | `Admin1234!` | Platform admin — sees School records |
| `teacher@jekpe.local` | `Teacher123!` | Teacher |
| `demo@jekpe.local` | `Demo1234!` | Student (no School records) |

After login, expand **🏫 ADMINISTRATION → 📋 School records**, or open `#/school/manage`.

## If GitHub still shows no link

Check these in order:

- The repo contains `index.html` at the **top level**, not inside another folder.
- You uploaded the **contents of `public`**, not the containing folder.
- The selected Pages branch is the branch you committed to.
- The repository is public (or your account plan supports private Pages).
- No GitHub Action workflow is failing.
- Hard-refresh the Pages settings page and wait a minute; DNS can take a little time.

## About "duplicate" files

- The repository ZIP contains a root `index.html` that only redirects to `public/index.html` when you run a plain static server from the extracted folder.
- For GitHub Pages, upload the contents of `public` so there is only **one** `index.html` in the repository.
- There are no duplicate JavaScript declarations or conflicting global functions in the app. The offline mirror (`public/js/local.js`) intentionally mirrors server routes so the same UI works without a backend.

## Need shared data across users?

GitHub Pages cannot provide that. Use `start-windows.bat` locally, or deploy `server.js` to a Node host (Render, Railway, VPS, etc.) with the same backend.
