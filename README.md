# Haat: MERN E-commerce Store

MongoDB + Express + React (Vite) + Node.js.

## Features
- Register / login with JWT, passwords hashed with bcrypt
- Product listing with search, category filter and price sorting
- Product page, cart (saved in the browser), checkout with delivery address
- Cash on delivery and Razorpay online payments (UPI, cards, net banking, and more)
- Server-side Razorpay payment verification; inventory is updated only after a verified payment
- Order confirmation email through Resend
- Customer order tracking with a dated status timeline updated by the admin
- My orders page for customers
- Admin panel: add / edit / delete products, view all orders, update order status

## Look and feel
The storefront uses a warm cream, forest-green, and terracotta palette with responsive product cards and checkout layouts. Seed product photos use Unsplash image URLs.

The seed script adds only missing sample products and configures the owner account; it does not delete existing customer accounts or orders.

## Folder structure
```
haat-store/
  server/   Express API + MongoDB models
  client/   React app
```

## Where data is stored

- Products, user accounts, and orders are stored in MongoDB. The active database is chosen by `MONGO_URI`; this Mac currently uses the local `haat` database under `~/.local/share/haat-mongodb/`.
- After deployment, set `MONGO_URI` to MongoDB Atlas so all devices and the hosted API share the same database.
- Each browser stores its own cart in browser local storage, so a cart does not automatically appear on another device. Sign-in uses an HttpOnly session cookie.

## Run on your computer

You need Node.js 18+ and MongoDB (local install, or a free MongoDB Atlas cluster).

**1. Backend**
```
cd server
npm install
cp .env.example .env      (Windows: copy .env.example .env)
```
Open `.env` and set `MONGO_URI`, a private random `JWT_SECRET` of at least 32 bytes, `ADMIN_EMAIL`, an `ADMIN_PASSWORD` of 16–72 bytes, and a private `ADMIN_ACCESS_CODE` of at least 24 bytes. Use unique values and keep them only in the ignored environment file. Set `AUTH_DEMO_OTP=true` only for local testing without an email provider. Then run:
```
npm run seed              (adds any missing sample products and configures the owner account)
npm run dev               (API on the configured PORT, 5001 in the example)
```

**2. Frontend** (new terminal)
```
cd client
npm install
npm run dev               (opens on http://localhost:5173; uses VITE_API_PROXY)
```

For other devices **on the same Wi-Fi**, keep both servers and MongoDB running and open `http://YOUR-COMPUTER-LAN-IP:5173` (or the port Vite prints if 5173 is occupied) on that device. Vite listens on all network interfaces; find the computer's LAN IP in System Settings > Wi-Fi > Details. Both devices must use the same local network. This is temporary local-network access, not an internet deployment.

Customer accounts support email-code sign-in, password reset, and an optional 30-day “Remember me” session. The same sign-in form serves customers and the store owner: the configured owner email and owner password advance to a private access-code prompt; a separate customer password for that email opens the regular customer account. The owner can create that customer password once from the sign-in page after verifying the owner password and private access code. Later password changes use “Forgot password?” and email verification; this does not change the owner password. For local OTP testing without email, the code is printed in the backend terminal when `AUTH_DEMO_OTP=true`; never enable this mode in production. Production OTP delivery requires Resend configuration.

Store-owner access requires the configured owner email (`ADMIN_EMAIL`), its account password, and the separate private `ADMIN_ACCESS_CODE`. Admin authorization is additionally restricted to the configured owner email and an admin-role session; the customer session for the same email cannot use admin APIs. Keep all secrets in the ignored server environment file or the deployment host's secret settings; never put real credentials in documentation or frontend variables.

### Payment and email provider setup

The store remains usable with cash on delivery if online-payment credentials are not configured. To enable online payments:
1. Create a Razorpay account and get **test** API keys from Account & Settings > API Keys.
2. Set `RAZORPAY_KEY_ID` and `RAZORPAY_KEY_SECRET` on the backend. The secret key must never be added to the frontend or committed.
3. Configure a Razorpay webhook for `payment.captured` at `https://YOUR-API/api/orders/razorpay/webhook`. Set its signing secret as `RAZORPAY_WEBHOOK_SECRET` on the backend.
4. Complete a test payment before switching to live Razorpay keys. Razorpay onboarding/activation may be required to accept live payments.

To send order emails:
1. Create a Resend account, add and verify a sending domain, and create an API key.
2. Set `RESEND_API_KEY` and `RESEND_FROM` on the backend. `RESEND_FROM` must use an address on the verified domain.

