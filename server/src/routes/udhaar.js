import express from 'express';
import crypto from 'node:crypto';
import mongoose from 'mongoose';
import { User } from '../models/User.js';
import { UdhaarAccount } from '../models/UdhaarAccount.js';
import { UdhaarTransaction } from '../models/UdhaarTransaction.js';
import { UdhaarRequest } from '../models/UdhaarRequest.js';
import { Notification } from '../models/Notification.js';
import { requireAuth, requireAdmin } from '../middleware/auth.js';
import { emitToUser } from '../utils/socket.js';

const router = express.Router();
router.use(requireAuth);

function generateReceiptNumber() {
  const d = new Date().toISOString().slice(0, 10).replace(/-/g, '');
  return `UDH-${d}-${crypto.randomBytes(2).toString('hex').toUpperCase()}`;
}

function roundMoney(num) {
  return Math.round(Number(num) * 100) / 100;
}

/* ==================== CUSTOMER ENDPOINTS (READ-ONLY BALANCE + REQUESTS) ==================== */

router.get('/my', async (req, res, next) => {
  try {
    const account = await UdhaarAccount.findOne({ customer: req.user._id });
    if (!account) {
      return res.json({ account: null, transactions: [], requests: [] });
    }

    const [transactions, requests] = await Promise.all([
      UdhaarTransaction.find({ account: account._id, customer: req.user._id })
        .sort({ createdAt: -1 })
        .limit(100),
      UdhaarRequest.find({ account: account._id, customer: req.user._id })
        .sort({ createdAt: -1 })
        .limit(30),
    ]);

    return res.json({ account, transactions, requests });
  } catch (err) {
    return next(err);
  }
});

router.post('/my/requests', async (req, res, next) => {
  try {
    const account = await UdhaarAccount.findOne({ customer: req.user._id });
    if (!account) {
      return res.status(404).json({
        message: 'You do not have an approved Udhaar credit account yet.',
      });
    }

    const { requestType, amount = 0, message } = req.body || {};
    if (!['payment_confirmation', 'ledger_correction'].includes(requestType)) {
      return res.status(400).json({ message: 'Invalid request type.' });
    }
    if (!message || String(message).trim().length < 4) {
      return res.status(400).json({ message: 'Please describe your payment or correction request.' });
    }

    const reqDoc = await UdhaarRequest.create({
      account: account._id,
      customer: req.user._id,
      requestType,
      amount: Math.max(0, Number(amount) || 0),
      message: String(message).trim(),
      status: 'pending',
    });

    return res.status(201).json({ request: reqDoc });
  } catch (err) {
    return next(err);
  }
});

/* ==================== ADMIN ENDPOINTS (ROLE-PROTECTED) ==================== */

router.get('/customers', requireAdmin, async (req, res, next) => {
  try {
    const search = String(req.query.search || '').trim();
    const filter = { role: 'customer' };
    if (search) {
      const escaped = search.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      const regex = new RegExp(escaped, 'i');
      filter.$or = [{ name: regex }, { phone: regex }];
    }
    const customers = await User.find(filter).select('name phone createdAt').limit(30);
    return res.json({ customers });
  } catch (err) {
    return next(err);
  }
});

router.get('/accounts', requireAdmin, async (req, res, next) => {
  try {
    const search = String(req.query.search || '').trim();
    const filter = {};
    if (search) {
      const escaped = search.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      const regex = new RegExp(escaped, 'i');
      filter.$or = [{ customerName: regex }, { customerPhone: regex }];
    }

    const [accounts, pendingRequestsCount] = await Promise.all([
      UdhaarAccount.find(filter).sort({ outstandingBalance: -1, updatedAt: -1 }),
      UdhaarRequest.countDocuments({ status: 'pending' }),
    ]);

    const totalOutstanding = roundMoney(
      accounts.reduce((sum, a) => sum + Number(a.outstandingBalance || 0), 0)
    );

    return res.json({ accounts, totalOutstanding, pendingRequestsCount });
  } catch (err) {
    return next(err);
  }
});

router.post('/accounts', requireAdmin, async (req, res, next) => {
  try {
    const { customerId, creditLimit = 2000, creditApproved = true, notes = '' } = req.body || {};
    if (!customerId) {
      return res.status(400).json({ message: 'Customer selection is required.' });
    }
    const customer = await User.findById(customerId);
    if (!customer || customer.role !== 'customer') {
      return res.status(404).json({ message: 'Customer account not found.' });
    }

    const existing = await UdhaarAccount.findOne({ customer: customer._id });
    if (existing) {
      existing.creditApproved = Boolean(creditApproved);
      existing.creditLimit = Math.max(0, Number(creditLimit) || 0);
      existing.notes = String(notes || '').trim();
      if (existing.creditApproved && !existing.approvedAt) {
        existing.approvedBy = req.user._id;
        existing.approvedAt = new Date();
      }
      await existing.save();
      return res.json({ account: existing });
    }

    const account = await UdhaarAccount.create({
      customer: customer._id,
      customerName: customer.name,
      customerPhone: customer.phone,
      creditApproved: Boolean(creditApproved),
      creditLimit: Math.max(0, Number(creditLimit) || 0),
      outstandingBalance: 0,
      approvedBy: creditApproved ? req.user._id : null,
      approvedAt: creditApproved ? new Date() : null,
      notes: String(notes || '').trim(),
    });

    return res.status(201).json({ account });
  } catch (err) {
    return next(err);
  }
});

