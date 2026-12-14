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

## Your admin panel

Sign in at `/login` and you land on `/admin`. On Vercel, use the `ADMIN_EMAIL` and `ADMIN_PASSWORD` you set. On your own computer, the details are in `data/platform-login.txt` (created on first start). Change the password after the first sign-in.

Every restaurant that signs up waits here until you press **Approve** or **Decline**. Until then its owner sees only a waiting page, and guests cannot use it. The free trial starts when you approve. Declined signups stay in a list, so you can still approve them later. Restaurants you add yourself open at once.

You also see who wants to talk about a price, pause accounts, extend trials and reset the demo.

## Adding a restaurant's real hall

1. Add the restaurant in your panel, then sign in as its owner.
2. Open **Hall map** and choose **Place from a photo**.
3. Drag the four dots to the corners of the floor and enter the rough room size.
4. Pick a table type and tap each table in the photo.
5. Correct anything by dragging, add windows, doors, bar and kitchen, and save.

The 3D hall, booking page, staff floor and table codes all update from that one map.

## Each restaurant's website

Every restaurant has its own public page at `/r/its-name`. The owner or manager fills it in under **Website** and turns it on. Dishes, prices, hall, hours and logo come from the rest of the app, so they stay up to date. The page closes while a subscription is paused or a trial has ended.

### Food animations

A restaurant's website opens with its own dishes bursting into their ingredients. Dishes are matched by name, popular ones first, up to six. It needs at least two matches, and the owner can turn it off under **Website**.

To add a dish: describe it in `src/food/dishes.js`, add any new ingredient to `src/food/shapes.js`, and add the name rule to `shared/scenes.ts`. Vegetarian dishes must never show meat, so add a case to `tests/shared.test.ts`.

## Queue, happy hour and closed days

- **Queue:** print the entrance card on **Table codes**. Walk-in guests join from their phone and see their place. Staff call and seat them from **Floor** or **Bookings**. Guests must keep the page open, because no text messages are sent.
- **Happy hour:** set the days, times, discount and menu sections under **Settings**. Prices change by themselves. Dishes already ordered keep the price they were ordered at.
- **Closed days:** set weekdays and single dates under **Settings**. Nobody can book them. Existing bookings on those days are not cancelled.

## Takeaway, languages, rewards and replay

- **Takeaway:** turn it on under **Settings**. The order page is `/order/<name>`, and your website links to it. Staff accept, finish and hand over orders on **Takeaway**. Guests pay when they collect. Orders for later appear in the kitchen when it is time to start.
- **Languages:** guests can switch to Arabic, Urdu, Hindi, French or Spanish. Type dish names on **Languages**, or let Chrome on a computer fill them in, then check them. The quiz, bookings, queue and website pages are in English only.
- **Rewards:** choose stamps for visits or points for spending under **Settings**. **Customers** lists everyone who joined, and you can delete anyone from it.
- **Replay:** **Replay** plays any past day in the 3D hall and lists the slowest moments. It uses the current hall map.

## Emails

| Who | When |
| --- | --- |
| You, the admin | New signup, message from the home page, a trial with 3 days left |
| Owner | Signup received, approved or declined, account added, active or paused, trial longer, ending or ended |
| Owner, or the address under **Settings** | New or cancelled booking, new or cancelled takeaway order, rating of 3 stars or fewer |
| Team | New login, forgotten password, password changed |
| Guest who leaves an address | Booking confirmed, reminder, cancelled. Takeaway received, confirmed, declined, ready, receipt. Table ready. Receipt for a table. |

To turn emails on with Gmail: switch on 2-Step Verification, make an [app password](https://myaccount.google.com/apppasswords), and set `MAIL_USER` to the address and `MAIL_PASSWORD` to the app password. Then open your admin page and press **Send me a test**. Gmail limits how many emails an account can send in a day. For more, use any mail service that offers SMTP and also set `MAIL_HOST`, `MAIL_PORT` (465 by default) and `MAIL_FROM`.

Emails are queued in the database, so a mail problem never blocks a booking or an order. Failed ones are tried again, and the admin page shows why. Booking reminders and trial notices go out once a day at 05:00 UTC on Vercel (`crons` in `scripts/vercel.mjs`), and hourly on your own server. Set `CRON_SECRET` if only Vercel should be able to start that round. The demo restaurant never emails anybody.

The wording is in `server/letters.ts`.

## Putting it on Vercel with Supabase

All data and photos live in a [Supabase](https://supabase.com) database. Vercel runs the app.

1. In Supabase, open your project and press **Connect**. Copy the **Transaction pooler** address (port 6543) and put your database password in place of `[YOUR-PASSWORD]`. If the password has symbols such as `@` or `#`, reset it to one with only letters and numbers under **Database, Settings**.
2. In Vercel, choose **Add New, Project** and import this repository. Leave the build settings as they are.
3. Add the settings below under **Environment Variables**, then deploy. The tables are created on the first visit.
4. Add your domain under **Settings, Domains** before printing any table codes.

| Setting | Meaning |
| --- | --- |
| `DATABASE_URL` | The Supabase address from step 1. Required. `POSTGRES_URL`, the name Supabase's own Vercel connection uses, works too. |
| `ADMIN_EMAIL`, `ADMIN_PASSWORD` | Your admin login, 8 characters or more. Read only while no admin login exists. |
| `MAIL_USER`, `MAIL_PASSWORD` | The mailbox that sends emails, see **Emails**. Without them everything else works and no email is sent. |
| `DEMO=off` | Turns the public demo off |

The app runs in Seoul (`icn1` in `scripts/vercel.mjs`), next to a Supabase project in `ap-northeast-2`. Keep the two close together, or every page gets slower.

Supabase also offers tables through a public web address. Row level security is on for every table with no rules, so nothing can be read that way. Keep it like that: only the app's own server needs the data.

Screens on Vercel check for changes every 2.5 seconds. On your own server they hear at once.

## Putting it on your own server

Any computer that keeps running and has a permanent disk works too, with `npm run build` and `npm start`. Use HTTPS; installing the app requires it. Without `DATABASE_URL`, data is kept in a built-in Postgres in the `db` folder inside `DATA_DIR`.

| Setting | Meaning |
| --- | --- |
| `PORT` | Port to listen on, default 8787 |
| `DATABASE_URL` | Use Supabase instead of the built-in database |
| `DATA_DIR` | Folder for the built-in database, including photos. Stop the app, then back this up. |
| `ADMIN_EMAIL`, `ADMIN_PASSWORD` | Your admin login, read on first start |
| `MAIL_USER`, `MAIL_PASSWORD` | The mailbox that sends emails, see **Emails**. Without them everything else works and no email is sent. |
| `SITE_URL` | The address links in emails start with, such as `https://example.com`. Required for emails. |
| `SECURE_COOKIES=1` | Set this when serving over HTTPS |
| `TRUST_PROXY=1` | Set this behind a proxy such as nginx or Caddy |
| `DEMO=off` | Turns the public demo off |

Print table codes only after the site has its final address, because the address is inside each code.

## Not included yet

- Separate web addresses for restaurants, such as `restaurant-a.com`.
- Charging cards online. Guests ask to pay and staff record the payment.
- Charging restaurants for their subscription. You mark them active or paused.
- Sending text messages.

## Tests

`npm test`

Every server test runs twice: with the built-in database, and over the network the way Vercel reaches Supabase. To run the second kind against a real Postgres, set `TEST_DATABASE_URL` to an empty database. **Never use your live one: everything in it is wiped.** Then run `npx vitest run --project hosted --no-file-parallelism`.
