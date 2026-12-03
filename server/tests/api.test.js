import test from 'node:test';
import assert from 'node:assert/strict';
import mongoose from 'mongoose';
import request from 'supertest';
import { MongoMemoryServer } from 'mongodb-memory-server';

import { createApp } from '../src/app.js';
import { ensureInitialAdmin, getOrCreateStoreSettings } from '../src/utils/seed.js';
import { Product } from '../src/models/Product.js';
import { InventoryLog } from '../src/models/InventoryLog.js';
import { Notification } from '../src/models/Notification.js';
import { GeocodeCache } from '../src/models/GeocodeCache.js';
import { resetMapServiceCachesForTest } from '../src/utils/mapService.js';

let mongod;
let app;
let adminToken;
let customerToken;
let productId;

test.before(async () => {
  process.env.JWT_SECRET = 'test-secret-key';
  process.env.ADMIN_PHONE = '9876543210';
  process.env.ADMIN_PASSWORD = 'AdminPassword@123';

  mongod = await MongoMemoryServer.create();
  await mongoose.connect(mongod.getUri());
  await getOrCreateStoreSettings();
  await ensureInitialAdmin();
  app = createApp();
});

test.after(async () => {
  await mongoose.disconnect();
  if (mongod) await mongod.stop();
});

test('1. Store settings start without hardcoded shop coordinates', async () => {
  const res = await request(app).get('/api/settings');
  assert.equal(res.status, 200);
  assert.equal(res.body.settings.shopName, 'Mahesh Kirana and General Store');
  assert.equal(res.body.settings.isLocationConfigured, false);
  assert.equal(res.body.settings.shopLocation.latitude, null);
  assert.equal(res.body.settings.shopLocation.longitude, null);
});

test('2. Admin login & customer registration validate Indian mobile numbers', async () => {
  const adminRes = await request(app).post('/api/auth/login').send({
    phone: '+91 98765 43210',
    password: 'AdminPassword@123',
    adminOnly: true,
  });
  assert.equal(adminRes.status, 200);
  assert.ok(adminRes.body.token);
  assert.equal(adminRes.body.user.role, 'admin');
  adminToken = adminRes.body.token;

  const badCust = await request(app).post('/api/auth/register').send({
    name: 'Test User',
    phone: '12345',
    password: 'password123',
  });
  assert.equal(badCust.status, 400);

  const custRes = await request(app).post('/api/auth/register').send({
    name: 'Rahul Sharma',
    phone: '9820012345',
    password: 'password123',
  });
  assert.equal(custRes.status, 201);
  assert.ok(custRes.body.token);
  assert.equal(custRes.body.user.phone, '9820012345');
  customerToken = custRes.body.token;
});

test('3. Admin configures actual shop location, 2 km radius, delivery fee, and min order', async () => {
  // Using coordinates for testing distance math configured dynamically via admin API
  const res = await request(app)
    .put('/api/settings')
    .set('Authorization', `Bearer ${adminToken}`)
    .send({
      shopLocation: {
        latitude: 19.076,
        longitude: 72.8777,
        addressText: 'Shop 4, Main Market Road',
        landmark: 'Near City Temple',
      },
      deliveryRadiusKm: 2,
      deliveryFee: 25,
      minOrderValue: 100,
      contactPhone: '9876543210',
      whatsappNumber: '9876543210',
    });

  assert.equal(res.status, 200);
  assert.equal(res.body.settings.isLocationConfigured, true);
  assert.equal(res.body.settings.deliveryRadiusKm, 2);
  assert.equal(res.body.settings.deliveryFee, 25);
  assert.equal(res.body.settings.minOrderValue, 100);
});

test('4. Admin adds product, adjusts stock, and prevents negative stock', async () => {
  const createRes = await request(app)
    .post('/api/products')
    .set('Authorization', `Bearer ${adminToken}`)
    .field('name', 'Aashirvaad Whole Wheat Atta')
    .field('category', 'Groceries')
    .field('price', '240')
    .field('unit', '5 kg')
    .field('stock', '10')
    .field('lowStockThreshold', '3')
    .field('sku', 'ATTA-5KG');

  assert.equal(createRes.status, 201);
  productId = createRes.body.product._id;
  assert.equal(createRes.body.product.stockStatus, 'In Stock');

  const negRes = await request(app)
    .patch(`/api/products/${productId}/stock`)
    .set('Authorization', `Bearer ${adminToken}`)
    .send({ delta: -15 });
  assert.equal(negRes.status, 400);

  const decRes = await request(app)
    .patch(`/api/products/${productId}/stock`)
    .set('Authorization', `Bearer ${adminToken}`)
    .send({ delta: -2, note: 'Damaged pack' });
  assert.equal(decRes.status, 200);
  assert.equal(decRes.body.product.stock, 8);
});

test('5. Backend enforces 2 km delivery radius and allows pickup outside radius', async () => {
  // ~5 km away from (19.076, 72.8777)
  const farCheck = await request(app).post('/api/settings/check-delivery').send({
    latitude: 19.12,
    longitude: 72.8777,
  });
  assert.equal(farCheck.status, 200);
  assert.equal(farCheck.body.eligible, false);
  assert.ok(farCheck.body.distanceKm > 2);

  // Delivery order outside radius MUST fail on backend
  const farOrder = await request(app)
    .post('/api/orders')
    .set('Authorization', `Bearer ${customerToken}`)
    .send({
      customerName: 'Rahul Sharma',
      customerPhone: '9820012345',
      fulfillmentType: 'delivery',
      deliveryAddress: { fullAddress: 'Flat 101, Far Residency' },
      customerLocation: { latitude: 19.12, longitude: 72.8777 },
      items: [{ productId, quantity: 1 }],
      paymentMethod: 'COD',
    });
  assert.equal(farOrder.status, 403);
  assert.equal(farOrder.body.code, 'OUTSIDE_DELIVERY_RADIUS');

  // Store pickup works even when outside radius
  const pickupOrder = await request(app)
    .post('/api/orders')
    .set('Authorization', `Bearer ${customerToken}`)
    .send({
      customerName: 'Rahul Sharma',
      customerPhone: '9820012345',
      fulfillmentType: 'pickup',
      items: [{ productId, quantity: 1 }],
      paymentMethod: 'COD',
    });
  assert.equal(pickupOrder.status, 201);
  assert.equal(pickupOrder.body.order.deliveryFee, 0);
  assert.equal(pickupOrder.body.order.totalAmount, 240);
});

