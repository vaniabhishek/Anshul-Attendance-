# Anshul Attendance System — Quick Start, Mobile APK & Git Guide

## 1. Prerequisites
- **PostgreSQL 19** running on `localhost:5432` (Service: `postgresql-x64-19`)
- **Node.js 20+**
- **Flutter 3.50.1** (`C:\flutter_windows_3.50.1-stable\flutter\bin\flutter.bat`) + **Android Studio** (for Emulator / APK builds)

---

## 2. Start Project Locally (3 Terminals)

### Terminal 1 — Backend API (`http://localhost:4000/api/v1`)
```powershell
cd "d:\02 Project - VIBE CODING\Anshul Attendance System\backend"
npm install
npx prisma generate
npx prisma db push
npm run start:dev
```
*(First-time seed if needed: `npx ts-node prisma/seed.ts` — creates `admin` / PIN `123456`)*

### Terminal 2 — Admin Web Portal (`http://localhost:5173`)
```powershell
cd "d:\02 Project - VIBE CODING\Anshul Attendance System\admin-portal"
npm install
npm run dev -- --port 5173
```
Open **http://localhost:5173/** in your browser and sign in with:
- **Username:** `admin`
- **PIN:** `123456`

---

## 3. Mobile App (`mobile-app/`) — Run or Build Installable APK

### Option A: Run on Android Emulator (via Android Studio)
1. Open Android Studio → Device Manager → Start an Android Emulator.
2. Run:
```powershell
cd "d:\02 Project - VIBE CODING\Anshul Attendance System\mobile-app"
& "C:\flutter_windows_3.50.1-stable\flutter\bin\flutter.bat" pub get
& "C:\flutter_windows_3.50.1-stable\flutter\bin\flutter.bat" run
```
*(Default `API_BASE_URL` is `http://10.0.2.2:4000/api/v1`, which maps automatically to your PC's `localhost:4000` inside the Android Emulator.)*

### Option B: Build `.apk` to Install on a Physical Android Phone/Tablet
1. Find your PC's local Wi-Fi IP (`ipconfig`, e.g., `192.168.1.50`).
2. Build release APK pointing to your PC's IP (or hosted backend URL):
```powershell
cd "d:\02 Project - VIBE CODING\Anshul Attendance System\mobile-app"
& "C:\flutter_windows_3.50.1-stable\flutter\bin\flutter.bat" build apk --release --dart-define=API_BASE_URL=http://192.168.1.50:4000/api/v1
```
3. The installable APK will be generated at:
   `mobile-app\build\app\outputs\flutter-apk\app-release.apk`
4. Copy `app-release.apk` to your Android phone/tablet and tap to install (enable *Install from unknown sources* if prompted).

---

## 4. Git Commands (Pull, Status, Commit & Push)

```powershell
cd "d:\02 Project - VIBE CODING\Anshul Attendance System"

# Check modified files
git status

# Stage all changes
git add -A

# Commit with a message
git commit -m "Your commit message"

# Push to GitHub (main branch)
git push origin main

# Pull latest changes
git pull origin main
```

---

## 5. Hosting Options
- **Admin Portal (`admin-portal/dist`):** Build with `npm run build` and deploy to **Netlify**, **Vercel**, or **Cloudflare Pages**.
- **Backend (`backend/`) + PostgreSQL:** Deploy to **Railway**, **Render**, **Fly.io**, or a VPS with Docker (`docker-compose.yml`).
- **Mobile App:** Once the backend is hosted (e.g. `https://api.yourschool.com/api/v1`), rebuild the APK with:
  ```powershell
  & "C:\flutter_windows_3.50.1-stable\flutter\bin\flutter.bat" build apk --release --dart-define=API_BASE_URL=https://api.yourschool.com/api/v1
  ```
