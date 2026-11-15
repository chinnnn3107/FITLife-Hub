# FITLife UI Design mockups (SCRUM-84 / S3-14)

Static HTML mockups used for the "UI Design" document (v1.1, aligned with Use-Case Specification v1.1 of 14/11/2026: no member photo, no Yoga classes, sessions deducted when a PT session is booked) (`../FITLife_UI_Design_v1.1.docx`).
They use the frontend design tokens (`tokens.css`, a copy of `src/client/css/tokens.css` from SCRUM-69, until that branch is merged into dev).

| File | Screen | Option |
|---|---|---|
| s1a.html | Member Dashboard | A – Overview cards (`?state=empty`, `?state=started`) |
| s1b.html | Member Dashboard | B – Check-in pass and agenda (selected) (`?state=empty` member without any package) |
| s2a.html | Receptionist Check-in | A – Lookup panel (`?state=expired`, `?state=disabled`) |
| s2b.html | Receptionist Check-in | B – Counter mode (selected) (`?state=expired`, `?state=disabled`, `?state=inside`, `?state=noopen`) |
| s3a.html | Member PT Booking | A – Single page (selected) (`?state=noquota`, `?state=taken`) |
| s3b.html | Member PT Booking | B – Mobile steps |
| s4a.html | Counter Checkout (POS) | A – Single page with receipt panel (selected) (`?state=new`, `?state=stock`, `?state=nomember`, `?state=invoice`) |
| s4b.html | Counter Checkout (POS) | B – Guided four-step checkout (rejected) |

Open a file in the browser; add `?state=...` to see the alternative state. PNG exports are in `../screens/`.
All names and numbers are sample data.