test('6. Online order reserves stock, prevents over-ordering, and cancellation restores stock once', async () => {
  // Current stock is 7 (8 - 1 from pickupOrder)
  const overOrder = await request(app)
    .post('/api/orders')
    .set('Authorization', `Bearer ${customerToken}`)
    .send({
      customerName: 'Rahul Sharma',
      customerPhone: '9820012345',
      fulfillmentType: 'delivery',
      deliveryAddress: { fullAddress: 'Near Main Market, Building 2' },
      customerLocation: { latitude: 19.08, longitude: 72.8777 }, // ~0.44 km away
      items: [{ productId, quantity: 10 }],
      paymentMethod: 'COD',
    });
  assert.equal(overOrder.status, 400);

  const validOrder = await request(app)
    .post('/api/orders')
    .set('Authorization', `Bearer ${customerToken}`)
    .send({
      customerName: 'Rahul Sharma',
      customerPhone: '9820012345',
      fulfillmentType: 'delivery',
      deliveryAddress: { fullAddress: 'Near Main Market, Building 2' },
      customerLocation: { latitude: 19.08, longitude: 72.8777 },
      items: [{ productId, quantity: 5 }],
      paymentMethod: 'COD',
    });
  assert.equal(validOrder.status, 201);
  assert.equal(validOrder.body.order.deliveryFee, 25);
  assert.equal(validOrder.body.order.totalAmount, 240 * 5 + 25);

  let prod = await Product.findById(productId);
  assert.equal(prod.stock, 2);
  assert.equal(prod.stockStatus, 'Low Stock');

  const cancelRes = await request(app)
    .post(`/api/orders/${validOrder.body.order._id}/cancel`)
    .set('Authorization', `Bearer ${customerToken}`)
    .send({ reason: 'Changed mind' });
  assert.equal(cancelRes.status, 200);
  assert.equal(cancelRes.body.order.status, 'cancelled');

  prod = await Product.findById(productId);
  assert.equal(prod.stock, 7);

  // Second cancel should fail and never double-restore stock
  const secondCancel = await request(app)
    .post(`/api/orders/${validOrder.body.order._id}/cancel`)
    .set('Authorization', `Bearer ${customerToken}`)
    .send({});
  assert.equal(secondCancel.status, 400);

  prod = await Product.findById(productId);
  assert.equal(prod.stock, 7);
});

test('7. Physical shop POS sale reduces stock and writes InventoryLog', async () => {
  const posRes = await request(app)
    .post('/api/inventory/physical-sales')
    .set('Authorization', `Bearer ${adminToken}`)
    .send({
      items: [{ productId, quantity: 2 }],
      paymentMethod: 'Cash',
      note: 'Counter customer',
    });
  assert.equal(posRes.status, 201);
  assert.equal(posRes.body.sale.totalAmount, 480);

  const prod = await Product.findById(productId);
  assert.equal(prod.stock, 5);

  const logs = await InventoryLog.find({ product: productId });
  assert.ok(logs.some((l) => l.action === 'physical_sale' && l.quantityChange === -2));
});

test('8. 3 km eligibility messages, all order stage notifications, and Web Push subscriptions', async () => {
  // Update radius to 3 km and check eligibility responses
  await request(app)
    .put('/api/settings')
    .set('Authorization', `Bearer ${adminToken}`)
    .send({ deliveryRadiusKm: 3, estimatedDeliveryTime: '20–30 minutes' });

  const inside = await request(app).post('/api/settings/check-delivery').send({
    latitude: 19.08,
    longitude: 72.8777,
  });
  assert.equal(inside.status, 200);
  assert.equal(inside.body.eligible, true);
  assert.equal(
    inside.body.message,
    'Great! Mahesh Kirana and General Store delivers to your location.'
  );
  assert.equal(inside.body.estimatedDeliveryTime, '20–30 minutes');

  const outside = await request(app).post('/api/settings/check-delivery').send({
    latitude: 19.12,
    longitude: 72.8777,
  });
  assert.equal(outside.status, 200);
  assert.equal(outside.body.eligible, false);
  assert.equal(
    outside.body.message,
    'Sorry, Mahesh Kirana and General Store currently delivers only within 3 km of our shop.'
  );

  // VAPID public key and push subscription
  const vapidRes = await request(app).get('/api/notifications/vapid-public-key');
  assert.equal(vapidRes.status, 200);
  assert.ok(vapidRes.body.publicKey);

  const subRes = await request(app)
    .post('/api/notifications/subscribe')
    .set('Authorization', `Bearer ${customerToken}`)
    .send({
      endpoint: 'https://push.example.test/sub/123',
      keys: { p256dh: 'test-p256dh-key', auth: 'test-auth-key' },
    });
  assert.equal(subRes.status, 201);

  // Place order & progress through all delivery stages
  const orderRes = await request(app)
    .post('/api/orders')
    .set('Authorization', `Bearer ${customerToken}`)
    .send({
      customerName: 'Rahul Sharma',
      customerPhone: '9820012345',
      fulfillmentType: 'delivery',
      deliveryAddress: { fullAddress: 'Flat 202, Green Park' },
      customerLocation: { latitude: 19.08, longitude: 72.8777 },
      items: [{ productId, quantity: 1 }],
      paymentMethod: 'COD',
    });
  assert.equal(orderRes.status, 201);
  assert.equal(orderRes.body.order.estimatedDeliveryTime, '20–30 minutes');

  const orderId = orderRes.body.order._id;
  for (const nextStatus of [
    'accepted',
    'preparing',
    'ready_for_delivery',
    'out_for_delivery',
    'delivered',
  ]) {
    const stepRes = await request(app)
      .patch(`/api/orders/${orderId}/status`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ status: nextStatus });
    assert.equal(stepRes.status, 200);
  }

  const custNotifsRes = await request(app)
    .get('/api/notifications')
    .set('Authorization', `Bearer ${customerToken}`);
  assert.equal(custNotifsRes.status, 200);
  const stages = custNotifsRes.body.notifications.map((n) => n.stage);
  assert.ok(stages.includes('placed'));
  assert.ok(stages.includes('accepted'));
  assert.ok(stages.includes('preparing'));
  assert.ok(stages.includes('ready_for_delivery'));
  assert.ok(stages.includes('out_for_delivery'));
  assert.ok(stages.includes('delivered'));

  const adminNotifs = await Notification.find({ recipientRole: 'admin', stage: 'new_order' });
  assert.ok(adminNotifs.length >= 1);

  // Expo Push token registration for React Native mobile app
  const expoTokenRes = await request(app)
    .post('/api/notifications/expo-token')
    .set('Authorization', `Bearer ${customerToken}`)
    .send({ token: 'ExponentPushToken[test-device-123]', platform: 'android' });
  assert.equal(expoTokenRes.status, 201);
  assert.equal(expoTokenRes.body.expoToken.token, 'ExponentPushToken[test-device-123]');
});

