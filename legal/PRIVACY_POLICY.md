# Privacy Policy — Anshul Attendance System

**Effective Date:** December 1, 2026  
**Application Name:** Anshul Attendance System  
**Platform:** Android / iOS Mobile & Tablet App and School Admin Web Portal  

---

## 1. Overview
Anshul Attendance System ("we", "our", or "the App") is a school attendance management application designed for authorized school administrators and teachers to record student and staff attendance using on-device facial recognition and manual verification. We are committed to protecting the privacy of students, parents/guardians, and school staff.

---

## 2. Information We Collect

### 2.1 School Directory & Attendance Data
- **Students:** Name, student code, admission number, roll number, date of birth, class/section, attendance status (Present, Late, Absent, Leave), and guardian contact information (name, mobile number, optional email) for attendance alerts.
- **Teachers & Staff:** Name, teacher code, contact details, assigned classes/sections, and attendance timestamps.
- **Authentication:** 6-digit PIN (stored as a cryptographic bcrypt hash) and authorized device identifiers.

### 2.2 Biometric Data (Facial Recognition)
- **No Raw Photos Stored:** Camera frames captured during enrollment or attendance scanning are processed **entirely on-device** in temporary memory and discarded immediately after feature extraction. **We never upload, transmit, or store raw facial photographs.**
- **Mathematical Feature Vectors Only:** Only an L2-normalized **192-dimensional mathematical embedding vector** is generated on-device (via MobileFaceNet TFLite) and encrypted at rest using **AES-256-GCM**.
- **Anti-Spoofing & Liveness:** On-device liveness checks (blink/pose guidance and silent texture anti-spoofing) run locally on the device to prevent photo/screen spoofing.

### 2.3 Camera & Storage Permissions
- **Camera (`CAMERA`):** Required strictly for guided face enrollment and sequential one-by-one attendance verification.
- **Local Storage (SQLite / Secure Storage):** Used to cache encrypted session tokens and offline attendance records when internet connectivity is unavailable, syncing automatically when online.

---

## 3. Informed Consent
Biometric enrollment is **optional** and requires explicit informed consent from the parent/guardian (for students) or the staff member (for teachers) prior to capturing facial vectors. Users who do not consent may have attendance recorded manually.

---

## 4. How We Use Information
- Recording and verifying daily student and teacher attendance.
- Generating school attendance reports (Daily, Weekly, Monthly, Low-Attendance Alerts).
- Sending authorized attendance/absence notifications to guardians via Email (SMTP) or DLT-compliant SMS (MSG91), as configured by the school.
- Maintaining immutable audit logs for security and compliance.

---

## 5. Data Security & Retention
- **Encryption:** Biometric vectors are encrypted with **AES-256-GCM**; PINs are hashed with **bcrypt**; all API traffic uses **HTTPS/TLS**.
- **Idle Auto-Logout:** Sessions automatically lock/expire after **60 seconds** of inactivity (configurable by the school administrator).
- **Zero Third-Party Ads or Data Selling:** We do **not** sell, rent, or share student, teacher, or biometric data with advertisers or third-party data brokers.

---

## 6. Right to Access, Revoke & Delete Biometrics
Parents, guardians, and staff may request revocation or permanent deletion of their biometric profile at any time through the School Administrator. Upon deletion, the encrypted biometric vector is permanently erased and attendance reverts to manual mode.

---

## 7. Children's Privacy
This application is operated strictly by schools for educational attendance management under institutional authorization and guardian consent.

---

## 8. Contact Us
For privacy inquiries or biometric deletion requests, contact your school administrator or email:  
**Email:** `support@anshulattendance.example.com` *(replace with your official school/developer support email before publishing)*
