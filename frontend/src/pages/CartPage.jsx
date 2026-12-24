import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { useAuth } from "../context/AuthContext.jsx";
import { useCart } from "../context/CartContext.jsx";
import { checkout, previewCheckout } from "../services/commerceApi.js";

const currency = (value) => `₹${Number(value ?? 0).toLocaleString("en-IN")}`;

export default function CartPage() {
  const { user } = useAuth();
  const { cart, loading, update, remove, refresh } = useCart();
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [address, setAddress] = useState(user.address || "");
  const [method, setMethod] = useState("cod");
  const [preview, setPreview] = useState(null);
  const navigate = useNavigate();
  const previewKey = JSON.stringify({ address, method, items: cart.items.map((item) => [item.dishId, item.quantity, item.dish?.price]) });
  const activePreview = preview?.requestKey === previewKey ? preview : null;

  async function reviewOrder(event) {
    event.preventDefault();
    setBusy(true); setError(""); setPreview(null);
    try {
      const result = await previewCheckout({ deliveryAddress: address, paymentMethod: method });
      setPreview({ ...result.preview, requestKey: previewKey });
    } catch (requestError) { setError(requestError.message); }
    finally { setBusy(false); }
  }

  async function confirmOrder() {
    if (!activePreview?.availability || !activePreview.fingerprint) return;
    setBusy(true); setError("");
    try {
      const key = globalThis.crypto?.randomUUID?.() ?? `${Date.now()}-${Math.random()}`;
      const result = await checkout({ deliveryAddress: address, paymentMethod: method }, key.replaceAll("-", "_"), activePreview.fingerprint);
      setPreview(null);
      navigate("/orders/confirmation", { state: { orders: result.orders } });
      await refresh();
    } catch (requestError) {
      setError(`${requestError.message} Request a fresh preview before trying again.`);
      setPreview(null);
      await refresh().catch(() => {});
    } finally { setBusy(false); }
  }

  if (loading) return <p className="mx-auto my-12 max-w-4xl text-center text-slate-600">Loading your cart…</p>;
  if (!cart.items.length) return <section className="mx-auto my-12 max-w-3xl rounded-2xl bg-white p-8 text-center shadow-sm ring-1 ring-slate-200"><h1 className="text-2xl font-semibold">Your cart is empty</h1><p className="mt-2 text-slate-600">Browse a menu to add something you like.</p><Link className="mt-5 inline-block rounded-lg bg-emerald-700 px-5 py-2 font-semibold text-white" to="/">Explore restaurants</Link></section>;

  return <div className="mx-auto grid max-w-5xl gap-6 py-8 lg:grid-cols-[1.5fr_1fr]">
    <section><h1 className="mb-5 text-3xl font-bold">Your cart</h1>
      {error && <p className="mb-4 rounded-xl bg-red-50 p-4 text-red-800" role="alert">{error}</p>}
      {cart.groups.map((group) => <section className="mb-5 rounded-2xl bg-white p-5 shadow-sm ring-1 ring-slate-200" key={group.restaurant.id}>
        <h2 className="font-semibold">{group.restaurant.name}</h2>
        <div className="mt-3 divide-y">{group.items.map((item) => <div className="flex flex-wrap items-center justify-between gap-3 py-4" key={item.dishId}>
          <div><p className="font-medium">{item.dish.name}</p><p className="text-sm text-slate-500">{currency(item.dish.price)} each · {currency(item.subtotal)}</p></div>
          <div className="flex items-center gap-2"><label className="sr-only" htmlFor={`qty-${item.dishId}`}>Quantity for {item.dish.name}</label><input className="w-16 rounded-lg border border-slate-300 px-2 py-1" id={`qty-${item.dishId}`} type="number" min="1" max="99" value={item.quantity} onChange={(event) => { const quantity = Number(event.target.value); if (Number.isInteger(quantity) && quantity >= 1 && quantity <= 99) update(item.dishId, quantity).catch((requestError) => setError(requestError.message)); }} /><button className="text-sm text-red-700 hover:underline" onClick={() => remove(item.dishId).catch((requestError) => setError(requestError.message))} type="button">Remove</button></div>
        </div>)}</div><p className="text-right text-sm font-semibold">Restaurant subtotal: {currency(group.subtotal)}</p>
      </section>)}
    </section>
    <aside className="h-fit rounded-2xl bg-white p-5 shadow-sm ring-1 ring-slate-200">
      <h2 className="text-xl font-semibold">Checkout</h2>
      <p className="mt-3 flex justify-between font-semibold"><span>Basket total</span><span>{currency(cart.total)}</span></p>
      <form className="mt-5 space-y-4" onSubmit={reviewOrder}>
        <label className="block text-sm font-medium">Delivery address<textarea className="mt-1 min-h-24 w-full rounded-lg border border-slate-300 px-3 py-2 font-normal" maxLength="500" required value={address} onChange={(event) => setAddress(event.target.value)} /></label>
        <label className="block text-sm font-medium">Payment<select className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 font-normal" value={method} onChange={(event) => setMethod(event.target.value)}><option value="cod">Cash on Delivery</option><option value="demo">Demo payment (no charge)</option></select></label>
        {!activePreview && <button className="w-full rounded-lg bg-emerald-700 px-4 py-3 font-semibold text-white disabled:opacity-60" disabled={busy} type="submit">{busy ? "Preparing preview…" : "Review itemized order"}</button>}
      </form>
      {activePreview && <section className="mt-5 rounded-xl border border-emerald-200 bg-emerald-50 p-4" aria-label="Fresh order preview">
        <h3 className="font-semibold">Fresh order preview</h3>
        <p className={`mt-1 text-xs font-medium ${activePreview.availability ? "text-emerald-800" : "text-red-800"}`}>{activePreview.availability ? "Available; review and confirm below." : "Unavailable or restricted; this order cannot be placed."}</p>
        <div className="mt-3 divide-y divide-emerald-100">{activePreview.items.map((item) => <div className="flex justify-between gap-3 py-2 text-sm" key={item.dishId}><span>{item.quantity} × {item.dish?.name ?? item.dishId}{item.issues?.length ? <span className="block text-xs text-red-800">{item.issues.join(", ")}</span> : null}</span><span>{item.subtotal === null ? "—" : currency(item.subtotal)}</span></div>)}</div>
        <dl className="mt-3 space-y-1 border-t border-emerald-200 pt-3 text-sm"><div className="flex justify-between"><dt>Subtotal</dt><dd>{currency(activePreview.subtotal)}</dd></div><div className="flex justify-between"><dt>Fees</dt><dd>{currency(activePreview.fees)} (none configured)</dd></div><div className="flex justify-between font-bold"><dt>Total</dt><dd>{currency(activePreview.total)}</dd></div></dl>
        <p className="mt-2 text-xs text-slate-600">Delivery ETA is unavailable; no delivery-time data is configured.</p>
        {activePreview.availability && <button className="mt-4 w-full rounded-lg bg-emerald-700 px-4 py-3 font-semibold text-white disabled:opacity-60" disabled={busy} onClick={confirmOrder} type="button">{busy ? "Placing order…" : "Confirm this exact order"}</button>}
      </section>}
      <p className="mt-3 text-xs text-slate-500">You will receive a separate order for each restaurant. Any cart, address, or payment change requires a new preview.</p>
    </aside>
  </div>;
}