test('9. WhatsApp order integration prevents duplicate submissions and records orderSource', async () => {
  // Restock product first so we have plenty for remaining tests
  await request(app)
    .patch(`/api/products/${productId}/stock`)
    .set('Authorization', `Bearer ${adminToken}`)
    .send({ delta: 20 });

  const waHash = 'delivery::test:1::flat-202';
  const first = await request(app)
    .post('/api/orders')
    .set('Authorization', `Bearer ${customerToken}`)
    .send({
      customerName: 'Rahul Sharma',
      customerPhone: '9820012345',
      fulfillmentType: 'delivery',
      orderSource: 'whatsapp',
      whatsappSubmissionHash: waHash,
      deliveryAddress: { fullAddress: 'Flat 202, Green Park' },
      customerLocation: { latitude: 19.08, longitude: 72.8777 },
      items: [{ productId, quantity: 1 }],
    });
  assert.equal(first.status, 201);
  assert.equal(first.body.order.orderSource, 'whatsapp');

  const dup = await request(app)
    .post('/api/orders')
    .set('Authorization', `Bearer ${customerToken}`)
    .send({
      customerName: 'Rahul Sharma',
      customerPhone: '9820012345',
      fulfillmentType: 'delivery',
      orderSource: 'whatsapp',
      whatsappSubmissionHash: waHash,
      deliveryAddress: { fullAddress: 'Flat 202, Green Park' },
      customerLocation: { latitude: 19.08, longitude: 72.8777 },
      items: [{ productId, quantity: 1 }],
    });
  assert.equal(dup.status, 200);
  assert.equal(dup.body.deduplicated, true);
  assert.equal(dup.body.order._id, first.body.order._id);

  // Admin records a WhatsApp order
  const adminWa = await request(app)
    .post('/api/orders/whatsapp-admin')
    .set('Authorization', `Bearer ${adminToken}`)
    .send({
      customerName: 'Rahul Sharma',
      customerPhone: '9820012345',
      fulfillmentType: 'pickup',
      items: [{ productId, quantity: 1 }],
      whatsappSubmissionHash: 'admin-wa-001',
    });
  assert.equal(adminWa.status, 201);
  assert.equal(adminWa.body.order.orderSource, 'whatsapp');
});

test('10. Multilingual product translations, search, and Marathi/Hindi voice parsing', async () => {
  const riceRes = await request(app)
    .post('/api/products')
    .set('Authorization', `Bearer ${adminToken}`)
    .field('name', 'Basmati Rice')
    .field('category', 'Groceries')
    .field('price', '120')
    .field('unit', '1 kg')
    .field('stock', '15');
  assert.equal(riceRes.status, 201);
  const riceId = riceRes.body.product._id;

  const transRes = await request(app)
    .patch(`/api/products/${riceId}/translations`)
    .set('Authorization', `Bearer ${adminToken}`)
    .send({
      translations: {
        hi: { name: 'बासमती चावल', description: 'शुद्ध बासमती चावल' },
        mr: { name: 'बासमती तांदूळ', description: 'उत्तम बासमती तांदूळ' },
      },
      searchKeywords: ['chawal', 'tandul', 'taandul'],
    });
  assert.equal(transRes.status, 200);
  assert.equal(transRes.body.product.translations.mr.name, 'बासमती तांदूळ');

  const marathiSearch = await request(app).get(
    `/api/products?search=${encodeURIComponent('तांदूळ')}`
  );
  assert.equal(marathiSearch.status, 200);
  assert.ok(marathiSearch.body.products.some((p) => p._id === riceId));

  const hindiVoice = await request(app)
    .post('/api/voice/parse')
    .send({ transcript: 'मुझे एक किलो चावल चाहिए', language: 'hi' });
  assert.equal(hindiVoice.status, 200);
  assert.ok(hindiVoice.body.matches.some((m) => m.product._id === riceId && m.suggestedQuantity === 1));

  const marathiVoice = await request(app)
    .post('/api/voice/parse')
    .send({ transcript: 'मला एक किलो तांदूळ पाहिजे', language: 'mr' });
  assert.equal(marathiVoice.status, 200);
  assert.ok(marathiVoice.body.matches.some((m) => m.product._id === riceId));

  const analyticsRes = await request(app)
    .get('/api/voice/analytics')
    .set('Authorization', `Bearer ${adminToken}`);
  assert.equal(analyticsRes.status, 200);
  assert.ok(analyticsRes.body.totalSearches >= 2);
});

test('11. Repeat order reminders notify due items without placing automatic orders', async () => {
  const pastDueDate = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();
  const remRes = await request(app)
    .post('/api/reminders')
    .set('Authorization', `Bearer ${customerToken}`)
    .send({
      title: 'Weekly Atta',
      items: [{ productId, quantity: 1 }],
      frequency: 'weekly',
      nextReminderDate: pastDueDate,
    });
  assert.equal(remRes.status, 201);
  const remId = remRes.body.reminder._id;

  const pauseRes = await request(app)
    .patch(`/api/reminders/${remId}`)
    .set('Authorization', `Bearer ${customerToken}`)
    .send({ status: 'paused' });
  assert.equal(pauseRes.body.reminder.status, 'paused');

  await request(app)
    .patch(`/api/reminders/${remId}`)
    .set('Authorization', `Bearer ${customerToken}`)
    .send({ status: 'active', nextReminderDate: pastDueDate });

  const procRes = await request(app)
    .post('/api/reminders/process-due')
    .set('Authorization', `Bearer ${adminToken}`);
  assert.equal(procRes.status, 200);
  assert.ok(procRes.body.processedCount >= 1);

  const myRem = await request(app)
    .get('/api/reminders/my')
    .set('Authorization', `Bearer ${customerToken}`);
  assert.equal(myRem.status, 200);
  assert.ok(myRem.body.reminders.length >= 1);
});

