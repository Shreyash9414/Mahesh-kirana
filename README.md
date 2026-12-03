# Mahesh Kirana and General Store — Inventory & Local Delivery Platform

A full-stack grocery inventory, walk-in POS sync, and local online delivery web application built specifically for **Mahesh Kirana and General Store**.

## Tech Stack

- **Frontend:** React + Vite + Tailwind CSS + OpenStreetMap (Leaflet & Nominatim)
- **Backend:** Node.js + Express + Socket.IO + Web Push (`web-push`) + SSE for real-time updates
- **Database:** MongoDB Atlas (Mongoose)
- **Image Storage:** Cloudinary (with automatic local `server/uploads/` fallback during local development)
- **Authentication:** JWT + bcryptjs with Indian 10-digit mobile number validation
- **Location & Notifications:** Browser Geolocation API + OpenStreetMap + Socket.IO + Web Push API (`client/public/sw.js`)

---

## 1. Setting Up MongoDB Atlas

1. Go to [MongoDB Atlas](https://www.mongodb.com/atlas) and create a free M0 cluster.
2. Create a database user (username & password) under **Database Access**.
3. Under **Network Access**, allow your IP address (or `0.0.0.0/0` for cloud hosting).
4. Click **Connect -> Drivers**, copy your connection string, and paste it as `MONGODB_URI` in `server/.env`.

---

## 2. Setting Up Cloudinary (Product Photo Hosting)

1. Sign up for a free account at [Cloudinary](https://cloudinary.com/).
2. From your Cloudinary Dashboard, copy **Cloud Name**, **API Key**, and **API Secret**.
3. Add them to `server/.env`:
   - `CLOUDINARY_CLOUD_NAME`
   - `CLOUDINARY_API_KEY`
   - `CLOUDINARY_API_SECRET`
4. *Local development note:* If Cloudinary variables are left empty, product photos uploaded from your phone or computer are stored locally inside `server/uploads/` and served automatically.

---

## 3. Environment Configuration & Running Locally

### Backend (`server/.env`)

Copy `server/.env.example` to `server/.env`:

```bash
cp server/.env.example server/.env
```

Update `server/.env`:
- `MONGODB_URI`: Your MongoDB Atlas connection string
- `JWT_SECRET`: A strong random secret key
- `ADMIN_PHONE`: Your 10-digit shop owner mobile number
- `ADMIN_PASSWORD`: Your secure shop owner login password
- `CLOUDINARY_*`: Optional for local dev; required for persistent cloud image storage
- `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS`, `SMTP_FROM`: Optional SMTP credentials for sending Repeat Order Reminder emails
- `SMS_PROVIDER` (`msg91` or `twilio`), `SMS_SENDER_ID`, `DLT_ENTITY_ID`, `DLT_TEMPLATE_ID`, `MSG91_*` / `TWILIO_*`: Optional Indian TRAI DLT + SMS gateway credentials for Bulk Festival & Promotional SMS Campaigns (without credentials, the Customer Messages dashboard works honestly in unconfigured mode and never fakes SMS delivery)
- `GOOGLE_MAPS_API_KEY` or `ORS_API_KEY` (server) and `VITE_MAP_TILE_URL` (client): Optional production map/geocoding/routing provider keys (by default, the map uses CARTO CDN tiles instead of the rate-limited public OpenStreetMap tile server, caches resolved addresses in MongoDB `GeocodeCache`, and falls back safely on HTTP 429 without retry loops)

### Database Migration (For Existing Deployments)

If upgrading an existing Mahesh Kirana MongoDB database, run the idempotent backfill script once:

```bash
npm --prefix server run migrate
```

This adds default `translations`, `searchKeywords`, `orderSource`, `pickupSlots`, and `preferredLanguage` fields without overwriting existing records.

### Install & Start

From the project root:

```bash
npm run install:all
```

Run backend and frontend in separate terminals:

```bash
# Terminal 1 (API Server on http://localhost:5000)
npm run dev:server

# Terminal 2 (React Storefront on http://localhost:5173)
npm run dev:client
```

Run backend integration tests:

```bash
npm run test:server
```

---

## 4. Configuring Your Shop's Actual Location (2–3 km Radius)

There is **no hardcoded demo shop location**. Before accepting home delivery orders:

1. Open `/admin/login` and sign in with your `ADMIN_PHONE` and `ADMIN_PASSWORD`.
2. Go to **Location & Settings** (`/admin/settings`).
3. Click **Detect My Shop GPS** while at your store, OR search your street/area, OR click directly on the OpenStreetMap to place the pin on **Mahesh Kirana and General Store**.
4. Choose your delivery radius: **2 km** or **3 km**.
5. Set your **Delivery Fee (₹)**, **Minimum Order Value (₹)**, **Shop Phone**, **WhatsApp Number**, and optional **UPI ID**.
6. Click **Save All Settings**.

All customer delivery eligibility checks and checkout validations are enforced strictly on the backend using the Haversine distance formula. Customers outside the 2–3 km radius are shown a clear message with options to **Collect in Person (Store Pickup)** or contact the shop via **WhatsApp / Phone**.

---

## 5. Adding Products, Uploading Photos & Syncing Physical Sales

- **Add Products:** Go to **Owner Panel -> Products & Stock -> Add New Product**. You can upload product photos directly from a mobile phone camera/gallery or a computer.
- **Live Updates:** Whenever you update a photo, price, stock quantity, or availability toggle, connected customer browsers update automatically.
- **Physical Shop Sales:** When a customer buys items in person at your shop counter, open **Owner Panel -> Physical Shop Sale**, tap the items sold, and click **Record Sale & Deduct Stock**. Both physical and online inventories stay synchronized, and every change is recorded in **Inventory History**.

---

## 6. Mobile App (React Native + Expo for Android & iOS)

The complete mobile app lives in `mobile/` and connects to the same Node.js + Express + MongoDB + Cloudinary + Socket.IO backend.

### Setup & Environment Variables (`mobile/.env`)

```bash
cp mobile/.env.example mobile/.env
```

Set `EXPO_PUBLIC_API_URL` in `mobile/.env`:
- **Android Emulator:** `http://10.0.2.2:5001`
- **iOS Simulator:** `http://localhost:5001`
- **Physical Phone (Expo Go on same Wi-Fi):** `http://<YOUR_COMPUTER_LAN_IP>:5001` (also configurable inside the mobile Login screen under *Configure Backend Server URL*).

### Run the Mobile App

```bash
cd mobile
npx expo start
```

Press `a` for Android Emulator, `i` for iOS Simulator (macOS), or scan the QR code with **Expo Go** on your phone.

### Build Android APK / iOS IPA (EAS Build)

1. Install EAS CLI: `npm install -g eas-cli`
2. Configure `EXPO_PUBLIC_API_URL` to your deployed HTTPS backend URL.
3. Run `cd mobile && eas build --platform android` (or `--platform ios`).

---

## 7. Deploying the Backend & Web Storefront to Production

### Option A: Single Node.js Service (Render / Railway)
1. Build the frontend:
   ```bash
   npm run build
   ```
2. Deploy with `NODE_ENV=production`:
   - **Build Command:** `npm run install:all && npm run build`
   - **Start Command:** `npm start`
   - **Environment Variables:** Set `MONGODB_URI`, `JWT_SECRET`, `ADMIN_PHONE`, `ADMIN_PASSWORD`, `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, `CLOUDINARY_API_SECRET`, and `NODE_ENV=production`.
   - In production mode, Express serves both the `/api` backend and the compiled React app from `client/dist`.

### Option B: Separate Frontend (Vercel / Netlify) + Backend (Render / Railway)
- **Backend:** Deploy `server/` with `npm install` and `npm start`. Set `CLIENT_URL` to your frontend HTTPS origin.
- **Frontend:** Deploy `client/` with `npm run build` (publish directory `dist`) and set `VITE_API_URL` to your deployed backend HTTPS URL.

### Converting the Web App into an Android App Later
- `client/public/manifest.webmanifest` and Android PWA meta tags in `client/index.html` are pre-configured so the website can be packaged into an Android app using **Trusted Web Activity (Bubblewrap)** or **Capacitor**, in addition to the native Expo app in `mobile/`.

