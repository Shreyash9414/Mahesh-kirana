/**
 * Shared multilingual grocery synonym & transliteration map (English, Hindi, Marathi).
 * Used for both multilingual product search and voice-based grocery parsing.
 */
export const GROCERY_SYNONYMS = [
  ['rice', 'chawal', 'चावल', 'tandul', 'taandul', 'तांदूळ', 'bhat', 'kolam', 'basmati'],
  ['wheat', 'atta', 'aata', 'आटा', 'gehu', 'गहू', 'गेहूं', 'पीठ', 'pith', 'kank'],
  ['milk', 'doodh', 'dudh', 'दूध', 'taaza'],
  ['sugar', 'cheeni', 'chini', 'चीनी', 'shakkar', 'sakhar', 'saakhar', 'साखर'],
  ['oil', 'tel', 'तेल', 'sunflower', 'groundnut', 'mustard'],
  ['salt', 'namak', 'नमक', 'mith', 'meeth', 'मीठ'],
  ['tea', 'chai', 'चाय', 'chaha', 'चहा', 'patti'],
  ['coffee', 'कॉफी', 'कॉफ़ी'],
  ['dal', 'daal', 'दाल', 'डाळ', 'toor', 'tur', 'moong', 'masoor', 'chana'],
  ['flour', 'besan', 'बेसन', 'maida', 'मैदा', 'rava', 'suji', 'रवा', 'सूजी'],
  ['butter', 'makhan', 'मक्खन', 'लोणी', 'loni'],
  ['ghee', 'tup', 'toop', 'तूप', 'घी'],
  ['curd', 'dahi', 'दही'],
  ['paneer', 'पनीर'],
  ['bread', 'पाव', 'ब्रेड'],
  ['biscuit', 'biscuits', 'बिस्किट', 'बिस्कुट'],
  ['soap', 'sabun', 'साबुन', 'साबण'],
  ['shampoo', 'शैम्पू', 'शॅम्पू'],
  ['toothpaste', 'paste', 'पेस्ट', 'manjan'],
  ['detergent', 'surf', 'washing powder', 'निरमा', 'डिटर्जंट'],
  ['turmeric', 'haldi', 'हल्दी', 'हळद', 'halad'],
  ['chilli', 'mirchi', 'mirch', 'मिर्च', 'मिरची', 'tikhat', 'तिखट'],
  ['coriander', 'dhania', 'धनिया', 'कोथिंबीर', 'dhane', 'धणे'],
  ['cumin', 'jeera', 'जीरा', 'जिरे', 'jire'],
  ['onion', 'pyaz', 'प्याज', 'kanda', 'कांदा'],
  ['potato', 'aloo', 'आलू', 'batata', 'बटाटा'],
  ['tomato', 'tamatar', 'टमाटर', 'टोमॅटो'],
  ['jaggery', 'gud', 'गुड़', 'gul', 'गूळ'],
  ['poha', 'पोहा', 'पोहे', 'pohe'],
  ['peanuts', 'moongfali', 'मूंगफली', 'shengdana', 'शेंगदाणे'],
  ['noodles', 'maggi', 'मॅगी', 'मैगी'],
  ['chips', 'wafers', 'वेफर्स', 'चिप्स'],
  ['juice', 'जूस', 'रस'],
  ['water', 'pani', 'पाणी', 'पानी'],
  ['cold drink', 'soda', 'cola', 'पेय'],
];

const NUMBER_WORDS = {
  a: 1,
  an: 1,
  one: 1,
  ek: 1,
  एक: 1,
  two: 2,
  do: 2,
  don: 2,
  दो: 2,
  दोन: 2,
  three: 3,
  teen: 3,
  tin: 3,
  तीन: 3,
  four: 4,
  char: 4,
  chaar: 4,
  चार: 4,
  five: 5,
  panch: 5,
  paach: 5,
  पांच: 5,
  पाच: 5,
  six: 6,
  chhe: 6,
  saha: 6,
  छह: 6,
  सहा: 6,
  ten: 10,
  das: 10,
  daha: 10,
  दस: 10,
  दहा: 10,
};

