# MyVault License Plates

A React + Vite app for managing a personal vault of license plate information and related records, with Google Drive sync and IndexedDB local caching.

## Features

- Create and manage categories and entries
- Preview plate-style entries with bundled plate assets
- Sync vault data to a JSON file in Google Drive
- Restore quickly from browser-local IndexedDB cache
- Static-build friendly setup for GitHub Pages

## Stack

- React 19
- TypeScript
- Vite
- React Router
- Zustand
- React Hook Form
- Zod

## Local development

Install dependencies and start the dev server:

```bash
npm install
npm run dev
```

Other useful commands:

```bash
npm run build
npm run preview
npm run lint
```

## Environment variables

Create a local `.env` file:

```bash
VITE_GOOGLE_CLIENT_ID=your_google_oauth_client_id
VITE_GOOGLE_API_KEY=your_google_api_key
```

`.env.example` is committed as the template. Your real `.env` should stay untracked.

## Important note about secrets

This app reads Google values from `import.meta.env`, which means they are compiled into the frontend build and visible to users in the browser. That means:

- `VITE_GOOGLE_CLIENT_ID` is public client configuration
- `VITE_GOOGLE_API_KEY` should also be treated as public for this frontend app
- GitHub Secrets are fine for build-time injection, but they do not make `VITE_` values private after deployment

If you use these values in production, protect them in Google Cloud with strict HTTP referrer restrictions for your local dev origin and your GitHub Pages domain.

## GitHub Pages deployment

This project is set up for static hosting with Vite:

- `vite.config.ts` uses `base: './'`
- the app currently uses a React Router basename of `/personal-vault`

Before deploying, make sure the router basename matches the actual GitHub Pages repository path. If your repo name is different, update [`src/app/router.tsx`](C:\Users\danny\Dancuments\Code\Projects\License Plates\src\app\router.tsx:14).

Typical deploy flow:

```bash
npm run build
```

Then publish the contents of `dist/` with your preferred GitHub Pages workflow.

## App behavior

- The source of truth is a vault JSON document
- Google Drive stores the remote JSON copy
- IndexedDB stores the latest local cached copy for faster reloads
- If the user is not signed in, editing stays gated behind Drive connection

The seeded categories currently include:

- License Plates
- Account Info

## Project structure

```text
src/
  app/           App shell and router
  components/    Shared UI pieces
  features/
    categories/  Category UI
    drive/       Google Drive sync logic
    entries/     Entry UI
    storage/     IndexedDB cache
    vault/       Core vault types, seed data, store, and views
  pages/         Route-level pages
  styles/        Global styles
public/assets/   Images and font assets
```

## Notes

- `legacy-index.html` is kept as a reference from the earlier single-file version
- build artifacts like `dist/` and local env files are ignored by git

