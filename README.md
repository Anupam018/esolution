# E-Solution Point Tools  -  React + Express + Supabase

The two original tools (PG Agreement / POA and RP Remuneration) are embedded
**unchanged**. The app adds login and saves their details to Supabase.

```
esolution-tools/
  supabase/schema.sql      run once in Supabase SQL Editor
  backend/                 Express API (server.js)
  frontend/                React app (Vite)  - the two original HTML tools are in src/tools/
```

## 1. Supabase (5 minutes)
1. Create a project at supabase.com.
2. **SQL Editor -> New query**, paste `supabase/schema.sql`, **Run**.
3. **Authentication -> Providers -> Email**: keep enabled. (For quick testing you can turn off
   "Confirm email"; for real use leave it on.)
4. **Authentication -> URL Configuration**: set *Site URL* to the address where you will open the app
   (e.g. `http://localhost:3001`, later your real domain).
5. **Project Settings -> API**: copy the *Project URL* and the *anon public* key.

## 2. Backend
```
cd backend
cp .env.example .env        # fill SUPABASE_URL and SUPABASE_ANON_KEY
npm install
```

## 3. Frontend
```
cd frontend
cp .env.example .env        # same URL + anon key; leave VITE_API_URL empty
npm install
npm run build               # creates frontend/dist
```

## 4. Run
```
cd backend
npm start                   # open http://localhost:3001
```
The backend serves the built app and the API from one address.

Development with hot reload: run `npm start` in backend, then in frontend set
`VITE_API_URL=http://localhost:3001` and run `npm run dev`
(add `http://localhost:5173` to `CORS_ORIGINS` in backend/.env).

## How the saving works
* The tools still save in the browser exactly as before.
* After login the app loads your saved details from the database *before* the tools open.
  Details that exist only on this device (from before) are uploaded the first time.
* While you work, changes are sent to the database every ~3 seconds, when you switch tabs,
  and when you leave the page. The top bar shows "Saved to cloud" or "Offline - will retry".
* The tools' own Backup / Restore / Clear buttons keep working; restore and clear are synced too.
* Sign out removes the details from the browser (they stay in the database).
* The database keeps the last 30 older versions of each document (`app_documents_history`).

## API (all need `Authorization: Bearer <supabase access token>`)
| Method | Path | |
|---|---|---|
| GET | /api/health | no login needed |
| GET | /api/documents | all documents of the user |
| GET/PUT/DELETE | /api/documents/:key | `PUT` body: `{ "data": { ... } }` |
| GET | /api/documents/:key/history | older versions |
| POST | /api/documents/:key/restore/:id | bring an old version back |

Keys: `aop-agreement-generator-v1`, `aop_poa_v1`, `rpset`.

## Security notes
* Row Level Security is on: each user can only read/write their own rows, even if someone calls
  Supabase directly. The backend uses the user's token, never the service_role key.
* Never put the `service_role` key in the frontend or commit `.env` files.
* If you host the backend and frontend on different domains, set `CORS_ORIGINS` and `VITE_API_URL`.