test('12. Digital Udhaar Ledger enforces admin-only writes, idempotency, and CSV export', async () => {
  const custAttempt = await request(app)
    .get('/api/udhaar/accounts')
    .set('Authorization', `Bearer ${customerToken}`);
  assert.equal(custAttempt.status, 403);

  const custList = await request(app)
    .get('/api/udhaar/customers?search=9820012345')
    .set('Authorization', `Bearer ${adminToken}`);
  assert.equal(custList.status, 200);
  const custId = custList.body.customers[0]._id;

  const approveRes = await request(app)
    .post('/api/udhaar/accounts')
    .set('Authorization', `Bearer ${adminToken}`)
    .send({ customerId: custId, creditLimit: 2000, creditApproved: true });
  assert.equal(approveRes.status, 201);
  const accId = approveRes.body.account._id;

  const creditTx = await request(app)
    .post(`/api/udhaar/accounts/${accId}/transactions`)
    .set('Authorization', `Bearer ${adminToken}`)
    .send({
      type: 'credit_purchase',
      amount: 500,
      note: 'Monthly grocery credit',
      idempotencyKey: 'tx-credit-1',
    });
  assert.equal(creditTx.status, 201);
  assert.equal(creditTx.body.account.outstandingBalance, 500);

  const payTx = await request(app)
    .post(`/api/udhaar/accounts/${accId}/transactions`)
    .set('Authorization', `Bearer ${adminToken}`)
    .send({
      type: 'payment',
      amount: 200,
      paymentMethod: 'UPI',
      idempotencyKey: 'tx-pay-1',
    });
  assert.equal(payTx.status, 201);
  assert.equal(payTx.body.account.outstandingBalance, 300);

  // Duplicate idempotencyKey must NOT deduct twice
  const dupPay = await request(app)
    .post(`/api/udhaar/accounts/${accId}/transactions`)
    .set('Authorization', `Bearer ${adminToken}`)
    .send({
      type: 'payment',
      amount: 200,
      paymentMethod: 'UPI',
      idempotencyKey: 'tx-pay-1',
    });
  assert.equal(dupPay.status, 200);
  assert.equal(dupPay.body.deduplicated, true);
  assert.equal(dupPay.body.account.outstandingBalance, 300);

  const myUdhaar = await request(app)
    .get('/api/udhaar/my')
    .set('Authorization', `Bearer ${customerToken}`);
  assert.equal(myUdhaar.status, 200);
  assert.equal(myUdhaar.body.account.outstandingBalance, 300);

  const reqRes = await request(app)
    .post('/api/udhaar/my/requests')
    .set('Authorization', `Bearer ${customerToken}`)
    .send({
      requestType: 'payment_confirmation',
      amount: 300,
      message: 'Paid ₹300 via UPI ref 998877',
    });
  assert.equal(reqRes.status, 201);

  const csvRes = await request(app)
    .get('/api/udhaar/export/csv')
    .set('Authorization', `Bearer ${adminToken}`);
  assert.equal(csvRes.status, 200);
  assert.ok(csvRes.text.includes('Receipt Number'));
});

test('13. Store pickup generates unique pickupCode and verifies before collection', async () => {
  const pickupRes = await request(app)
    .post('/api/orders')
    .set('Authorization', `Bearer ${customerToken}`)
    .send({
      customerName: 'Rahul Sharma',
      customerPhone: '9820012345',
      fulfillmentType: 'pickup',
      items: [{ productId, quantity: 1 }],
      paymentMethod: 'COD',
    });
  assert.equal(pickupRes.status, 201);
  assert.ok(pickupRes.body.order.pickupCode.startsWith('PK-'));
  const orderId = pickupRes.body.order._id;
  const code = pickupRes.body.order.pickupCode;

  const badVerify = await request(app)
    .post(`/api/orders/${orderId}/verify-pickup`)
    .set('Authorization', `Bearer ${adminToken}`)
    .send({ pickupCode: 'PK-0000' });
  assert.equal(badVerify.status, 400);

  const okVerify = await request(app)
    .post(`/api/orders/${orderId}/verify-pickup`)
    .set('Authorization', `Bearer ${adminToken}`)
    .send({ pickupCode: code });
  assert.equal(okVerify.status, 200);
  assert.equal(okVerify.body.order.status, 'delivered');
  assert.ok(okVerify.body.order.pickupVerifiedAt);
});

