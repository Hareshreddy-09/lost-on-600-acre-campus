# ClassFind — Campus Lost & Found

ClassFind is a React + Vite frontend with an Express, MongoDB and Socket.IO backend.

## Run on Windows
1. Install Node.js LTS.
2. Copy `.env.example` to `.env` and fill in your MongoDB connection string and a long random `JWT_SECRET`. Never upload or commit `.env`.
3. Open this folder in VS Code.
4. In the terminal run `npm install`.
5. Run `npm run dev:all`.
6. Open `http://localhost:5173`, register, and join the same classroom as other test accounts.

## New features in this upgrade
- Expanded item reports: brand, colour, approximate value, private identifying marks, up to five compressed-size photos, and emergency flag/reason.
- Basic automatic possible-match scoring across opposite lost/found reports using category, brand, colour, classroom, location and description keywords. Match alerts are stored in the notification centre.
- Emergency lost-item alerts sent to users subscribed to the report's classroom. Emergency flags expire after 24 hours.
- Ownership claim requests. Private identifying marks are stored with `select:false` and are not returned in normal public item queries. Report owners/admins can list claims; owners/admins can approve or reject claims.
- Contribution points when a claim is approved, plus a student leaderboard.
- Admin analytics API and dashboard (admin role only).
- Existing authentication, classrooms, item feed, saves, notifications and messaging retained.

## Admin setup
Set `ADMIN_EMAILS=admin1@example.com,admin2@example.com` in `.env` BEFORE registering those email addresses. Those accounts receive the admin role on registration. Existing accounts do not automatically become admins; use a controlled database update if needed.

## Important notes
- The matching algorithm is a simple heuristic, not AI image recognition. Its percentage is a similarity score, not proof that two reports refer to the same item.
- Ownership verification is a claim workflow. If a report includes private identifying marks, the claimant must submit a matching detail; otherwise the owner must verify the claim manually. Never put serial numbers, passwords, full ID numbers or other highly sensitive information in a listing.
- Image fields support image URLs and the existing chat's base64 image attachment. This build does not include cloud image storage or a multi-image upload service.
- Admin analytics endpoints require `role: admin`.
- Emergency alerts go to members of the report's classroom, not to emergency services. Use this only for urgent lost-property reports, not medical or personal safety emergencies.
- This is a development project, not production-audited software. Before public deployment, add HTTPS, rate limiting, email verification, secure image storage, backups, stronger moderation, audit logging and a security review. Verify private messaging access with separate test accounts before using it for sensitive conversations.

## Main API additions
- `GET /api/admin/analytics`
- `GET /api/leaderboard`
- `GET /api/me/activity`
- `POST /api/items/:id/claims`
- `GET /api/items/:id/claims` (owner/admin)
- `PATCH /api/claims/:id` (owner/admin)
- `POST /api/items/:id/emergency` (owner/admin)
- `GET /api/admin/emergencies` (admin)
