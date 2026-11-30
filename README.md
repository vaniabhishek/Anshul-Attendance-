# AI-Powered School Attendance Management System

A modular, security-first School Student and Teacher Attendance Management System built around **on-device facial recognition** (Google ML Kit + MobileFaceNet TFLite/ONNX), **NestJS + PostgreSQL**, **React + TypeScript + shadcn/ui**, and **Flutter (Material 3)**.

## Monorepo Structure

- `backend/` — NestJS REST API, Prisma ORM (PostgreSQL), PIN authentication, 1-minute configurable idle session guard, dynamic RBAC, and audit logging.
- `admin-portal/` — React + TypeScript + Tailwind CSS + shadcn/ui School Administration Web Portal.
- `mobile-app/` — Flutter + Dart tablet-first Teacher & Student Enrollment/Attendance application.
- `ml-models/` — MobileFaceNet model manifests, preprocessing specifications, and evaluation scripts.
- `docs/` — Architecture blueprints and Excel/CSV import templates.

## Quick Start (Backend & Admin Portal)

1. Start PostgreSQL (via Docker `docker compose up -d` or a local PostgreSQL 16 instance).
2. Configure `backend/.env` from `backend/.env.example`.
3. In `backend/`:
   - `npm install`
   - `npx prisma migrate dev`
   - `npm run prisma:seed`
   - `npm run start:dev`
4. In `admin-portal/`:
   - `npm install`
   - `npm run dev`
