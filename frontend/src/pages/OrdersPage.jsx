import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { getOrders } from "../services/commerceApi.js";
export default function OrdersPage() {
  const [orders, setOrders] = useState([]); const [error, setError] = useState(""); const [loading, setLoading] = useState(true);
  useEffect(() => { let active = true; getOrders().then((result) => { if (active) setOrders(result.orders); }).catch((e) => { if (active) setError(e.message); }).finally(() => { if (active) setLoading(false); }); return () => { active = false; }; }, []);
  if (loading) return <p className="mx-auto my-12 max-w-3xl text-center text-slate-600">Loading your orders…</p>;
  return <section className="mx-auto max-w-3xl py-8"><h1 className="mb-5 text-3xl font-bold">My orders</h1>{error && <p className="rounded-xl bg-red-50 p-4 text-red-800" role="alert">{error}</p>}{!error && !orders.length && <p className="rounded-xl bg-white p-6 text-slate-600">You have no orders yet.</p>}<div className="space-y-3">{orders.map((order) => <Link className="flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-white p-5 shadow-sm ring-1 ring-slate-200 hover:ring-emerald-400" key={order._id} to={`/orders/${order._id}`}><span><strong className="block">{order.restaurantName}</strong><span className="text-sm text-slate-500">{new Date(order.createdAt).toLocaleString()} · {order.status}</span></span><strong>₹{order.total}</strong></Link>)}</div></section>;
}