router.get('/accounts/:id', requireAdmin, async (req, res, next) => {
  try {
    const account = await UdhaarAccount.findById(req.params.id);
    if (!account) {
      return res.status(404).json({ message: 'Udhaar account not found.' });
    }
    const { dateFrom, dateTo } = req.query;
    const txFilter = { account: account._id };
    if (dateFrom || dateTo) {
      txFilter.createdAt = {};
      if (dateFrom) txFilter.createdAt.$gte = new Date(dateFrom);
      if (dateTo) {
        const end = new Date(dateTo);
        end.setHours(23, 59, 59, 999);
        txFilter.createdAt.$lte = end;
      }
    }

    const [transactions, requests] = await Promise.all([
      UdhaarTransaction.find(txFilter).sort({ createdAt: -1 }),
      UdhaarRequest.find({ account: account._id }).sort({ createdAt: -1 }),
    ]);

    return res.json({ account, transactions, requests });
  } catch (err) {
    return next(err);
  }
});

router.post('/accounts/:id/transactions', requireAdmin, async (req, res, next) => {
  try {
    const {
      type,
      amount,
      direction,
      paymentMethod = 'Cash',
      referenceOrderNumber = '',
      note = '',
      idempotencyKey,
    } = req.body || {};

    if (!['credit_purchase', 'payment', 'adjustment'].includes(type)) {
      return res.status(400).json({ message: 'Invalid transaction type.' });
    }

    const parsedAmount = roundMoney(Number(amount));
    if (!Number.isFinite(parsedAmount) || parsedAmount <= 0) {
      return res.status(400).json({ message: 'Amount must be greater than ₹0.' });
    }

    // Check idempotency key to prevent duplicate payments / duplicate ledger entries
    if (idempotencyKey) {
      const existingTx = await UdhaarTransaction.findOne({ idempotencyKey: String(idempotencyKey) });
      if (existingTx) {
        const currentAcc = await UdhaarAccount.findById(req.params.id);
        return res.json({ account: currentAcc, transaction: existingTx, deduplicated: true });
      }
    }

    const account = await UdhaarAccount.findById(req.params.id);
    if (!account) {
      return res.status(404).json({ message: 'Udhaar account not found.' });
    }

    if (type === 'credit_purchase' && !account.creditApproved) {
      return res.status(403).json({
        message: 'Credit is not approved for this customer. Approve their credit account first.',
      });
    }

    const txDirection =
      type === 'credit_purchase'
        ? 'debit'
        : type === 'payment'
        ? 'credit'
        : direction === 'credit'
        ? 'credit'
        : 'debit';

    const balanceBefore = roundMoney(account.outstandingBalance);
    const balanceAfter =
      txDirection === 'debit'
        ? roundMoney(balanceBefore + parsedAmount)
        : roundMoney(balanceBefore - parsedAmount);

    if (balanceAfter < 0) {
      return res.status(400).json({
        message: `Payment of ₹${parsedAmount} exceeds outstanding balance of ₹${balanceBefore}.`,
      });
    }

    if (
      type === 'credit_purchase' &&
      account.creditLimit > 0 &&
      balanceAfter > account.creditLimit
    ) {
      return res.status(400).json({
        message: `This credit purchase would exceed the customer's approved limit of ₹${account.creditLimit}.`,
      });
    }

    const receiptNumber = generateReceiptNumber();
    const txDocPayload = {
      account: account._id,
      customer: account.customer,
      type,
      amount: parsedAmount,
      direction: txDirection,
      balanceBefore,
      balanceAfter,
      paymentMethod:
        type === 'credit_purchase'
          ? 'Credit'
          : type === 'adjustment'
          ? 'Adjustment'
          : ['Cash', 'UPI'].includes(paymentMethod)
          ? paymentMethod
          : 'Cash',
      receiptNumber,
      referenceOrderNumber: String(referenceOrderNumber || '').trim(),
      note: String(note || '').trim(),
      ...(idempotencyKey ? { idempotencyKey: String(idempotencyKey) } : {}),
      performedBy: req.user._id,
      performedByName: req.user.name,
    };

    let updatedAccount = null;
    let transaction = null;

    // Use a MongoDB ACID transaction when supported (MongoDB Atlas replica sets);
    // fall back to atomic optimistic concurrency lock on standalone MongoDB instances.
    const session = await mongoose.startSession();
    try {
      await session.withTransaction(async () => {
        updatedAccount = await UdhaarAccount.findOneAndUpdate(
          { _id: account._id, outstandingBalance: balanceBefore },
          { $set: { outstandingBalance: balanceAfter } },
          { new: true, session }
        );
        if (!updatedAccount) {
          const err = new Error('Account balance changed concurrently. Please refresh and try again.');
          err.statusCode = 409;
          throw err;
        }
        const [createdTx] = await UdhaarTransaction.create([txDocPayload], { session });
        transaction = createdTx;
      });
    } catch (txErr) {
      const msg = String(txErr?.message || '');
      const unsupportedReplicaSet =
        msg.includes('Transaction numbers are only allowed on a replica set member') ||
        msg.includes('replica set') ||
        txErr?.code === 20;

      if (!unsupportedReplicaSet) {
        throw txErr;
      }

      updatedAccount = await UdhaarAccount.findOneAndUpdate(
        { _id: account._id, outstandingBalance: balanceBefore },
        { $set: { outstandingBalance: balanceAfter } },
        { new: true }
      );
      if (!updatedAccount) {
        return res.status(409).json({
          message: 'Account balance changed concurrently. Please refresh and try again.',
        });
      }
      transaction = await UdhaarTransaction.create(txDocPayload);
    } finally {
      await session.endSession();
    }

    const notifTitle =
      type === 'payment'
        ? `Udhaar Payment Received (₹${parsedAmount})`
        : type === 'credit_purchase'
        ? `Udhaar Credit Added (₹${parsedAmount})`
        : `Udhaar Ledger Adjusted (₹${parsedAmount})`;
    const notifMsg = `Receipt ${receiptNumber}. Updated balance due: ₹${balanceAfter}.`;

    const notification = await Notification.create({
      recipient: account.customer,
      recipientRole: 'customer',
      order: transaction._id,
      orderNumber: receiptNumber,
      stage: 'udhaar',
      title: notifTitle,
      message: notifMsg,
    });
    emitToUser(account.customer, 'udhaar_updated', {
      account: updatedAccount,
      transaction,
      notification,
    });

    return res.status(201).json({ account: updatedAccount, transaction });
  } catch (err) {
    return next(err);
  }
});

