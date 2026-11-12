# FITLife UI Design mockups (SCRUM-84 / S3-14)

Static HTML mockups used for the "UI Design" document (`../FITLife_UI_Design_v1.0.docx`).
They use the frontend design tokens (`tokens.css`, a copy of `src/client/css/tokens.css` from SCRUM-69, until that branch is merged into dev).

| File | Screen | Option |
|---|---|---|
| s1a.html | Member Dashboard | A – Overview cards (selected) (`?state=empty`, `?state=started`) |
| s1b.html | Member Dashboard | B – Check-in pass and agenda |
| s2a.html | Receptionist Check-in | A – Lookup panel (`?state=expired`) |
| s2b.html | Receptionist Check-in | B – Counter mode (selected) (`?state=expired`, `?state=nomatch`, `?state=nophoto`, `?state=inside`, `?state=noopen`) |
| s3a.html | Member PT Booking | A – Single page (selected) (`?state=noquota`, `?state=taken`) |
| s3b.html | Member PT Booking | B – Mobile steps |

Open a file in the browser; add `?state=...` to see the alternative state. PNG exports are in `../screens/`.
All names and numbers are sample data.