Do not share or commit provider secrets. Keep them in untracked local `.env` files or the hosting provider's secret environment-variable settings.

## Deploy for free

### Step 1: Database (MongoDB Atlas)
1. Create a free account at mongodb.com/atlas and create a free M0 cluster.
2. Database Access: add a user with a password.
3. Network Access: use Atlas private networking or restrict the allowlist to your backend host's current outbound IP ranges. Avoid `0.0.0.0/0` when narrower access is available.
4. Connect > Drivers: copy the connection string. Replace `<password>` and add the database name:
   `mongodb+srv://USER:PASSWORD@cluster0.xxxxx.mongodb.net/haat`
5. To load sample products into Atlas, put that string in `server/.env` as `MONGO_URI`, configure the private owner credentials, explicitly set `ALLOW_PRODUCTION_SEED=true`, and run `npm run seed` once from your computer. The script does not delete existing users or orders.

### Step 2: Push to GitHub
```
cd haat-store
git init
git add .
git commit -m "Haat store"
```
Create an empty repository on GitHub, then run the `git remote add origin ...` and `git push -u origin main` commands GitHub shows you.

### Step 3: Backend on Render
1. render.com > New > Web Service > connect your GitHub repo.
2. Root Directory: `server`
3. Build Command: `npm install`   Start Command: `npm start`
4. Environment variables:
   - `MONGO_URI` = your Atlas string
   - `JWT_SECRET` = a long random string
   - `ADMIN_EMAIL` = the owner email used when seeding Atlas
   - `ADMIN_ACCESS_CODE` = a private random code of at least 24 bytes
   - `PORT` = leave unset; Render supplies it
   - `CLIENT_URL` = set to the Vercel URL after step 5
   - `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`, `RAZORPAY_WEBHOOK_SECRET` = Razorpay test credentials/secrets
   - `RESEND_API_KEY`, `RESEND_FROM` = Resend credentials and verified sender
   - `AUTH_DEMO_OTP` = leave unset/false in production
   - `ALLOW_PRODUCTION_SEED` = leave unset/false after the initial seed
5. Deploy. Open `https://YOUR-API.onrender.com/api/health`. It should show `{"ok":true}`.
   (Free Render services sleep after inactivity, so the first request can take about 50 seconds.)

### Step 4: Frontend on Vercel
1. vercel.com > Add New > Project > import the same repo.
2. Root Directory: `client`. Framework preset: Vite.
3. Environment variable: `VITE_API_URL` = `https://YOUR-API.onrender.com` (no trailing slash).
4. Deploy. You get a URL like `https://haat-store.vercel.app`.

### Step 5: Connect them
Go back to Render > Environment and set `CLIENT_URL` to your Vercel URL (no trailing slash). Save; Render redeploys. The store is now publicly reachable from other devices over the internet. Configure the Razorpay webhook using the deployed API address.

The local `haat` MongoDB database on this Mac is not automatically copied to Atlas. Seed the Atlas database as described in step 1. When deployment is complete, the Vercel URL is the shared address to open on phones and other computers.

## API summary
| Method | Route | Access |
|---|---|---|
| POST | /api/auth/register, /api/auth/login | public |
| GET | /api/products, /api/products/:id, /api/products/categories | public |
| POST/PUT/DELETE | /api/products | admin |
| POST | /api/orders | logged in |
| GET | /api/orders/payment-config | public |
| POST | /api/orders/:id/verify-payment | logged in |
| DELETE | /api/orders/:id/pending-payment | logged in |
| POST | /api/orders/razorpay/webhook | Razorpay webhook |
| GET | /api/orders/mine | logged in |
| GET | /api/orders | admin |
| PUT | /api/orders/:id/status | admin |

## Common problems
- **"Could not load products"**: backend not running, or `VITE_API_URL` / `CLIENT_URL` is wrong.
- **MongoDB connection failed**: check `MONGO_URI`, the Atlas password, and the Network Access rule.
- **Online payment is unavailable**: set both Razorpay API keys on the backend and restart/redeploy it.
- **Admin seed requires credentials**: set `ADMIN_EMAIL` and a unique `ADMIN_PASSWORD` of 16–72 bytes in `server/.env` before running the seed script.
- **Order email was not sent**: check `RESEND_API_KEY`, `RESEND_FROM`, and that the sender domain is verified in Resend.
- **Page not found on refresh (Vercel)**: `client/vercel.json` already handles this; make sure it was committed.