test('14. Map service caches geocoding, suppresses 429 retries, and serves saved-coordinate road routes', async () => {
  resetMapServiceCachesForTest();
  await GeocodeCache.create({
    normalizedQuery: 'dadar west, mumbai',
    found: true,
    latitude: 19.0178,
    longitude: 72.8478,
    displayName: 'Dadar West, Mumbai, Maharashtra',
    provider: 'cache',
  });

  // Cached lookup must succeed without any external fetch call
  const cachedRes = await request(app)
    .post('/api/settings/geocode')
    .send({ address: '  Dadar West,   Mumbai ' });
  assert.equal(cachedRes.status, 200);
  assert.equal(cachedRes.body.found, true);
  assert.equal(cachedRes.body.cached, true);
  assert.equal(cachedRes.body.latitude, 19.0178);

  // Verify 429 response is never retried and immediately triggers cooldown
  const originalFetch = globalThis.fetch;
  let fetchCalls = 0;
  globalThis.fetch = async (url) => {
    const strUrl = String(url);
    if (strUrl.includes('nominatim') || strUrl.includes('osrm')) {
      fetchCalls += 1;
      return new Response('Too Many Requests', { status: 429 });
    }
    return originalFetch(url);
  };

  try {
    const rateLimited = await request(app)
      .post('/api/settings/geocode')
      .send({ address: 'Unknown Rate Limited Street 999' });
    assert.equal(rateLimited.status, 429);
    assert.equal(fetchCalls, 1);

    // Second request during cooldown should NOT call external API again
    const duringCooldown = await request(app)
      .post('/api/settings/geocode')
      .send({ address: 'Another Uncached Street 888' });
    assert.equal(duringCooldown.status, 429);
    assert.equal(fetchCalls, 1);

    // Admin road route uses saved shop & customer coordinates (falls back cleanly on 429)
    const delivOrder = await request(app)
      .post('/api/orders')
      .set('Authorization', `Bearer ${customerToken}`)
      .send({
        customerName: 'Rahul Sharma',
        customerPhone: '9820012345',
        fulfillmentType: 'delivery',
        deliveryAddress: { fullAddress: 'Main Road, Mumbai' },
        customerLocation: { latitude: 19.082, longitude: 72.881 },
        items: [{ productId, quantity: 1 }],
      });
    assert.equal(delivOrder.status, 201);

    const routeRes = await request(app)
      .get(`/api/orders/${delivOrder.body.order._id}/route`)
      .set('Authorization', `Bearer ${adminToken}`);
    assert.equal(routeRes.status, 200);
    assert.equal(routeRes.body.route.origin.latitude, 19.076);
    assert.equal(routeRes.body.route.destination.latitude, 19.082);
    assert.ok(routeRes.body.route.geometry.length >= 2);
    assert.ok(routeRes.body.route.googleMapsUrl.includes('19.076,72.8777'));
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('15. Bulk SMS consent defaults false, enforces RBAC, refuses unconfigured simulation, sends when configured, and honours unsubscribe', async () => {
  // Default registration keeps smsConsent = false
  const noOptRes = await request(app).post('/api/auth/register').send({
    name: 'Opted Out Priya',
    phone: '9820099222',
    password: 'Password@123',
  });
  assert.equal(noOptRes.status, 201);
  assert.equal(noOptRes.body.user.smsConsent, false);

  // Explicit opt-in registration
  const optInRes = await request(app).post('/api/auth/register').send({
    name: 'Opted In Amit',
    phone: '9820099111',
    password: 'Password@123',
    smsConsent: true,
  });
  assert.equal(optInRes.status, 201);
  assert.equal(optInRes.body.user.smsConsent, true);
  assert.ok(optInRes.body.user.smsUnsubscribeToken);

  // Customer cannot access admin SMS endpoints
  const customerBlocked = await request(app)
    .get('/api/sms/status')
    .set('Authorization', `Bearer ${optInRes.body.token}`);
  assert.equal(customerBlocked.status, 403);

  // Admin checks templates & unconfigured gateway status
  const statusRes = await request(app)
    .get('/api/sms/status')
    .set('Authorization', `Bearer ${adminToken}`);
  assert.equal(statusRes.status, 200);
  assert.equal(statusRes.body.configured, false);
  assert.ok(statusRes.body.templates.some((t) => t.id === 'diwali'));

  // Recipient preview strictly excludes non-opt-in customers
  const previewRes = await request(app)
    .post('/api/sms/preview-recipients')
    .set('Authorization', `Bearer ${adminToken}`)
    .send({ targetAudience: 'all_opted_in' });
  assert.equal(previewRes.status, 200);
  assert.equal(previewRes.body.count, 1);
  assert.equal(previewRes.body.recipients[0].phone, '9820099111');
  assert.ok(previewRes.body.excludedNonOptInCount >= 2);

  // Unconfigured SMS send refuses to simulate delivery
  const unconfigRes = await request(app)
    .post('/api/sms/campaigns')
    .set('Authorization', `Bearer ${adminToken}`)
    .send({
      title: 'Diwali Preview Test',
      category: 'festival',
      message: 'Happy Diwali from Mahesh Kirana and General Store!',
      targetAudience: 'all_opted_in',
      mode: 'send_now',
      submissionKey: 'sms-unconfig-1',
    });
  assert.equal(unconfigRes.status, 503);
  assert.equal(unconfigRes.body.configured, false);
  assert.equal(unconfigRes.body.campaign.status, 'unconfigured');
  assert.equal(unconfigRes.body.campaign.sentCount, 0);

  // Mock configured MSG91 + TRAI DLT credentials
  const prevEnv = {
    SMS_PROVIDER: process.env.SMS_PROVIDER,
    MSG91_AUTH_KEY: process.env.MSG91_AUTH_KEY,
    MSG91_SENDER_ID: process.env.MSG91_SENDER_ID,
    DLT_ENTITY_ID: process.env.DLT_ENTITY_ID,
    DLT_TEMPLATE_ID: process.env.DLT_TEMPLATE_ID,
  };
  process.env.SMS_PROVIDER = 'msg91';
  process.env.MSG91_AUTH_KEY = 'test-msg91-key';
  process.env.MSG91_SENDER_ID = 'MKIRAN';
  process.env.DLT_ENTITY_ID = '1101999999999999999';
  process.env.DLT_TEMPLATE_ID = '1107999999999999999';

  const originalFetch = globalThis.fetch;
  let providerCalls = 0;
  globalThis.fetch = async (url, init) => {
    if (String(url).startsWith('https://control.msg91.com/')) {
      providerCalls += 1;
      return new Response(JSON.stringify({ type: 'success', request_id: 'msg91-req-123' }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    }
    return originalFetch(url, init);
  };

  try {
    const sendRes = await request(app)
      .post('/api/sms/campaigns')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        title: 'Diwali Live Offer',
        category: 'festival',
        festivalKey: 'diwali',
        message: 'Happy Diwali! Sweets & dry fruits are in stock at Mahesh Kirana and General Store.',
        targetAudience: 'all_opted_in',
        mode: 'send_now',
        submissionKey: 'sms-live-1',
      });
    assert.equal(sendRes.status, 201);
    assert.equal(sendRes.body.configured, true);
    assert.equal(sendRes.body.campaign.status, 'sent');
    assert.equal(sendRes.body.campaign.sentCount, 1);
    assert.equal(providerCalls, 1);

    // Duplicate submissionKey is deduplicated and does not resend
    const dupRes = await request(app)
      .post('/api/sms/campaigns')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        title: 'Diwali Live Offer',
        category: 'festival',
        message: 'Happy Diwali! Sweets & dry fruits are in stock at Mahesh Kirana and General Store.',
        targetAudience: 'all_opted_in',
        mode: 'send_now',
        submissionKey: 'sms-live-1',
      });
    assert.equal(dupRes.status, 200);
    assert.equal(dupRes.body.deduplicated, true);
    assert.equal(providerCalls, 1);

    // Schedule campaign and cancel it
    const futureIso = new Date(Date.now() + 2 * 60 * 60 * 1000).toISOString();
    const schedRes = await request(app)
      .post('/api/sms/campaigns')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        title: 'Holi Scheduled Greeting',
        category: 'festival',
        message: 'Happy Holi from Mahesh Kirana and General Store!',
        targetAudience: 'all_opted_in',
        mode: 'schedule',
        scheduledAt: futureIso,
      });
    assert.equal(schedRes.status, 201);
    assert.equal(schedRes.body.campaign.status, 'scheduled');

    const cancelRes = await request(app)
      .patch(`/api/sms/campaigns/${schedRes.body.campaign._id}/cancel`)
      .set('Authorization', `Bearer ${adminToken}`);
    assert.equal(cancelRes.status, 200);
    assert.equal(cancelRes.body.campaign.status, 'cancelled');
  } finally {
    globalThis.fetch = originalFetch;
    for (const [key, val] of Object.entries(prevEnv)) {
      if (val === undefined) delete process.env[key];
      else process.env[key] = val;
    }
  }

  // Easy unsubscribe removes customer from future recipients
  const unsubRes = await request(app)
    .post('/api/sms/unsubscribe')
    .send({ token: optInRes.body.user.smsUnsubscribeToken });
  assert.equal(unsubRes.status, 200);
  assert.equal(unsubRes.body.unsubscribed, true);

  const afterUnsubPreview = await request(app)
    .post('/api/sms/preview-recipients')
    .set('Authorization', `Bearer ${adminToken}`)
    .send({ targetAudience: 'all_opted_in' });
  assert.equal(afterUnsubPreview.status, 200);
  assert.equal(afterUnsubPreview.body.count, 0);
});

