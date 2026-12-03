import { createContext, useContext, useEffect, useMemo, useState } from 'react';
import { useStore } from './StoreContext.jsx';

const CartContext = createContext(null);
const CART_STORAGE_KEY = 'mk_shopping_cart';

export function CartProvider({ children }) {
  const { products } = useStore();
  const [rawCart, setRawCart] = useState(() => {
    try {
      const saved = localStorage.getItem(CART_STORAGE_KEY);
      return saved ? JSON.parse(saved) : [];
    } catch {
      return [];
    }
  });
  const [isDrawerOpen, setIsDrawerOpen] = useState(false);

  useEffect(() => {
    localStorage.setItem(CART_STORAGE_KEY, JSON.stringify(rawCart));
  }, [rawCart]);

  // Synchronize cart items with live product price/photo/availability/stock from server
  const items = useMemo(() => {
    if (!products || products.length === 0) {
      return rawCart;
    }
    const productMap = new Map(products.map((p) => [p._id, p]));
    return rawCart
      .map((entry) => {
        const live = productMap.get(entry.productId);
        if (!live) return null;
        const maxAvailable = live.isAvailable ? Math.max(0, live.stock) : 0;
        const clampedQty = maxAvailable > 0 ? Math.min(entry.quantity, maxAvailable) : 0;
        if (clampedQty <= 0) return null;
        return {
          productId: live._id,
          name: live.name,
          unit: live.unit,
          price: live.price,
          imageUrl: live.imageUrl || '',
          stock: live.stock,
          isAvailable: live.isAvailable,
          quantity: clampedQty,
        };
      })
      .filter(Boolean);
  }, [rawCart, products]);

  const addItem = (product, qty = 1) => {
    if (!product || !product.isAvailable || product.stock <= 0) return;
    setRawCart((prev) => {
      const existing = prev.find((i) => i.productId === product._id);
      const nextQty = Math.min((existing?.quantity || 0) + qty, product.stock);
      if (existing) {
        return prev.map((i) =>
          i.productId === product._id ? { ...i, quantity: nextQty } : i
        );
      }
      return [
        ...prev,
        {
          productId: product._id,
          name: product.name,
          unit: product.unit,
          price: product.price,
          imageUrl: product.imageUrl || '',
          stock: product.stock,
          isAvailable: product.isAvailable,
          quantity: nextQty,
        },
      ];
    });
  };

  const updateQuantity = (productId, nextQuantity) => {
    setRawCart((prev) => {
      if (nextQuantity <= 0) {
        return prev.filter((i) => i.productId !== productId);
      }
      const live = products.find((p) => p._id === productId);
      const maxStock = live ? live.stock : Infinity;
      const clamped = Math.min(nextQuantity, maxStock);
      if (clamped <= 0) return prev.filter((i) => i.productId !== productId);
      return prev.map((i) => (i.productId === productId ? { ...i, quantity: clamped } : i));
    });
  };

  const removeItem = (productId) => {
    setRawCart((prev) => prev.filter((i) => i.productId !== productId));
  };

  const clearCart = () => {
    setRawCart([]);
  };

  const totalItems = items.reduce((sum, i) => sum + i.quantity, 0);
  const subtotal = items.reduce((sum, i) => sum + i.price * i.quantity, 0);

  return (
    <CartContext.Provider
      value={{
        items,
        totalItems,
        subtotal,
        addItem,
        updateQuantity,
        removeItem,
        clearCart,
        isDrawerOpen,
        setIsDrawerOpen,
      }}
    >
      {children}
    </CartContext.Provider>
  );
}

export function useCart() {
  const ctx = useContext(CartContext);
  if (!ctx) throw new Error('useCart must be used inside CartProvider');
  return ctx;
}