router.get('/requests', requireAdmin, async (_req, res, next) => {
  try {
    const requests = await UdhaarRequest.find()
      .populate('customer', 'name phone')
      .populate('account', 'outstandingBalance')
      .sort({ createdAt: -1 })
      .limit(100);
    return res.json({ requests });
  } catch (err) {
    return next(err);
  }
});

router.patch('/requests/:id', requireAdmin, async (req, res, next) => {
  try {
    const { status, adminResponse = '' } = req.body || {};
    if (!['approved', 'rejected'].includes(status)) {
      return res.status(400).json({ message: 'Status must be approved or rejected.' });
    }
    const reqDoc = await UdhaarRequest.findByIdAndUpdate(
      req.params.id,
      {
        $set: {
          status,
          adminResponse: String(adminResponse || '').trim(),
          resolvedBy: req.user._id,
          resolvedAt: new Date(),
        },
      },
      { new: true }
    );
    if (!reqDoc) {
      return res.status(404).json({ message: 'Request not found.' });
    }
    return res.json({ request: reqDoc });
  } catch (err) {
    return next(err);
  }
});

router.get('/export/csv', requireAdmin, async (req, res, next) => {
  try {
    const { accountId, dateFrom, dateTo } = req.query;
    const filter = {};
    if (accountId) filter.account = accountId;
    if (dateFrom || dateTo) {
      filter.createdAt = {};
      if (dateFrom) filter.createdAt.$gte = new Date(dateFrom);
      if (dateTo) {
        const end = new Date(dateTo);
        end.setHours(23, 59, 59, 999);
        filter.createdAt.$lte = end;
      }
    }

    const txs = await UdhaarTransaction.find(filter)
      .populate('account', 'customerName customerPhone')
      .sort({ createdAt: -1 });

    const escapeCsv = (val) => `"${String(val ?? '').replace(/"/g, '""')}"`;
    const header = [
      'Receipt Number',
      'Date',
      'Customer Name',
      'Customer Phone',
      'Type',
      'Direction',
      'Amount (INR)',
      'Balance Before',
      'Balance After',
      'Method',
      'Note',
      'Recorded By',
    ].join(',');

    const rows = txs.map((t) =>
      [
        t.receiptNumber,
        new Date(t.createdAt).toISOString(),
        t.account?.customerName || '',
        t.account?.customerPhone || '',
        t.type,
        t.direction,
        t.amount,
        t.balanceBefore,
        t.balanceAfter,
        t.paymentMethod,
        t.note,
        t.performedByName,
      ]
        .map(escapeCsv)
        .join(',')
    );

    const csv = [header, ...rows].join('\n');
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', 'attachment; filename="mahesh-kirana-udhaar-ledger.csv"');
    return res.send(csv);
  } catch (err) {
    return next(err);
  }
});

export default router;