test('16. Atomic concurrency prevents overselling, tracks reservedStock, and restores cancelled orders', async () => {
  const prodRes = await request(app)
    .post('/api/products')
    .set('Authorization', `Bearer ${adminToken}`)
    .field('name', 'Concurrent Sugar Pack')
    .field('category', 'Groceries')
    .field('price', '60')
    .field('costPrice', '40')
    .field('unit', '1 kg')
    .field('stock', '5');
  assert.equal(prodRes.status, 201);
  const sugarId = prodRes.body.product._id;

  const firstOrder = await request(app)
    .post('/api/orders')
    .set('Authorization', `Bearer ${customerToken}`)
    .send({
      customerName: 'Rahul Sharma',
      customerPhone: '9820012345',
      fulfillmentType: 'pickup',
      items: [{ productId: sugarId, quantity: 3 }],
    });
  assert.equal(firstOrder.status, 201);

  const afterFirst = await Product.findById(sugarId);
  assert.equal(afterFirst.stock, 2);
  assert.equal(afterFirst.reservedStock, 3);

  // Two simultaneous orders each requesting 2 units when only 2 remain -> one succeeds, one fails
  const [r1, r2] = await Promise.all([
    request(app)
      .post('/api/orders')
      .set('Authorization', `Bearer ${customerToken}`)
      .send({
        customerName: 'Rahul Sharma',
        customerPhone: '9820012345',
        fulfillmentType: 'pickup',
        items: [{ productId: sugarId, quantity: 2 }],
      }),
    request(app)
      .post('/api/orders')
      .set('Authorization', `Bearer ${customerToken}`)
      .send({
        customerName: 'Rahul Sharma',
        customerPhone: '9820012345',
        fulfillmentType: 'pickup',
        items: [{ productId: sugarId, quantity: 2 }],
      }),
  ]);
  const statuses = [r1.status, r2.status].sort();
  assert.deepEqual(statuses, [201, 400]);

  const afterRace = await Product.findById(sugarId);
  assert.equal(afterRace.stock, 0);
  assert.equal(afterRace.reservedStock, 5);

  // Cancelling first order restores its 3 units and clears its reservation
  const cancelRes = await request(app)
    .post(`/api/orders/${firstOrder.body.order._id}/cancel`)
    .set('Authorization', `Bearer ${customerToken}`)
    .send({ reason: 'Changed mind' });
  assert.equal(cancelRes.status, 200);

  const afterCancel = await Product.findById(sugarId);
  assert.equal(afterCancel.stock, 3);
  assert.equal(afterCancel.reservedStock, 2);
});

test('17. Expiry batches enforce FEFO, block expired items, and require admin approval for discounts', async () => {
  // Create operator user to test RBAC approval boundaries
  const opRes = await request(app)
    .post('/api/auth/staff')
    .set('Authorization', `Bearer ${adminToken}`)
    .send({
      name: 'Store Operator',
      phone: '9820077777',
      password: 'Operator@123',
      role: 'operator',
    });
  assert.equal(opRes.status, 201);
  const opLogin = await request(app).post('/api/auth/login').send({
    phone: '9820077777',
    password: 'Operator@123',
    adminOnly: true,
  });
  assert.equal(opLogin.status, 200);
  const operatorToken = opLogin.body.token;

  const milkRes = await request(app)
    .post('/api/products')
    .set('Authorization', `Bearer ${adminToken}`)
    .field('name', 'Paneer Fresh Pack')
    .field('category', 'Dairy')
    .field('price', '100')
    .field('costPrice', '60')
    .field('unit', '200 g')
    .field('stock', '0');
  assert.equal(milkRes.status, 201);
  const paneerId = milkRes.body.product._id;

  // Add an already-expired batch (yesterday)
  const yesterday = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();
  const expiredBatchRes = await request(app)
    .post('/api/expiry/batches')
    .set('Authorization', `Bearer ${operatorToken}`)
    .send({
      productId: paneerId,
      batchNumber: 'PNR-EXP-01',
      expiryDate: yesterday,
      quantity: 4,
      costPrice: 60,
    });
  assert.equal(expiredBatchRes.status, 201);

  // Attempting to buy expired product is automatically blocked
  const buyExpired = await request(app)
    .post('/api/orders')
    .set('Authorization', `Bearer ${customerToken}`)
    .send({
      customerName: 'Rahul Sharma',
      customerPhone: '9820012345',
      fulfillmentType: 'pickup',
      items: [{ productId: paneerId, quantity: 1 }],
    });
  assert.equal(buyExpired.status, 400);

  // Add two active batches: Batch B (+25d, 3 units) and Batch A (+5d, 2 units)
  const plus25d = new Date(Date.now() + 25 * 24 * 60 * 60 * 1000).toISOString();
  const plus5d = new Date(Date.now() + 5 * 24 * 60 * 60 * 1000).toISOString();

  await request(app)
    .post('/api/expiry/batches')
    .set('Authorization', `Bearer ${adminToken}`)
    .send({ productId: paneerId, batchNumber: 'PNR-B2', expiryDate: plus25d, quantity: 3, costPrice: 60 });

  const batchARes = await request(app)
    .post('/api/expiry/batches')
    .set('Authorization', `Bearer ${adminToken}`)
    .send({ productId: paneerId, batchNumber: 'PNR-A1', expiryDate: plus5d, quantity: 2, costPrice: 60 });
  const batchAId = batchARes.body.batch._id;

  // Operator proposes 20% discount -> pending_approval (NOT active yet)
  const discProp = await request(app)
    .post(`/api/expiry/batches/${batchAId}/discount`)
    .set('Authorization', `Bearer ${operatorToken}`)
    .send({ discountPercent: 20, note: 'Expiring in 5 days' });
  assert.equal(discProp.status, 200);
  assert.equal(discProp.body.batch.nearExpiryDiscount.status, 'pending_approval');

  let prodCheck = await Product.findById(paneerId);
  assert.equal(prodCheck.activeDiscountPrice, null);

  // Operator cannot self-approve discount (403)
  const opApprove = await request(app)
    .post(`/api/expiry/batches/${batchAId}/approve-discount`)
    .set('Authorization', `Bearer ${operatorToken}`)
    .send({ decision: 'approved' });
  assert.equal(opApprove.status, 403);

  // Admin approves discount -> activeDiscountPrice becomes 80 on FEFO first batch
  const adminApprove = await request(app)
    .post(`/api/expiry/batches/${batchAId}/approve-discount`)
    .set('Authorization', `Bearer ${adminToken}`)
    .send({ decision: 'approved' });
  assert.equal(adminApprove.status, 200);
  assert.equal(adminApprove.body.product.activeDiscountPrice, 80);

  // Purchase 2 units -> uses FEFO batch PNR-A1 at ₹80 and removes discount once PNR-A1 is depleted
  const fefoOrder = await request(app)
    .post('/api/orders')
    .set('Authorization', `Bearer ${customerToken}`)
    .send({
      customerName: 'Rahul Sharma',
      customerPhone: '9820012345',
      fulfillmentType: 'pickup',
      items: [{ productId: paneerId, quantity: 2 }],
    });
  assert.equal(fefoOrder.status, 201);
  assert.equal(fefoOrder.body.order.items[0].price, 80);
  assert.equal(fefoOrder.body.order.items[0].batchAllocations[0].batchNumber, 'PNR-A1');

  prodCheck = await Product.findById(paneerId);
  assert.equal(prodCheck.stock, 3);
  assert.equal(prodCheck.activeDiscountPrice, null);
});

