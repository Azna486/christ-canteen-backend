import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';

// The cart lives in the browser. It holds items from ONE canteen at a time.
const CART_KEY = 'canteen_cart';
const empty = { canteenId: null, canteenName: '', items: {} };

function loadCart() {
  try {
    const c = JSON.parse(localStorage.getItem(CART_KEY));
    return c && c.items ? c : empty;
  } catch { return empty; }
}

const CartContext = createContext(null);

export function CartProvider({ children }) {
  const [cart, setCart] = useState(loadCart);

  useEffect(() => {
    try { localStorage.setItem(CART_KEY, JSON.stringify(cart)); } catch { /* storage blocked */ }
  }, [cart]);

  const add = useCallback((canteen, item) => {
    setCart((c) => {
      let base = c;
      if (c.canteenId && c.canteenId !== canteen.id && Object.keys(c.items).length) {
        if (!window.confirm(`Your cart has items from ${c.canteenName}. Start a new cart for ${canteen.name}?`)) return c;
        base = empty;
      }
      const prev = base.items[item.id];
      return {
        canteenId: canteen.id,
        canteenName: canteen.name,
        items: {
          ...base.items,
          [item.id]: {
            id: item.id,
            name: item.name,
            pricePaise: item.pricePaise,
            maxPerOrder: item.maxPerOrder,
            quantity: (prev ? prev.quantity : 0) + 1
          }
        }
      };
    });
  }, []);

  const setQty = useCallback((id, qty) => {
    setCart((c) => {
      const items = { ...c.items };
      if (qty <= 0) delete items[id];
      else if (items[id]) items[id] = { ...items[id], quantity: qty };
      return Object.keys(items).length ? { ...c, items } : empty;
    });
  }, []);

  const updatePrice = useCallback((id, pricePaise) => {
    setCart((c) => (c.items[id] ? { ...c, items: { ...c.items, [id]: { ...c.items[id], pricePaise } } } : c));
  }, []);

  const clear = useCallback(() => setCart(empty), []);

  // Replaces the whole cart (used by "Order again").
  const replace = useCallback((canteen, lines) => {
    const items = {};
    lines.forEach((l) => { items[l.id] = l; });
    setCart(lines.length ? { canteenId: canteen.id, canteenName: canteen.name, items } : empty);
  }, []);

  const lines = useMemo(() => Object.values(cart.items), [cart]);
  const count = lines.reduce((s, l) => s + l.quantity, 0);
  const total = lines.reduce((s, l) => s + l.quantity * l.pricePaise, 0);

  return (
    <CartContext.Provider value={{ cart, lines, count, total, add, setQty, updatePrice, clear, replace }}>
      {children}
    </CartContext.Provider>
  );
}

export const useCart = () => useContext(CartContext);
