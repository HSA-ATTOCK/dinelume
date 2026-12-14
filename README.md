# DineLume

Restaurant software built around a live 3D copy of each restaurant's own hall. One website, installable as an app, for guests, waiters, the kitchen, owners and you as the seller.

## Run it

Needs Node 22.13 or newer.

```
npm install
npm run dev
```

Open http://localhost:8787. Use **Try the live demo** to enter as a guest, waiter, kitchen, driver or owner.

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

## Stock, profit and menu photos

- **Menu from a photo:** on **Menu**, choose **Read a paper menu**. It lists the dishes and prices it found, and nothing is saved until you have checked them. It needs `GEMINI_API_KEY`. Without the key the button is hidden.
- **Stock:** add ingredients, then say how much each dish uses under **Recipes**. Every accepted order takes its ingredients away. You get a warning at the level you chose, and a dish sells out by itself when there is not enough left for one more.
- **Profit:** shows what each dish costs and what you keep. Only ingredients are taken off, not wages, rent or tax.

## Kitchen printer

On **Kitchen**, open the printer settings on the device the printer is connected to and turn printing on. Each accepted order prints once. Chrome shows its print window every time unless it is started with `--kiosk-printing`, which prints straight to the default printer. Keep the kitchen screen open on that device.

## Staff, tips and branches

- **Shifts:** plan the week, clock in and out, and see hours and tips per person. Tips go to everyone who was clocked in when the guest paid, or to whoever took the payment. Choose under **Settings**.
- **Branches:** an owner can add more restaurants under **Branches** and switch between them with the same login. Each branch has its own menu, staff and stock, and waits for your approval like a new signup.

## AI waiter and Ask your restaurant

Both need `GEMINI_API_KEY`. Without it they are hidden.

- **AI waiter:** guests ask about the menu in their own language and add the suggested dishes with one tap. It only suggests dishes that are on the menu, leaves out sold out ones, and leaves out dishes with an allergen the guest named, so the allergens on the menu must be right.
- **Ask your restaurant:** the owner or manager types a question about sales, dishes, guests or stock under **Ask** and gets an answer from the restaurant's own numbers.
- **Daily limit:** each restaurant gets 300 guest questions, 40 owner questions and 30 menu photos a day (`AI_MOST` in `server/ai.ts`). The public demo has its own small limit. An owner can turn the AI waiter off under **Settings**.
- **Your data at Google:** Google may use what is sent with a free key to improve its products. With a paid key it does not.

## Suggestions, forecast and winning guests back

- **Guests often add:** a dish shows what other tables ordered with it. This comes from past orders and gets better with time.
- **What to expect:** tomorrow's guests, busiest hour, sales and what to prepare, from the same weekday in past weeks. It needs a few weeks of orders.
- **Bring guests back:** choose under **Settings** after how many days a guest counts as lost and what you offer. Guests who agreed to emails get one message with a link to stop it. It needs the mailbox, see **Emails**.

## Loyalty card

Put the counter code from **Table codes** at the till. Guests scan it and get their stamp card on their own phone, with nothing to install. Staff open **Loyalty cards** and give a stamp or a reward with one tap. A bill paid at a table stamps the card by itself, and a visit cannot be stamped twice.

## A dish on the table

Guests press **See it on your table** on a dish, turn it in 3D and place it on their real table through the phone's camera. Android uses Google's viewer and iPhones use Quick Look. The dishes are the same as in **Food animations**, matched by name. The files are in `public/ar`. After changing `src/food`, make them again with `npm run ar` (needs Chrome and `playwright-core`).

## Alerts, hands-free kitchen and no internet

- **Alerts:** each person presses **Alerts** once on their own phone. They arrive even when the phone is locked. On an iPhone, add the app to the home screen first and turn alerts on from there.
- **Hands-free kitchen:** press **Hands-free** on **Kitchen**. New orders are read out, and cooks say "order 12 ready", "table 4 ready" or "order 12 five more minutes" in English. It needs Chrome, Edge or Safari, a microphone and internet.
- **No internet:** waiters can keep taking orders. Orders wait on that phone and are sent once when the internet is back. Payments, bookings and guests' own phones need the internet.

