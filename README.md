# DineLume

Restaurant software built around a live 3D copy of each restaurant's own hall. One website, installable as an app, for guests, waiters, the kitchen, owners and you as the seller.

## Run it

Needs Node 22.13 or newer.

```
npm install
npm run dev
```

Open http://localhost:8787. Use **Try the live demo** to enter as a guest, waiter, kitchen or owner.

For real use:

```
npm run build
npm start
```

## Make it yours

`shared/config.ts` holds the product name and trial length. The site shows no prices: restaurants send a message and you agree a price with each one. If you change the name, also change it in `index.html` and `public/manifest.webmanifest`.

## Your own panel

Sign in at `/login`. On Vercel, use the `ADMIN_EMAIL` and `ADMIN_PASSWORD` you set. On your own computer, the details are in `data/platform-login.txt` (created on first start). There you see who wants to talk about a price, add restaurants, pause accounts, extend trials and reset the demo. Change the password after the first sign-in.

## Adding a restaurant's real hall

1. Add the restaurant in your panel, then sign in as its owner.
2. Open **Hall map** and choose **Place from a photo**.
3. Drag the four dots to the corners of the floor and enter the rough room size.
4. Pick a table type and tap each table in the photo.
5. Correct anything by dragging, add windows, doors, bar and kitchen, and save.

The 3D hall, booking page, staff floor and table codes all update from that one map.

## Each restaurant's website

Every restaurant has its own public page at `/r/its-name`. The owner or manager fills it in under **Website** and turns it on. Dishes, prices, hall, hours and logo come from the rest of the app, so they stay up to date. The page closes while a subscription is paused or a trial has ended.

## Queue, happy hour and closed days

- **Queue:** print the entrance card on **Table codes**. Walk-in guests join from their phone and see their place. Staff call and seat them from **Floor** or **Bookings**. Guests must keep the page open, because no text messages are sent.
- **Happy hour:** set the days, times, discount and menu sections under **Settings**. Prices change by themselves. Dishes already ordered keep the price they were ordered at.
- **Closed days:** set weekdays and single dates under **Settings**. Nobody can book them. Existing bookings on those days are not cancelled.

## Takeaway, languages, rewards and replay

- **Takeaway:** turn it on under **Settings**. The order page is `/order/<name>`, and your website links to it. Staff accept, finish and hand over orders on **Takeaway**. Guests pay when they collect. Orders for later appear in the kitchen when it is time to start.
- **Languages:** guests can switch to Arabic, Urdu, Hindi, French or Spanish. Type dish names on **Languages**, or let Chrome on a computer fill them in, then check them. The quiz, bookings, queue and website pages are in English only.
- **Rewards:** choose stamps for visits or points for spending under **Settings**. **Customers** lists everyone who joined, and you can delete anyone from it.
- **Replay:** **Replay** plays any past day in the 3D hall and lists the slowest moments. It uses the current hall map.

## Putting it on Vercel

The app runs on Vercel with a free-to-start [Turso](https://turso.tech) database, which holds all data and photos.

1. In Vercel, choose **Add New, Project** and import this repository. Leave the build settings as they are.
2. In the project, open **Storage** and add **Turso**. Choose a database region next to your function region (Vercel uses Washington, D.C. unless you change it). A nearby database keeps the app fast.
3. Under **Settings, Environment Variables**, check that `TURSO_DATABASE_URL` and `TURSO_AUTH_TOKEN` are there, and add `ADMIN_EMAIL` and `ADMIN_PASSWORD` for your own panel.
4. Deploy again. The tables are created on the first visit.
5. Add your domain under **Settings, Domains** before printing any table codes.

| Setting | Meaning |
| --- | --- |
| `TURSO_DATABASE_URL`, `TURSO_AUTH_TOKEN` | The database. Required. |
| `ADMIN_EMAIL`, `ADMIN_PASSWORD` | Your panel login, 8 characters or more. Read only while no panel login exists. |
| `DEMO=off` | Turns the public demo off |

Screens on Vercel check for changes every 2.5 seconds. On your own server they hear at once.

## Putting it on your own server

Any computer that keeps running and has a permanent disk works too, with `npm run build` and `npm start`. Use HTTPS; installing the app requires it. Everything is in one file, `app.db`, inside `DATA_DIR`.

| Setting | Meaning |
| --- | --- |
| `PORT` | Port to listen on, default 8787 |
| `DATA_DIR` | Folder for the database, including photos. Back this up. |
| `ADMIN_EMAIL`, `ADMIN_PASSWORD` | Your panel login, read on first start |
| `SECURE_COOKIES=1` | Set this when serving over HTTPS |
| `TRUST_PROXY=1` | Set this behind a proxy such as nginx or Caddy |
| `DEMO=off` | Turns the public demo off |

Print table codes only after the site has its final address, because the address is inside each code.

## Not included yet

- Separate web addresses for restaurants, such as `restaurant-a.com`.
- Charging cards online. Guests ask to pay and staff record the payment.
- Charging restaurants for their subscription. You mark them active or paused.
- Sending emails or text messages.

## Tests

`npm test`