test('18. Smart delivery assignment enforces availability, opt-in GPS privacy, and rider updates', async () => {
  const rider1Res = await request(app)
    .post('/api/delivery/personnel')
    .set('Authorization', `Bearer ${adminToken}`)
    .send({
      name: 'Vikas Rider',
      phone: '9820088111',
      vehicleType: 'Bike',
      maxActiveOrders: 2,
      password: 'RiderPassword@1',
      isAvailable: true,
    });
  assert.equal(rider1Res.status, 201);
  const rider1Id = rider1Res.body.person._id;

  const rider2Res = await request(app)
    .post('/api/delivery/personnel')
    .set('Authorization', `Bearer ${adminToken}`)
    .send({
      name: 'Offline Suresh',
      phone: '9820088222',
      vehicleType: 'Scooter',
      isAvailable: false,
    });
  assert.equal(rider2Res.status, 201);
  const rider2Id = rider2Res.body.person._id;

  const delivOrder = await request(app)
    .post('/api/orders')
    .set('Authorization', `Bearer ${customerToken}`)
    .send({
      customerName: 'Rahul Sharma',
      customerPhone: '9820012345',
      fulfillmentType: 'delivery',
      deliveryAddress: { fullAddress: 'Block C, Station Road', landmark: 'Station Road', pincode: '400001' },
      customerLocation: { latitude: 19.08, longitude: 72.88 },
      items: [{ productId, quantity: 1 }],
    });
  assert.equal(delivOrder.status, 201);
  const orderId = delivOrder.body.order._id;

  // Refuses assignment to unavailable delivery person
  const assignOffline = await request(app)
    .post(`/api/delivery/assign/${orderId}`)
    .set('Authorization', `Bearer ${adminToken}`)
    .send({ deliveryPersonId: rider2Id });
  assert.equal(assignOffline.status, 400);

  // Rider logs in
  const riderLogin = await request(app).post('/api/auth/login').send({
    phone: '9820088111',
    password: 'RiderPassword@1',
  });
  assert.equal(riderLogin.status, 200);
  const riderToken = riderLogin.body.token;

  // Rejects GPS coordinate update before rider explicitly enables locationSharingEnabled
  const blockedGps = await request(app)
    .patch('/api/delivery/my/location')
    .set('Authorization', `Bearer ${riderToken}`)
    .send({ latitude: 19.079, longitude: 72.88 });
  assert.equal(blockedGps.status, 403);

  const enabledGps = await request(app)
    .patch('/api/delivery/my/location')
    .set('Authorization', `Bearer ${riderToken}`)
    .send({ locationSharingEnabled: true, latitude: 19.079, longitude: 72.88 });
  assert.equal(enabledGps.status, 200);

  const sugRes = await request(app)
    .get(`/api/delivery/suggestions/${orderId}`)
    .set('Authorization', `Bearer ${adminToken}`);
  assert.equal(sugRes.status, 200);
  assert.equal(sugRes.body.suggestions[0]._id, rider1Id);
  assert.equal(sugRes.body.suggestions[0].recommended, true);

  // Assign Rider 1
  const assignRes = await request(app)
    .post(`/api/delivery/assign/${orderId}`)
    .set('Authorization', `Bearer ${adminToken}`)
    .send({ deliveryPersonId: rider1Id });
  assert.equal(assignRes.status, 200);
  assert.equal(assignRes.body.order.deliveryAssignment.status, 'assigned');

  // Rider accepts, picks up, marks out_for_delivery, then delivered
  const acceptRes = await request(app)
    .post(`/api/delivery/orders/${orderId}/respond`)
    .set('Authorization', `Bearer ${riderToken}`)
    .send({ decision: 'accepted' });
  assert.equal(acceptRes.status, 200);
  assert.equal(acceptRes.body.order.deliveryAssignment.status, 'accepted');

  await request(app)
    .patch(`/api/delivery/orders/${orderId}/status`)
    .set('Authorization', `Bearer ${riderToken}`)
    .send({ status: 'picked_up' });
  await request(app)
    .patch(`/api/delivery/orders/${orderId}/status`)
    .set('Authorization', `Bearer ${riderToken}`)
    .send({ status: 'out_for_delivery' });
  const delivDone = await request(app)
    .patch(`/api/delivery/orders/${orderId}/status`)
    .set('Authorization', `Bearer ${riderToken}`)
    .send({ status: 'delivered' });
  assert.equal(delivDone.status, 200);
  assert.equal(delivDone.body.order.status, 'delivered');
  assert.equal(delivDone.body.order.paymentStatus, 'paid');
});

