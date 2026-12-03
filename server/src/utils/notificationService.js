import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const webpush = require('web-push');
import { Notification } from '../models/Notification.js';
import { PushSubscription } from '../models/PushSubscription.js';
import { ExpoPushToken } from '../models/ExpoPushToken.js';
import { StoreSettings } from '../models/StoreSettings.js';
import { User } from '../models/User.js';
import { emitToAdmins, emitToUser } from './socket.js';

async function ensureVapidConfigured() {
  let publicKey = process.env.VAPID_PUBLIC_KEY;
  let privateKey = process.env.VAPID_PRIVATE_KEY;
  const subject = process.env.VAPID_SUBJECT || 'mailto:owner@maheshkirana.local';

  if (!publicKey || !privateKey) {
    let settings = await StoreSettings.findOne({ key: 'default' });
    if (!settings) {
      settings = await StoreSettings.create({ key: 'default' });
    }
    if (!settings.vapidPublicKey || !settings.vapidPrivateKey) {
      const keys = webpush.generateVAPIDKeys();
      settings.vapidPublicKey = keys.publicKey;
      settings.vapidPrivateKey = keys.privateKey;
      await settings.save();
    }
    publicKey = settings.vapidPublicKey;
    privateKey = settings.vapidPrivateKey;
  }

  webpush.setVapidDetails(subject, publicKey, privateKey);
  return { publicKey, privateKey };
}

export async function getVapidPublicKey() {
  const { publicKey } = await ensureVapidConfigured();
  return publicKey;
}

export function buildCustomerStageNotification(order, reason = '') {
  const isPickup = order.fulfillmentType === 'pickup';
  const etaText =
    !isPickup && order.estimatedDeliveryTime ? ` Estimated delivery: ${order.estimatedDeliveryTime}.` : '';

  switch (order.status) {
    case 'placed':
      return {
        title: `Order Placed (${order.orderNumber})`,
        message: `Order placed successfully at Mahesh Kirana and General Store.${etaText}`,
      };
    case 'accepted':
      return {
        title: `Order Accepted (${order.orderNumber})`,
        message: `Your order has been accepted by Mahesh Kirana and General Store.${etaText}`,
      };
    case 'preparing':
      return {
        title: `Preparing Order (${order.orderNumber})`,
        message: 'Your order is being prepared and packed with care.',
      };
    case 'ready_for_delivery':
      return {
        title: `Ready for Delivery (${order.orderNumber})`,
        message: 'Your order is packed and ready for delivery.',
      };
    case 'ready_for_pickup':
      return {
        title: `Ready for Pickup (${order.orderNumber})`,
        message: 'Your order is packed and ready for pickup at the shop counter.',
      };
    case 'out_for_delivery':
      return {
        title: `Out for Delivery (${order.orderNumber})`,
        message: 'Your order is out for delivery and will arrive soon.',
      };
    case 'delivered':
      return {
        title: `Order Delivered (${order.orderNumber})`,
        message: 'Order delivered successfully. Thank you for shopping with Mahesh Kirana!',
      };
    case 'cancelled':
    case 'rejected': {
      const finalReason = reason || order.cancellationReason;
      return {
        title: `Order ${order.status === 'rejected' ? 'Rejected' : 'Cancelled'} (${order.orderNumber})`,
        message: finalReason
          ? `Order ${order.status}. Reason: ${finalReason}`
          : `Your order was ${order.status}.`,
      };
    }
    default:
      return {
        title: `Order Update (${order.orderNumber})`,
        message: `Order status updated to ${order.status.replace(/_/g, ' ')}.`,
      };
  }
}

async function sendWebPushToUsers(userIds, payload) {
  if (!userIds || userIds.length === 0) return;
  try {
    await ensureVapidConfigured();
    const subscriptions = await PushSubscription.find({ user: { $in: userIds } });
    if (subscriptions.length === 0) return;

    const jsonPayload = JSON.stringify(payload);
    await Promise.all(
      subscriptions.map(async (sub) => {
        try {
          await webpush.sendNotification(
            {
              endpoint: sub.endpoint,
              keys: {
                p256dh: sub.keys.p256dh,
                auth: sub.keys.auth,
              },
            },
            jsonPayload
          );
        } catch (err) {
          if (err?.statusCode === 404 || err?.statusCode === 410) {
            await PushSubscription.deleteOne({ _id: sub._id });
          }
        }
      })
    );
  } catch {
    // Non-fatal web push dispatch error
  }
}