## Delivery

Turn it on under **Settings** and add the areas you reach, each with a fee and a smallest order. Guests choose between collecting and delivery on the same order page. Give each driver a login on **Team**. They see only **Deliveries** and **Shifts**. Guests pay the driver.

## Gift cards, birthdays and Google reviews

- **Gift cards:** staff take the payment and sell the card under **Gift cards**. The code can be printed or emailed. Guests can use it at the table, and it keeps what is left.
- **Birthdays:** guests tell their birthday once, on their phone. In that week a waiter sees a note on the table and can take the discount off. Guests who left an email get one message before the day, with a link to stop it.
- **Google reviews:** paste your review link under **Settings**. Every guest sees it after the meal, whatever they thought of it, because Google does not allow asking only the happy ones.
- **Order again and allergies:** both are remembered on the guest's own phone, not on the server.

## A restaurant's own web address

1. The owner types the address on **Website** and adds the two DNS lines shown there where they bought it.
2. You see the request in your admin panel. In Vercel, add the same address under **Settings, Domains** of this project.
3. Open the address once. Their website appears there, and your panel and theirs both show it as connected. Their website must be turned on.

## Charging restaurants

In your admin panel, set a monthly price for a restaurant and when the next invoice is due. Invoices and reminders are then sent by themselves. Under **How restaurants pay you**, add your bank details or a payment link. The money does not pass through this app, so press **Paid** when it has arrived.

## Emails

| Who | When |
| --- | --- |
| You, the admin | New signup, message from the home page, a trial with 3 days left |
| Owner | Signup received, approved or declined, account added, active or paused, trial longer, ending or ended |
| Owner, or the address under **Settings** | New or cancelled booking, new or cancelled takeaway order, rating of 3 stars or fewer |
| Owner, every morning | Yesterday's sales, best dishes, busiest hour, low ratings and low stock |
| Owner | Invoice and payment reminders |
| Team | New login, forgotten password, password changed |
| Guest who leaves an address | Booking confirmed, reminder, cancelled. Takeaway received, confirmed, declined, ready, receipt. Table ready. Receipt for a table. Gift card. Birthday offer. |

To turn emails on with Gmail: switch on 2-Step Verification, make an [app password](https://myaccount.google.com/apppasswords), and set `MAIL_USER` to the address and `MAIL_PASSWORD` to the app password. Then open your admin page and press **Send me a test**. Gmail limits how many emails an account can send in a day. For more, use any mail service that offers SMTP and also set `MAIL_HOST`, `MAIL_PORT` (465 by default) and `MAIL_FROM`.

Emails are queued in the database, so a mail problem never blocks a booking or an order. Failed ones are tried again, and the admin page shows why. Summaries, birthday offers, invoices, booking reminders and trial notices go out once a day at 05:00 UTC on Vercel (`crons` in `scripts/vercel.mjs`), and hourly on your own server. Set `CRON_SECRET` if only Vercel should be able to start that round. The demo restaurant never emails anybody.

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
| `GEMINI_API_KEY` | Runs the AI waiter, Ask your restaurant and menus from photos. Make one at [aistudio.google.com](https://aistudio.google.com/apikey). Without it those three are hidden. |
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
| `GEMINI_API_KEY` | Runs the AI waiter, Ask your restaurant and menus from photos. Without it those three are hidden. |
| `SITE_URL` | The address links in emails start with, such as `https://example.com`. Required for emails. |
| `SECURE_COOKIES=1` | Set this when serving over HTTPS |
| `TRUST_PROXY=1` | Set this behind a proxy such as nginx or Caddy |
| `DEMO=off` | Turns the public demo off |

Print table codes only after the site has its final address, because the address is inside each code.

## Not included yet

- Charging cards online, for guests and for restaurants. Guests ask to pay and staff record it, and you mark invoices as paid.
- Sending text or WhatsApp messages.

## Tests

`npm test`

Every server test runs twice: with the built-in database, and over the network the way Vercel reaches Supabase. To run the second kind against a real Postgres, set `TEST_DATABASE_URL` to an empty database. **Never use your live one: everything in it is wiped.** Then run `npx vitest run --project hosted --no-file-parallelism`.
