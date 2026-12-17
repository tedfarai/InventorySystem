# Inventory Firebase & Server Setup

## Authentication & Initial Superior Admin
1. Authentication is handled by **Firebase Authentication (Email/Password)** and **Cloud Firestore** (Database ID configured via `VITE_FIREBASE_DATABASE_ID`).
2. When no users exist (`settings/bootstrap`), the first account registered via the Login Portal's **Register Account** flow is automatically provisioned as the **Superior Administrator (`ADM001`)**.
3. Subsequent users created by the Superior Admin or registered receive scoped permissions stored in `users/{uid}` and enforced by `firestore.rules`.

## Environment Variables & Secret Hygiene
Configure all public client `VITE_FIREBASE_*` variables in `.env` locally (never commit `.env` or `firebase-applet-config.json`):
- `VITE_FIREBASE_API_KEY`
- `VITE_FIREBASE_AUTH_DOMAIN`
- `VITE_FIREBASE_PROJECT_ID` (`pexstationeryinvetory`)
- `VITE_FIREBASE_STORAGE_BUCKET`
- `VITE_FIREBASE_MESSAGING_SENDER_ID`
- `VITE_FIREBASE_APP_ID`
- `VITE_FIREBASE_MEASUREMENT_ID`
- `VITE_FIREBASE_DATABASE_ID` (`ai-studio-inventorysystem-e4953939-c02e-42f3-bd45-f12b44178682`, or leave empty for `(default)`)

Server-only secrets (kept out of `VITE_*`):
- `GEMINI_API_KEY`: Used exclusively inside `server.ts` on authenticated `POST /api/ai-insights` and `POST /api/ai/category-reorder-forecast` routes protected by Firebase ID token verification (`Authorization: Bearer <idToken>`).

## Automated Firebase Deployment (GitHub Actions)
Pushes to `main` trigger `.github/workflows/firebase-hosting.yml`, which builds `dist/` with the repository secrets and deploys both **Firebase Hosting** (`channelId: live`) and **`firestore.rules`**.
