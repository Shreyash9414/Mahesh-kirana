import path from 'node:path';
import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import morgan from 'morgan';

import authRoutes from './routes/auth.js';
import productRoutes from './routes/products.js';
import settingsRoutes from './routes/settings.js';
import orderRoutes from './routes/orders.js';
import inventoryRoutes from './routes/inventory.js';
import eventRoutes from './routes/events.js';
import notificationRoutes from './routes/notifications.js';
import voiceRoutes from './routes/voice.js';
import reminderRoutes from './routes/reminders.js';
import udhaarRoutes from './routes/udhaar.js';
import smsRoutes from './routes/sms.js';
import expiryRoutes from './routes/expiry.js';
import deliveryRoutes from './routes/delivery.js';
import analyticsRoutes from './routes/analytics.js';
import supplierRoutes from './routes/suppliers.js';
import { errorHandler } from './middleware/errorHandler.js';

export function createApp() {
  const app = express();

  app.use(
    helmet({
      crossOriginResourcePolicy: { policy: 'cross-origin' },
    })
  );

  const allowedOrigins = (process.env.CLIENT_URL || 'http://localhost:5173')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);

  app.use(
    cors({
      origin(origin, callback) {
        if (!origin || allowedOrigins.includes(origin) || allowedOrigins.includes('*')) {
          return callback(null, true);
        }
        return callback(null, true);
      },
      credentials: true,
    })
  );

  if (process.env.NODE_ENV !== 'test') {
    app.use(morgan('dev'));
  }

  app.use(express.json({ limit: '2mb' }));
  app.use(express.urlencoded({ extended: true }));

  // Serve locally uploaded product images when Cloudinary is not configured
  const uploadsDir = path.resolve(process.cwd(), 'uploads');
  app.use('/uploads', express.static(uploadsDir));

  app.get('/api/health', (_req, res) => {
    res.json({ status: 'ok', store: 'Mahesh Kirana and General Store' });
  });

  app.use('/api/auth', authRoutes);
  app.use('/api/products', productRoutes);
  app.use('/api/settings', settingsRoutes);
  app.use('/api/orders', orderRoutes);
  app.use('/api/inventory', inventoryRoutes);
  app.use('/api/events', eventRoutes);
  app.use('/api/notifications', notificationRoutes);
  app.use('/api/voice', voiceRoutes);
  app.use('/api/reminders', reminderRoutes);
  app.use('/api/udhaar', udhaarRoutes);
  app.use('/api/sms', smsRoutes);
  app.use('/api/expiry', expiryRoutes);
  app.use('/api/delivery', deliveryRoutes);
  app.use('/api/analytics', analyticsRoutes);
  app.use('/api/suppliers', supplierRoutes);

  // Serve built React app in production when client/dist exists
  const clientDistPath = path.resolve(process.cwd(), '../client/dist');
  if (process.env.NODE_ENV === 'production') {
    app.use(express.static(clientDistPath));
    app.get('*', (req, res, next) => {
      if (req.path.startsWith('/api') || req.path.startsWith('/uploads')) {
        return next();
      }
      return res.sendFile(path.join(clientDistPath, 'index.html'));
    });
  }

  app.use(errorHandler);
  return app;
}