const STOP_WORDS = new Set([
  'i', 'want', 'need', 'please', 'give', 'me', 'add', 'to', 'cart', 'of', 'and', 'with',
  'मुझे', 'चाहिए', 'दो', 'दे', 'दीजिए', 'और', 'एक', 'किलो', 'ग्राम', 'लिटर', 'लीटर', 'पॅकेट', 'पैकेट',
  'मला', 'पाहिजे', 'हवे', 'हवा', 'आणि', 'द्या', 'कृपया', 'नग',
  'chahiye', 'pahije', 'hava', 'have', 'dya', 'aur', 'ani', 'kilo', 'kg', 'gram', 'g', 'litre', 'liter', 'l', 'packet', 'pack', 'pcs', 'piece',
]);

export function expandSearchTerms(query) {
  const clean = String(query || '').trim().toLowerCase();
  if (!clean) return [];
  const tokens = clean.split(/\s+/).filter(Boolean);
  const expanded = new Set([clean, ...tokens]);

  for (const group of GROCERY_SYNONYMS) {
    if (group.some((term) => clean.includes(term) || tokens.includes(term))) {
      for (const term of group) expanded.add(term);
    }
  }
  return Array.from(expanded);
}

/**
 * Parses a multilingual voice transcript (English / Hindi / Marathi) into candidate items
 * and matches them against live store products.
 */
export function parseVoiceGroceryQuery(transcript, products) {
  const clean = String(transcript || '').trim();
  if (!clean) return [];

  // Split multi-item utterances on "and", "aur", "ani", "आणि", "और", or commas
  const segments = clean
    .split(/,|\band\b|\baur\b|\bani\b|आणि|और/i)
    .map((s) => s.trim())
    .filter(Boolean);

  const results = [];
  const seenProductIds = new Set();

  for (const segment of segments) {
    const lower = segment.toLowerCase();
    const tokens = lower.split(/\s+/).filter(Boolean);

    // Extract spoken quantity (digit or Hindi/Marathi/English number word)
    let quantity = 1;
    const digitMatch = lower.match(/\b(\d+)\b/);
    if (digitMatch) {
      quantity = Math.max(1, Math.min(20, Number(digitMatch[1])));
    } else {
      for (const tok of tokens) {
        if (NUMBER_WORDS[tok]) {
          quantity = NUMBER_WORDS[tok];
          break;
        }
      }
    }

    // Build meaningful search terms from segment + synonym expansions
    const meaningfulTokens = tokens.filter((t) => !STOP_WORDS.has(t) && !/^\d+$/.test(t));
    const expanded = new Set(meaningfulTokens);
    for (const tok of meaningfulTokens) {
      for (const group of GROCERY_SYNONYMS) {
        if (group.some((syn) => syn === tok || tok.includes(syn) || syn.includes(tok))) {
          group.forEach((syn) => expanded.add(syn));
        }
      }
    }

    // Score products
    let bestProduct = null;
    let bestScore = 0;

    for (const product of products) {
      const haystack = [
        product.name,
        product.description,
        product.category,
        product.unit,
        product.translations?.hi?.name,
        product.translations?.mr?.name,
        ...(product.searchKeywords || []),
      ]
        .filter(Boolean)
        .join(' ')
        .toLowerCase();

      let score = 0;
      for (const term of expanded) {
        if (term.length < 2) continue;
        if (haystack.includes(term)) {
          score += meaningfulTokens.includes(term) ? 4 : 2;
        }
      }

      // Bonus if unit matches spoken unit (e.g., "1 kg", "500 g", "1 litre")
      if (lower.includes('kg') || lower.includes('kilo') || lower.includes('किलो')) {
        if (product.unit.toLowerCase().includes('kg')) score += 1;
      }
      if (lower.includes('litre') || lower.includes('liter') || lower.includes('लिटर') || lower.includes('लीटर')) {
        if (product.unit.toLowerCase().includes('l')) score += 1;
      }

      if (score > bestScore) {
        bestScore = score;
        bestProduct = product;
      }
    }

    if (bestProduct && !seenProductIds.has(bestProduct._id.toString())) {
      seenProductIds.add(bestProduct._id.toString());
      results.push({
        rawPhrase: segment,
        product: bestProduct,
        suggestedQuantity:
          bestProduct.stock > 0 ? Math.min(quantity, bestProduct.stock) : 1,
      });
    }
  }

  return results;
}

