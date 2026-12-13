# Dental booking site

A dental practice website with real online booking. Patients pick an open time, book it, and move or cancel it from a private link. The demo practice, Redowl Family Dental, is fictional.

```bash
npm install
cp .env.example .env   # then set DESK_PASSWORD
npm run build
npm start              # http://localhost:4321, front desk at /desk
npm run check          # unit tests, build, then the accessibility and booking scan
```

Needs Node 24 or newer. `npm run dev` gives live reload.

## New client

1. Copy this folder and edit `src/data/practice.json`: name, hours, closures, services, prices, team, lunch breaks, insurance, colours.
2. Set `"demo": false`. This removes the sample appointments and the "fictional" notice, and lets search engines index the site.
3. Set `siteUrl` to the live domain. Booking forms are refused on any other domain.
4. Each service has a `visit`: what gets booked, how long it takes, the price, and who can do it.
5. Add `"photo": "/images/name.webp"` (900 by 1000 px) to team members if you have photos.
6. Set `portal` to `{ "url": "…", "vendor": "…" }` if the practice has one.
7. Read the copy that lives in pages rather than the JSON, especially the home page and `privacy.astro`.
8. Update `accessibility`. List only tests you actually ran.

A colour that fails WCAG contrast stops the build and says which pair failed. After changing `pine` or `mint`, run `npm run art teeth 260` and `npm run art cleaning,fillings,crowns,implants,aligners,emergency 300 .7` and `npm run art seq 220` (needs Chrome and a GPU; the last one takes several minutes), then `node art/og.mjs` with the site running for the share image. Update `public/favicon.svg` by hand.

The home page plays 120 pre-rendered frames from `public/seq` as you scroll. With reduced motion, data saving or no JavaScript it shows four stills instead.

The arch on the home page shows the first 16 half-hour start times after opening. Later times still appear on `/book`.

## Hosting

This needs a host that runs Node and keeps a disk (a small VPS, Fly.io, Railway or Render with a volume). Static or serverless hosting such as Netlify's or Vercel's free tier won't work, because bookings are stored in a SQLite file at `BOOKINGS_DB`. Run one copy of the server, put HTTPS in front of it, forward `X-Forwarded-Proto` and `X-Forwarded-Host`, and back that file up.

### Railway

`railway.json` holds the build and start settings.

1. New project, deploy from the GitHub repo. The first deploy fails until step 2 is done, on purpose: without a volume, every deploy would erase the bookings.
2. Attach a volume to the service with the mount path `/data`.
3. Under Variables, set `DESK_USER` and a strong `DESK_PASSWORD`. `/desk` stays off until the password is set.
4. Deploy, then generate a domain under Settings, Networking.
5. For your own domain, add it in the same place and set `siteUrl` in `src/data/practice.json` to match.

Keep it at one replica, and turn on volume backups.

## Patient data

The form asks only for name, phone, optional email, and new or existing patient. Even so, a name next to a dental appointment is likely to count as protected health information under HIPAA. Before using this with a real practice, get their advisor to confirm, and use a host that signs a business associate agreement. Bookings are deleted 30 days after the visit (`booking.keepDaysAfterVisit`).

## What it doesn't do

- Send email or text confirmations. The confirmation page gives a private link and a calendar file instead. Adding email means choosing a provider that signs a business associate agreement.
- Sync with practice software such as Dentrix or Open Dental. If the practice also books elsewhere, double-bookings are possible.
- Limit by IP address. One phone number can hold three upcoming visits, but use your proxy's rate limiting too.

## Before each delivery, by hand

VoiceOver or NVDA through a whole booking, 200% zoom, and anything under "Needs a person to check" in `scan-report/`. To scan a client's current site: `npm run scan -- https://their-site.com`.
