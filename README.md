# Projeto Titã — Local-First Workout & Strength Tracker

[![Live App](https://img.shields.io/badge/Live-tita.jorgetavares.dev-cebbef?style=flat-square&logo=vercel&logoColor=18181b)](https://tita.jorgetavares.dev)
[![Release v1.0.3](https://img.shields.io/badge/Release-v1.0.3-2ea44f?style=flat-square)](https://github.com/thisisjorge/projeto-tita/releases/tag/v1.0.3)
[![TypeScript](https://img.shields.io/badge/TypeScript-React_PWA-3178C6?style=flat-square&logo=typescript&logoColor=white)](https://www.typescriptlang.org/)

**Train, log, and track strength progression — even completely offline.** Projeto Titã is a local-first/offline-first workout tracker for **Web/PWA** and **Android/iOS (Capacitor)** with 217 exercises, routine management, progression analytics, JSON backup/export, and optional BYOK AI assistance.

- **Live Web / PWA:** [tita.jorgetavares.dev](https://tita.jorgetavares.dev)
- **Android Debug APK:** [Projeto-Tita-v1.0.3-debug.apk](https://github.com/thisisjorge/projeto-tita/releases/download/v1.0.3/Projeto-Tita-v1.0.3-debug.apk)
- **Portfolio Showcase:** [jorgetavares.dev/portfolio](https://jorgetavares.dev/portfolio)

---

## Screenshots

![Progress dashboard in Projeto Titã](public/showcase/v1/02-progresso-dark.png)

| Active Workout | Animated Exercise Detail | Session Summary |
| :---: | :---: | :---: |
| ![Logging sets and loads](public/showcase/v1/04-treino-em-andamento-dark.png) | ![Exercise detail with animation](public/showcase/v1/03-exercicio-animado-dark.png) | ![Completed workout summary](public/showcase/v1/05-resumo-do-treino-dark.png) |

---

## Frontend Architecture & Engineering Decisions

- **Local-First Persistence:** All workouts, routines, and history live in client-side **IndexedDB** with full JSON import/export — zero mandatory account wall and instant reads/writes during gym sessions.
- **Typed Domain & Validation:** Strict **TypeScript** models validated at runtime with **Zod** schemas to guarantee data integrity across offline storage, backups, and optional BYOK AI endpoints.
- **Cross-Platform PWA + Native Bridge:** Built with **React + Vite** and packaged via **Capacitor** (`@capacitor/haptics`, `@capacitor/local-notifications`, `@capacitor/share`) for tactile feedback and rest timers on mobile.
- **Quality & Accessibility:** Automated unit tests (**Vitest**) and end-to-end + WCAG accessibility checks (**Playwright** + `@axe-core/playwright`).

---

## Tech Stack

- **Frontend:** React, TypeScript, Vite, React Router, Zod
- **Offline & Mobile:** IndexedDB, PWA (Service Worker), Capacitor (Android / iOS)
- **Testing:** Vitest, Playwright, Axe-core

---

## Running Locally

```bash
npm install
npm run dev
```

Run tests and production build:

```bash
npm test
npm run build
```
