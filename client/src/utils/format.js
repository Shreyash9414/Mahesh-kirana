export const CATEGORIES = [
  'Groceries',
  'Dairy',
  'Snacks',
  'Beverages',
  'Personal Care',
  'Household Essentials',
];

const CLIENT_SYNONYMS = [
  ['rice', 'chawal', 'चावल', 'tandul', 'taandul', 'तांदूळ', 'bhat', 'basmati', 'kolam'],
  ['wheat', 'atta', 'aata', 'आटा', 'gehu', 'गहू', 'गेहूं', 'पीठ', 'pith'],
  ['milk', 'doodh', 'dudh', 'दूध'],
  ['sugar', 'cheeni', 'chini', 'चीनी', 'sakhar', 'saakhar', 'साखर'],
  ['oil', 'tel', 'तेल', 'sunflower', 'groundnut', 'mustard'],
  ['salt', 'namak', 'नमक', 'mith', 'meeth', 'मीठ'],
  ['tea', 'chai', 'चाय', 'chaha', 'चहा'],
  ['dal', 'daal', 'दाल', 'डाळ', 'toor', 'tur', 'moong', 'masoor', 'chana'],
  ['ghee', 'tup', 'toop', 'तूप', 'घी'],
  ['soap', 'sabun', 'साबुन', 'साबण'],
  ['turmeric', 'haldi', 'हल्दी', 'हळद', 'halad'],
  ['onion', 'pyaz', 'प्याज', 'kanda', 'कांदा'],
  ['potato', 'aloo', 'आलू', 'batata', 'बटाटा'],
  ['poha', 'पोहा', 'पोहे', 'pohe'],
  ['jaggery', 'gud', 'गुड़', 'gul', 'गूळ'],
];

export function matchesMultilingualSearch(product, rawQuery) {
  const q = String(rawQuery || '').trim().toLowerCase();
  if (!q) return true;

  const haystack = [
    product.name,
    product.description,
    product.category,
    product.sku,
    product.unit,
    product.translations?.hi?.name,
    product.translations?.hi?.description,
    product.translations?.mr?.name,
    product.translations?.mr?.description,
    ...(product.searchKeywords || []),
  ]
    .filter(Boolean)
    .join(' ')
    .toLowerCase();

  if (haystack.includes(q)) return true;

  const tokens = q.split(/\s+/).filter(Boolean);
  for (const tok of tokens) {
    if (haystack.includes(tok)) return true;
    for (const group of CLIENT_SYNONYMS) {
      if (group.some((syn) => syn === tok || tok.includes(syn))) {
        if (group.some((syn) => haystack.includes(syn))) return true;
      }
    }
  }
  return false;
}

export function formatINR(amount) {
  const num = Number(amount || 0);
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    maximumFractionDigits: num % 1 === 0 ? 0 : 2,
  }).format(num);
}

export function formatIndianPhone(phone) {
  const digits = String(phone || '').replace(/\D/g, '').slice(-10);
  if (digits.length !== 10) return String(phone || '');
  return `+91 ${digits.slice(0, 5)} ${digits.slice(5)}`;
}

export function getStockBadge(product) {
  if (!product || !product.isAvailable || Number(product.stock) <= 0) {
    return {
      label: 'Out of Stock',
      available: false,
      className: 'bg-rose-50 text-rose-700 border-rose-200',
    };
  }
  const threshold = Number(product.lowStockThreshold ?? 5);
  if (Number(product.stock) <= threshold) {
    return {
      label: 'Low Stock',
      available: true,
      className: 'bg-amber-50 text-amber-800 border-amber-200',
    };
  }
  return {
    label: 'In Stock',
    available: true,
    className: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  };
}

export const ORDER_STATUS_META = {
  placed: { label: 'Order Placed', color: 'bg-blue-50 text-blue-700 border-blue-200' },
  accepted: { label: 'Accepted', color: 'bg-emerald-50 text-emerald-700 border-emerald-200' },
  preparing: { label: 'Preparing', color: 'bg-amber-50 text-amber-800 border-amber-200' },
  ready_for_delivery: { label: 'Ready for Delivery', color: 'bg-teal-50 text-teal-700 border-teal-200' },
  ready_for_pickup: { label: 'Ready for Pickup', color: 'bg-teal-50 text-teal-700 border-teal-200' },
  out_for_delivery: { label: 'Out for Delivery', color: 'bg-indigo-50 text-indigo-700 border-indigo-200' },
  delivered: { label: 'Delivered', color: 'bg-emerald-100 text-emerald-800 border-emerald-300' },
  rejected: { label: 'Rejected', color: 'bg-rose-50 text-rose-700 border-rose-200' },
  cancelled: { label: 'Cancelled', color: 'bg-slate-100 text-slate-700 border-slate-300' },
};

export function computeWhatsAppSubmissionHash(items = [], addressText = '', fulfillmentType = 'delivery') {
  const normalizedItems = [...items]
    .map((i) => `${i.productId || i._id}:${i.quantity}`)
    .sort()
    .join('|');
  return `${fulfillmentType}::${normalizedItems}::${String(addressText || '').trim().toLowerCase()}`;
}

export function buildWhatsAppOrderMessage(items = [], options = {}) {
  const {
    customerName = '',
    customerPhone = '',
    addressText = '',
    deliveryFee = 0,
    totalAmount = null,
    orderNumber = '',
    fulfillmentType = 'delivery',
    pickupSlot = '',
    note = '',
  } = typeof options === 'string' ? { note: options } : options;

  let text = 'Hello Mahesh Kirana and General Store, I would like to place an order:\n';
  if (orderNumber) {
    text += `Order Ref: ${orderNumber}\n`;
  }
  if (items.length > 0) {
    text += '\nItems:\n';
    items.forEach((item, idx) => {
      const qty = item.quantity || 1;
      text += `${idx + 1}. ${item.name} (${item.unit}) x ${qty} @ ₹${item.price} = ₹${item.price * qty}\n`;
    });
    const subtotal = items.reduce((sum, i) => sum + i.price * (i.quantity || 1), 0);
    text += `\nSubtotal: ₹${subtotal}\n`;
    if (fulfillmentType === 'pickup') {
      text += `Fulfillment: Store Pickup${pickupSlot ? ` (${pickupSlot})` : ''} (FREE)\n`;
      text += `Total Amount: ₹${totalAmount ?? subtotal}\n`;
    } else {
      text += `Delivery Fee: ₹${deliveryFee}\n`;
      text += `Total Amount: ₹${totalAmount ?? subtotal + deliveryFee}\n`;
    }
  }
  if (customerName || customerPhone) {
    text += `\nCustomer: ${customerName} ${customerPhone ? `(${customerPhone})` : ''}\n`;
  }
  if (addressText && fulfillmentType !== 'pickup') {
    text += `Delivery Address: ${addressText}\n`;
  }
  if (note) {
    text += `Note: ${note}\n`;
  }
  return text.trim();
}

export function buildWhatsAppOrderUrl(whatsappNumber, items = [], options = {}) {
  const digits = String(whatsappNumber || '').replace(/\D/g, '');
  if (!digits) return null;
  const intl = digits.length === 10 ? `91${digits}` : digits;
  const text = buildWhatsAppOrderMessage(items, options);
  return `https://wa.me/${intl}?text=${encodeURIComponent(text)}`;
}