test('19. Sales analytics, customer purchase insights, and CSV/PDF report exports', async () => {
  const salesRes = await request(app)
    .get('/api/analytics/sales?range=30d&trendDays=7')
    .set('Authorization', `Bearer ${adminToken}`);
  assert.equal(salesRes.status, 200);
  assert.ok(salesRes.body.kpis.rangeRevenue > 0);
  assert.ok(salesRes.body.kpis.cancelledOrdersCount >= 1);
  assert.equal(salesRes.body.salesTrends.length, 7);

  const insightsRes = await request(app)
    .get('/api/analytics/customer-insights?range=90d')
    .set('Authorization', `Bearer ${adminToken}`);
  assert.equal(insightsRes.status, 200);
  assert.ok(insightsRes.body.estimateDisclaimer.includes('not guaranteed future demand'));
  assert.ok(insightsRes.body.frequentlyPurchasedProducts.length > 0);

  const csvRes = await request(app)
    .get('/api/analytics/export?type=sales&format=csv')
    .set('Authorization', `Bearer ${adminToken}`);
  assert.equal(csvRes.status, 200);
  assert.ok(csvRes.headers['content-type'].includes('text/csv'));

  const pdfRes = await request(app)
    .get('/api/analytics/export?type=sales&format=pdf')
    .set('Authorization', `Bearer ${adminToken}`);
  assert.equal(pdfRes.status, 200);
  assert.ok(pdfRes.headers['content-type'].includes('application/pdf'));
  assert.ok(Buffer.from(pdfRes.body).toString('utf8').startsWith('%PDF-1.4'));
});

test('20. Supplier management, PO admin approval/receipt verification, and idempotent invoice payments', async () => {
  const supRes = await request(app)
    .post('/api/suppliers')
    .set('Authorization', `Bearer ${adminToken}`)
    .send({
      name: 'Ramesh Wholesalers',
      companyName: 'Ramesh Agro Foods Pvt Ltd',
      phone: '9820055666',
      paymentTerms: 'Net 15',
      suppliedProducts: [{ product: productId, sku: 'TEST-SKU', defaultPurchasePrice: 45 }],
    });
  assert.equal(supRes.status, 201);
  const supplierId = supRes.body.supplier._id;

  const poRes = await request(app)
    .post('/api/suppliers/purchase-orders')
    .set('Authorization', `Bearer ${adminToken}`)
    .send({
      supplierId,
      items: [{ productId, orderedQuantity: 10, purchasePrice: 45 }],
    });
  assert.equal(poRes.status, 201);
  const poId = poRes.body.purchaseOrder._id;
  assert.equal(poRes.body.purchaseOrder.status, 'draft');

  // Cannot send unapproved draft PO
  const sendDraft = await request(app)
    .post(`/api/suppliers/purchase-orders/${poId}/send`)
    .set('Authorization', `Bearer ${adminToken}`);
  assert.equal(sendDraft.status, 400);

  // Admin approves & sends
  const approvePo = await request(app)
    .post(`/api/suppliers/purchase-orders/${poId}/approve`)
    .set('Authorization', `Bearer ${adminToken}`);
  assert.equal(approvePo.status, 200);
  assert.equal(approvePo.body.purchaseOrder.status, 'approved');

  const sendPo = await request(app)
    .post(`/api/suppliers/purchase-orders/${poId}/send`)
    .set('Authorization', `Bearer ${adminToken}`);
  assert.equal(sendPo.status, 200);
  assert.equal(sendPo.body.purchaseOrder.status, 'sent');

  const beforeStock = (await Product.findById(productId)).stock;

  // Partial receipt verified by Admin + auto-creates supplier invoice
  const rec1 = await request(app)
    .post(`/api/suppliers/purchase-orders/${poId}/receive`)
    .set('Authorization', `Bearer ${adminToken}`)
    .send({
      receiptKey: 'grn-uniq-01',
      invoiceNumber: 'INV-RAMESH-01',
      items: [{ productId, quantity: 6, purchasePrice: 45 }],
    });
  assert.equal(rec1.status, 200);
  assert.equal(rec1.body.purchaseOrder.status, 'partially_received');
  assert.equal((await Product.findById(productId)).stock, beforeStock + 6);
  const invoiceId = rec1.body.invoice._id;
  assert.equal(rec1.body.invoice.amount, 270);

  // Duplicate receiptKey is prevented cleanly
  const recDup = await request(app)
    .post(`/api/suppliers/purchase-orders/${poId}/receive`)
    .set('Authorization', `Bearer ${adminToken}`)
    .send({
      receiptKey: 'grn-uniq-01',
      items: [{ productId, quantity: 4, purchasePrice: 45 }],
    });
  assert.equal(recDup.status, 200);
  assert.equal(recDup.body.deduplicated, true);
  assert.equal((await Product.findById(productId)).stock, beforeStock + 6);

  // Record invoice payments with duplicate paymentKey prevention
  const pay1 = await request(app)
    .post(`/api/suppliers/invoices/${invoiceId}/payments`)
    .set('Authorization', `Bearer ${adminToken}`)
    .send({ amount: 150, paymentMethod: 'UPI', paymentKey: 'pay-key-1' });
  assert.equal(pay1.status, 200);
  assert.equal(pay1.body.invoice.status, 'partial');

  const pay1Dup = await request(app)
    .post(`/api/suppliers/invoices/${invoiceId}/payments`)
    .set('Authorization', `Bearer ${adminToken}`)
    .send({ amount: 150, paymentMethod: 'UPI', paymentKey: 'pay-key-1' });
  assert.equal(pay1Dup.body.deduplicated, true);

  const pay2 = await request(app)
    .post(`/api/suppliers/invoices/${invoiceId}/payments`)
    .set('Authorization', `Bearer ${adminToken}`)
    .send({ amount: 120, paymentMethod: 'Bank Transfer', paymentKey: 'pay-key-2' });
  assert.equal(pay2.status, 200);
  assert.equal(pay2.body.invoice.status, 'paid');
  assert.equal(pay2.body.invoice.paidAmount, 270);
});



