# Polish plan: from working prototype to a real public website

The user's brief, kept as written (2026-12-07). Work one phase at a time, following CLAUDE.md: restate the phase, list the files, show a short plan and wait for "go"; build → run → show the real output → stop. Progress is ticked in `docs/TASKS.md` (section "Polish").

Goal: take Bio Mantra from "working prototype" to a polished, realistic product that looks and behaves like a real public website, not a vibe-coded demo.

## PHASE 0: Leftovers (quick)
- Vercel: set Root Directory = frontend and VITE_API_URL = https://biomantra-api.onrender.com (Production + Preview), then verify a git push auto-deploys and remove the manual-CLI note from README.
- Give a checklist to test the APK on the phone over mobile data.

## PHASE 1: UX audit (no code yet)
- Walk every screen on the live site at 375 px mobile and 1280 px desktop (Playwright screenshots). List concrete problems: hierarchy, spacing, contrast, empty/loading/error states, confusing copy, dead ends, missing feedback after actions. Rank them by user impact. Wait for go.

## PHASE 2: Design system + UI polish
- One consistent design system: colour tokens, type scale, spacing scale, radius, shadows, used everywhere (no one-off styles).
- Every async view gets proper loading (skeletons), empty, error-with-retry and success states.
- Responsive on mobile first; touch targets >= 44 px; dark mode only if it stays consistent.
- Micro-interactions that help understanding (progress during upload/verification, animated forecast gauge, toasts after actions), respecting prefers-reduced-motion.
- Real details: favicon set, page titles, Open Graph/Twitter preview image, a proper 404 page, footer with About / Privacy / Contact.

## PHASE 3: Interactivity and remaining functionality
- Forecast: 7-day/hourly PM2.5 chart with the AQI category bands, and a "why" panel showing the top SHAP factors in plain language (EN/HI).
- Map: hotspot markers with filters and a details sheet; clean-up status shown clearly.
- Eco-action flow: clear step-by-step capture → checks → result (approved / sent to review / rejected with the reason).
- Leaderboard: weekly/all-time tabs, the user's own rank pinned.
- Admin review: keyboard-friendly approve/reject queue.
- List anything in SPEC.md/TASKS.md that is still unfinished and finish it.

## PHASE 4: GenAI (Gemini), done responsibly
- Server-side only (FastAPI), key from GEMINI_API_KEY env var on Render (the user adds it). Fast model, timeout, fallback.
- Feature: a personalised daily tip and a plain-language explanation of tomorrow's forecast, GROUNDED only on the forecast number, category and top SHAP factors (pass them in; the model must not invent data). EN + HI.
- Always show "awareness, not medical advice". Validate output with a schema; if Gemini fails or times out, fall back to the existing template tips. Cache per day/language; rate-limit per user/IP.
- Tests with a mocked Gemini client (success, timeout, bad output → fallback). Then ONE real call to verify; show the real output.

## PHASE 5: Privacy, cookies, trust
- Audit what we store in the browser (localStorage/cookies) and why. Prefer no tracking cookies. If only essential storage is used, show a short honest notice instead of a fake cookie wall; if any non-essential cookie/analytics is proposed, ask first and add a real consent choice.
- Privacy page in plain English (what data: photos, GPS, user name; why; how long; how to delete), aligned with India's DPDP Act basics. A "delete my data" action for a user.
- About page keeps the honest limitations (modelled data, COCO stand-in classes, prototype scope).

## PHASE 6: Production quality
- Security headers on the frontend (CSP, X-Frame-Options, Referrer-Policy); backend input validation + upload size/type limits; rate limiting on write endpoints.
- Accessibility: WCAG 2.1 AA (labels, focus order, contrast, alt text, keyboard use). Run an automated check and fix issues.
- Performance: Lighthouse mobile on the home page; target >= 90 for Performance, Accessibility, Best Practices, SEO. Show before/after scores (real numbers only).
- Error monitoring: propose a free option (e.g. Sentry free tier) and ASK before adding.

## PHASE 7: Finish
- Update README (features, screenshots/GIF, architecture diagram, live links, cold-start note, limitations), update docs/evidence, push, verify the live site end to end on mobile and desktop, and give a final report with real numbers (Lighthouse scores, test count, cold start).

## Rules that apply to every phase
- Pin versions and ASK before adding any dependency not in SPEC.md.
- Secrets only from env vars, never printed or committed (the user adds keys in the Render/Vercel dashboards).
- Commit per task (feat:/fix:/test:/docs:), tick TASKS.md, add a line to docs/progress.md, save screenshots to docs/evidence/.
- Skills: frontend-design (visual direction), ecc:accessibility (audits), own copy review (UX copy), superpowers:test-driven-development and verification-before-completion (process), gstack review before each merge.
- If anything needs the user's browser (Vercel/Render settings, API keys, phone testing), stop and say exactly what to click.
