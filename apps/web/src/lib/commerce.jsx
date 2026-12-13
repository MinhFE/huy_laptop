import { useEffect, useRef, useState } from "react";
import { commerceService } from "./services.js";
import { useNavigation } from "./navigation.jsx";
import {
  clearPendingCheckout,
  isDefinitiveCheckoutError,
  readPendingCheckout,
  savePendingCheckout,
} from "./checkout.js";

const emptyCart = { items: [], version: 0 };
export function useCommerce({
  preview,
  fixture,
  account,
  accountGeneration,
  runMutation,
}) {
  const currentNavigation = useNavigation(),
    navigation = useRef(currentNavigation);
  navigation.current = currentNavigation;
  const owner =
    (preview ? "preview:" : "live:") +
    (account ? (account.id ?? "fixture") : "guest") +
    ":" +
    accountGeneration;
  const [data, setData] = useState({
    owner: "",
    cart: emptyCart,
    orders: [],
    error: "",
    loaded: false,
  });
  const [attempt, setAttempt] = useState(0),
    [busy, setBusy] = useState(false);
  const epoch = useRef(0),
    dataRef = useRef(data);
  dataRef.current = data;
  const current = data.owner === owner;
  const knownRecoveredOrder =
    current &&
    data.recoveredId &&
    [
      "/dat-hang-thanh-cong/" + data.recoveredId,
      "/don-hang/" + data.recoveredId,
    ].includes(currentNavigation.path);
  const ready =
    current && data.loaded && (!data.pendingRead || !!knownRecoveredOrder);
  const update = (version, fn) => {
    if (epoch.current === version) setData((previous) => fn(previous));
  };
  useEffect(() => {
    const version = ++epoch.current,
      abort = new AbortController();
    let active = true,
      recovered = null;
    setData({ owner, cart: emptyCart, orders: [], error: "", loaded: false });
    setBusy(false);
    if (preview) {
      if (fixture)
        setData({
          owner,
          cart: {
            items: account ? structuredClone(fixture.cart) : [],
            version: 0,
          },
          orders: account ? structuredClone(fixture.orders) : [],
          error: "",
          loaded: true,
        });
    } else if (!account) {
      setData({ owner, cart: emptyCart, orders: [], error: "", loaded: true });
    } else if (account.role !== "customer") {
      setData({
        owner,
        cart: emptyCart,
        orders: [],
        loaded: true,
        error:
          "Vui lòng dùng tài khoản khách hàng để mua hàng và xem đơn cá nhân.",
      });
    } else {
      (async () => {
        const pending = readPendingCheckout(account.id);
        if (pending) {
          try {
            recovered = await runMutation(() =>
              commerceService.checkout(pending),
            );
            clearPendingCheckout(account.id);
          } catch (error) {
            if (isDefinitiveCheckoutError(error))
              clearPendingCheckout(account.id);
            throw error;
          }
          if (!active || epoch.current !== version) return;
          // Checkout already returned authoritative order/cart data. Confirmation must
          // not depend on the separate history refresh succeeding afterwards.
          setData({
            owner,
            cart: recovered.cart,
            orders: [recovered],
            recoveredId: recovered.id,
            pendingRead: true,
            error: "",
            loaded: true,
          });
          if (navigation.current.path === "/thanh-toan")
            navigation.current.navigate(
              "/dat-hang-thanh-cong/" + recovered.id,
              { replace: true },
            );
        }
        const [cart, orders] = await Promise.all([
          commerceService.cart(abort.signal),
          commerceService.orders(abort.signal),
        ]);
        if (!active || epoch.current !== version) return;
        setData({ owner, cart, orders, error: "", loaded: true });
      })().catch((error) => {
        if (active && !abort.signal.aborted && epoch.current === version)
          setData({
            owner,
            cart: recovered?.cart ?? emptyCart,
            orders: recovered ? [recovered] : [],
            recoveredId: recovered?.id,
            pendingRead: false,
            loaded: true,
            error: error.message,
          });
      });
    }
    return () => {
      active = false;
      abort.abort();
      epoch.current++;
    };
  }, [owner, fixture, attempt]);
  const requireReady = () => {
    if (!account) throw new Error("Vui lòng đăng nhập để tiếp tục.");
    if (!ready || data.pendingRead || (data.error && !knownRecoveredOrder))
      throw new Error(
        data.error ||
          "Đang tải dữ liệu mua hàng. Vui lòng thử lại sau ít giây.",
      );
  };
  const mutate = async (work, apply) => {
    requireReady();
    const version = epoch.current;
    setBusy(true);
    try {
      return await runMutation(work, (result) => {
        update(version, (previous) => apply(previous, result));
        return result;
      });
    } finally {
      if (epoch.current === version) setBusy(false);
    }
  };
  const previewCart = (fn) =>
    setData((previous) => ({
      ...previous,
      cart: { ...previous.cart, items: fn(previous.cart.items) },
    }));
  const addToCart = async (product, quantity) => {
    requireReady();
    if (!preview)
      return mutate(
        () => commerceService.add(product.sku, quantity),
        (previous, cart) => ({ ...previous, cart }),
      );
    previewCart((items) => {
      const existing = items.find((i) => i.product.sku === product.sku),
        next = (existing?.quantity ?? 0) + quantity;
      if (next > product.commercial.stock_quantity) return items;
      return existing
        ? items.map((i) => (i === existing ? { ...i, quantity: next } : i))
        : [...items, { product, quantity }];
    });
  };
  const updateQuantity = async (sku, quantity) => {
    if (!preview)
      return mutate(
        () => commerceService.setQuantity(sku, quantity),
        (previous, cart) => ({ ...previous, cart }),
      );
    previewCart((items) =>
      items.map((i) =>
        i.product.sku === sku
          ? {
              ...i,
              quantity: Math.max(
                1,
                Math.min(i.product.commercial.stock_quantity, quantity),
              ),
            }
          : i,
      ),
    );
  };
  const removeFromCart = async (sku) => {
    if (!preview)
      return mutate(
        () => commerceService.remove(sku),
        (previous, cart) => ({ ...previous, cart }),
      );
    previewCart((items) => items.filter((i) => i.product.sku !== sku));
  };
  const placeOrder = async (recipient) => {
    requireReady();
    if (preview) {
      if (!data.cart.items.length)
        throw new Error("Vui lòng kiểm tra lại giỏ hàng.");
      const order = {
        id: "HL-" + Date.now(),
        createdAt: new Date().toISOString(),
        status: "pending",
        payment: "paid",
        recipient: { ...recipient },
        items: structuredClone(data.cart.items),
      };
      setData((previous) => ({
        ...previous,
        cart: emptyCart,
        orders: [order, ...previous.orders],
      }));
      return order;
    }
    const version = epoch.current;
    return mutate(
      async () => {
        let body = readPendingCheckout(account.id);
        if (
          body &&
          JSON.stringify(body.recipient) !== JSON.stringify(recipient)
        )
          throw new Error(
            "Lần đặt hàng trước chưa rõ kết quả. Vui lòng tải lại trang để kiểm tra trước khi thay đổi thông tin nhận hàng.",
          );
        if (!body) {
          const cart = dataRef.current.cart;
          body = {
            requestId: crypto.randomUUID(),
            cartVersion: cart.version,
            recipient,
            items: cart.items.map((i) => ({
              sku: i.product.sku,
              quantity: i.quantity,
              unitPrice: i.product.commercial.price_vnd,
            })),
          };
          savePendingCheckout(account.id, body);
        }
        try {
          const order = await commerceService.checkout(body);
          clearPendingCheckout(account.id);
          return order;
        } catch (error) {
          if (isDefinitiveCheckoutError(error))
            clearPendingCheckout(account.id);
          if (error.cart)
            update(version, (previous) => ({ ...previous, cart: error.cart }));
          throw error;
        }
      },
      (previous, order) => ({
        ...previous,
        cart: order.cart,
        orders: [order, ...previous.orders.filter((o) => o.id !== order.id)],
      }),
    );
  };
  const cancelOrder = async (id) => {
    if (!preview)
      return mutate(
        () => commerceService.cancel(id),
        (previous, order) => ({
          ...previous,
          orders: previous.orders.map((o) => (o.id === id ? order : o)),
        }),
      );
    setData((previous) => ({
      ...previous,
      orders: previous.orders.map((o) =>
        o.id === id && ["pending", "confirmed"].includes(o.status)
          ? { ...o, status: "cancelled", payment: "refunded" }
          : o,
      ),
    }));
  };
  return {
    cart: current ? data.cart.items : [],
    orders: current ? data.orders : [],
    commerceReady: ready,
    commerceError: current && !knownRecoveredOrder ? data.error : "",
    commerceBusy: busy,
    retryCommerce: () => setAttempt((n) => n + 1),
    addToCart,
    updateQuantity,
    removeFromCart,
    placeOrder,
    cancelOrder,
  };
}
