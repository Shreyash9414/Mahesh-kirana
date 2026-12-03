import 'dotenv/config';
import http from 'node:http';
import { connectDatabase } from './config/db.js';
import { createApp } from './app.js';
import { ensureInitialAdmin, getOrCreateStoreSettings } from './utils/seed.js';
import { initSocketServer } from './utils/socket.js';
import { processDueReminders } from './routes/reminders.js';
import { processDueSmsCampaigns } from './routes/sms.js';
import { checkAndNotifyNearExpiryBatches } from './routes/expiry.js';

const PORT = Number(process.env.PORT) || 5000;

async function start() {
  try {
    await connectDatabase(process.env.MONGODB_URI);
    await getOrCreateStoreSettings();
    await ensureInitialAdmin();

    const app = createApp();
    const server = http.createServer(app);
    initSocketServer(server);

    server.listen(PORT, () => {
      console.log(`Mahesh Kirana and General Store API + Socket.IO running on port ${PORT}`);
    });

    // Check due repeat-order reminders, scheduled SMS campaigns, and near-expiry alerts every 60 seconds
    setInterval(() => {
      processDueReminders().catch(() => {});
      processDueSmsCampaigns().catch(() => {});
      checkAndNotifyNearExpiryBatches().catch(() => {});
    }, 60 * 1000);
  } catch (err) {
    console.error('Failed to start server:', err.message);
    process.exit(1);
  }
}

start();
