import { Link, useLocation, Navigate } from "react-router-dom";
export default function OrderConfirmationPage() {
  const orders = useLocation().state?.orders;
  if (!Array.isArray(orders) || !orders.length) return <Navigate to="/orders" replace />;
  return <section className="mx-auto my-12 max-w-3xl rounded-2xl bg-white p-8 shadow-sm ring-1 ring-slate-200"><p className="text-sm font-semibold text-emerald-800">Order placed</p><h1 className="mt-2 text-3xl font-bold">Thanks for your order</h1><p className="mt-2 text-slate-600">We created {orders.length} restaurant order{orders.length === 1 ? "" : "s"}.</p><div className="mt-6 space-y-3">{orders.map((order) => <Link className="flex justify-between rounded-xl bg-slate-50 p-4 hover:bg-emerald-50" key={order._id} to={`/orders/${order._id}`}><span>{order.restaurantName} · {order._id.slice(-8)}</span><strong>₹{order.total}</strong></Link>)}</div><Link className="mt-6 inline-block font-semibold text-emerald-800 hover:underline" to="/orders">View all orders</Link></section>;
}
