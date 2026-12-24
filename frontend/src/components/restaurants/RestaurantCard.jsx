import { Link } from "react-router-dom";

export default function RestaurantCard({ restaurant }) {
  return (
    <article className="flex h-full flex-col rounded-2xl bg-white p-5 shadow-sm ring-1 ring-slate-200 transition hover:-translate-y-0.5 hover:shadow-md">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold text-slate-900">
            {restaurant.name}
          </h2>
          <p className="mt-1 text-sm text-slate-600">
            {restaurant.cuisine} · {restaurant.city}
          </p>
        </div>
        <span className="shrink-0 rounded-full bg-emerald-50 px-2.5 py-1 text-sm font-semibold text-emerald-800">
          ★ {restaurant.rating.toFixed(1)}
        </span>
      </div>
      <p className="mt-4 flex-1 text-sm leading-6 text-slate-600">
        {restaurant.description}
      </p>
      <div className="mt-4 flex items-center justify-between border-t border-slate-100 pt-4 text-sm text-slate-600">
        <span>{restaurant.is_open ? "Open now" : "Currently closed"}</span>
        <span>Price level {restaurant.price_band} / 4</span>
      </div>
      <Link
        className="mt-4 inline-flex justify-center rounded-lg bg-emerald-700 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-800"
        to={`/restaurants/${encodeURIComponent(restaurant.id)}`}
      >
        View restaurant
      </Link>
    </article>
  );
}
