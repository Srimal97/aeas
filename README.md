# AEAS – Attendance Exception Automation System (prototype)

Clickable prototype of the AEAS SRS: missing-checkout detection, worker SMS/WhatsApp replies,
a mobile-first supervisor queue, OT approval, HR console, cut-off, HRIS write-back, reports and audit log.
A simulated clock and mock HRIS replay a week of gate punches. Data is kept in the browser (localStorage).

- `src/engine.js` – rules engine (BR-01…BR-23, EX-01…EX-10, lifecycle, escalation, auto-close, write-back). DOM-free.
- `src/index.src.html` – UI.
- `build.py` – inlines the engine into `index.html` (the deployed file).

Rebuild after editing: `python3 build.py`. Deployed as a static site on Vercel (no build step).