async function sendExpoPushToUsers(userIds, { title, body, data }) {
  if (!userIds || userIds.length === 0 || process.env.NODE_ENV === 'test') return;
  try {
    const tokens = await ExpoPushToken.find({ user: { $in: userIds } });
    if (tokens.length === 0) return;

    const messages = tokens.map((entry) => ({
      to: entry.token,
      sound: 'default',
      title,
      body,
      data,
    }));

    const res = await fetch('https://exp.host/--/api/v2/push/send', {
      method: 'POST',
      headers: {
        Accept: 'application/json',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(messages),
    });

    if (res.ok) {
      const json = await res.json();
      const results = json?.data || [];
      for (let i = 0; i < results.length; i++) {
        if (results[i]?.details?.error === 'DeviceNotRegistered') {
          await ExpoPushToken.deleteOne({ _id: tokens[i]._id });
        }
      }
    }
  } catch {
    // Non-fatal Expo push dispatch error
  }
}

export async function notifyCustomerOrderStage(order, reason = '') {
  const { title, message } = buildCustomerStageNotification(order, reason);

  const notification = await Notification.create({
    recipient: order.customer,
    recipientRole: 'customer',
    order: order._id,
    orderNumber: order.orderNumber,
    stage: order.status,
    title,
    message,
    reason: reason || order.cancellationReason || '',
    metadata: {
      customerName: order.customerName,
      totalAmount: order.totalAmount,
      fulfillmentType: order.fulfillmentType,
      estimatedDeliveryTime: order.estimatedDeliveryTime || '',
    },
  });

  emitToUser(order.customer, 'order_status_updated', {
    order,
    notification,
  });

  await Promise.all([
    sendWebPushToUsers([order.customer], {
      title,
      body: message,
      url: `/orders/${order._id}`,
      orderId: order._id.toString(),
      orderNumber: order.orderNumber,
      stage: order.status,
    }),
    sendExpoPushToUsers([order.customer], {
      title,
      body: message,
      data: {
        orderId: order._id.toString(),
        orderNumber: order.orderNumber,
        stage: order.status,
      },
    }),
  ]);

  return notification;
}

export async function notifyAdminsNewOrder(order) {
  const admins = await User.find({ role: 'admin' }).select('_id');
  const itemsSummary = order.items
    .map((i) => `${i.name} (${i.unit}) x ${i.quantity}`)
    .join(', ');

  const title = `New Order ${order.orderNumber} • ₹${order.totalAmount}`;
  const message = `${order.customerName} ordered: ${itemsSummary}`;

  const adminNotifications = await Promise.all(
    admins.map((admin) =>
      Notification.create({
        recipient: admin._id,
        recipientRole: 'admin',
        order: order._id,
        orderNumber: order.orderNumber,
        stage: 'new_order',
        title,
        message,
        metadata: {
          customerName: order.customerName,
          totalAmount: order.totalAmount,
          itemsSummary,
          fulfillmentType: order.fulfillmentType,
          estimatedDeliveryTime: order.estimatedDeliveryTime || '',
        },
      })
    )
  );

  emitToAdmins('new_order', {
    order,
    notification: adminNotifications[0] || null,
  });

  const adminIds = admins.map((a) => a._id);
  await Promise.all([
    sendWebPushToUsers(adminIds, {
      title,
      body: message,
      url: '/admin/orders',
      orderId: order._id.toString(),
      orderNumber: order.orderNumber,
      stage: 'new_order',
    }),
    sendExpoPushToUsers(adminIds, {
      title,
      body: message,
      data: {
        orderId: order._id.toString(),
        orderNumber: order.orderNumber,
        stage: 'new_order',
      },
    }),
  ]);

  return adminNotifications;
}

