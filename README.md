# Anshul Attendance System — AI-Powered School Attendance Management

A full-stack, security-first **School Student & Teacher Attendance Management System** powered by **on-device facial recognition** (Google ML Kit + MobileFaceNet 192-D TFLite + MiniVision Silent Anti-Spoofing), **NestJS + PostgreSQL (Prisma)**, **React + Vite + Tailwind CSS**, and **Flutter (Android/Tablet)**.

---

## Key Features (Phases 0–12 Complete)

- **6-Digit PIN Auth & Dynamic RBAC:** Bcrypt-hashed PIN login, JWT device binding, configurable **60-second idle auto-logout**, and a live Role-Permission matrix in Admin Settings.
- **Academic Masters & People:** Academic Years, Classes, Sections, Student & Teacher directories, Excel/CSV bulk import/export, and Teacher Attendance with configurable Late Rules.
- **Privacy-First Biometrics (Zero Raw Photos):**
  - On-device **MobileFaceNet (`192-D` L2-normalized vectors)** + **MiniVision Silent Anti-Spoofing (`spoof_model_scale_2_7.tflite`)** + 6-pose guided liveness.
  - Vectors encrypted at rest with **AES-256-GCM**; cosine similarity duplicate prevention, informed consent logs, and permanent deletion workflow.
- **Sequential Face Recognition Attendance & Review:** One-by-one classroom scanning, manual marking/override with immutable `AttendanceModificationLog`, and session submission.
- **Offline-First Mobile Sync:** Local SQLite (`sqflite`) biometric cache and idempotent batch attendance sync (`POST /api/v1/attendance/sync`).
- **Reports & Analytics:** Daily/Weekly/Monthly & Low-Attendance (`<75%`) reports with **Excel, CSV & PDF exports** (including grand total rows) + Recharts 14-day trend analytics.
- **Notifications:** Template & rule engine with **Email (SMTP / Nodemailer)** and **MSG91 DLT-compliant SMS** adapter.

---

## Monorepo Structure

```text
Anshul Attendance System/
├── backend/         # NestJS REST API, Prisma ORM (PostgreSQL), Jest tests
├── admin-portal/    # React 19 + TypeScript + Vite + TailwindCSS Admin Portal
├── mobile-app/      # Flutter 3.x Android/Tablet app + TFLite models + SQLite sync
├── ml-models/       # MobileFaceNet & Anti-Spoof TFLite models + model_manifest.json
├── legal/           # Privacy Policy & Terms & Conditions (Markdown + HTML)
├── docs/            # Quick Start Guide & documentation
└── render.yaml      # 1-Click Render.com Cloud Blueprint (DB + API + Portal)
```

---

## Option 1: Cloud Hosting on Render.com (Recommended — No Local PC Required)

1. Push/use this repository on GitHub (`vaniabhishek/Anshul-Attendance-`).
2. Go to **[dashboard.render.com](https://dashboard.render.com)** → **New +** → **Blueprint**.
3. Select this repository and click **Apply**.
4. Render provisions:
   - **PostgreSQL:** `anshul-attendance-db`
   - **Backend API:** `https://anshul-attendance-api.onrender.com/api/v1` (auto-runs Prisma push & seeds default admin)
   - **Admin Portal:** `https://anshul-attendance-portal.onrender.com`
   - **Public Legal Pages (Play Store / App Store):**
     - `https://anshul-attendance-portal.onrender.com/legal/privacy-policy.html`
     - `https://anshul-attendance-portal.onrender.com/legal/terms-and-conditions.html`

> **Default Admin Credentials:** Username `admin` | PIN `123456` *(change immediately after first login)*.

---

## Option 2: Local Development Setup

### Prerequisites
- **PostgreSQL 16+** running on `localhost:5432` (database `school_attendance`)
- **Node.js 20+**
- **Flutter 3.50+** & **Android Studio** (for mobile builds)

### 1. Backend API (`http://localhost:4000/api/v1`)
```powershell
cd backend
npm install
npx prisma generate
npx prisma db push
npx ts-node prisma/seed.ts
npm run start:dev
```
Run backend tests:
```powershell
npm test
```

### 2. Admin Web Portal (`http://localhost:5173`)
```powershell
cd admin-portal
npm install
npm run dev -- --port 5173
```

### 3. Mobile App (`mobile-app/`) — Run or Build Android APK
- **Run on Android Emulator:**
  ```powershell
  cd mobile-app
  flutter pub get
  flutter run
  ```
- **Build Release APK (Cloud Backend):**
  ```powershell
  cd mobile-app
  flutter build apk --release --dart-define=API_BASE_URL=https://anshul-attendance-api.onrender.com/api/v1
  ```
  Output APK: `mobile-app/build/app/outputs/flutter-apk/app-release.apk`

---

## Git Commands Reference

```powershell
git status
git add -A
git commit -m "Describe your changes"
git push origin main
```

See [docs/QUICK_START_GUIDE.md](docs/QUICK_START_GUIDE.md) for detailed local troubleshooting and deployment notes.
