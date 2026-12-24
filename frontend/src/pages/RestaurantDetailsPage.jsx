import { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { getRestaurant } from "../services/discoveryApi.js";

export default function RestaurantDetailsPage() {
  const { restaurantId } = useParams();
  const [restaurant, setRestaurant] = useState(null);
  const [loadedId, setLoadedId] = useState("");
  const [error, setError] = useState("");
  const loading = loadedId !== restaurantId;

  useEffect(() => {
    let active = true;
    getRestaurant(restaurantId)
      .then(({ restaurant: details }) => {
        if (active) {
          setRestaurant(details);
          setError("");
          setLoadedId(restaurantId);
        }
      })
      .catch((requestError) => {
        if (active) {
          setError(requestError.message);
          setLoadedId(restaurantId);
        }
      });
    return () => {
      active = false;
    };
  }, [restaurantId]);

  if (loading) {
    return <p className="mx-auto my-12 max-w-4xl text-center text-slate-600">Loading restaurant…</p>;
  }
  if (error) {
    return <p className="mx-auto my-12 max-w-4xl rounded-xl bg-red-50 p-5 text-red-800" role="alert">{error}</p>;
  }
  if (!restaurant) {
    return <p className="mx-auto my-12 max-w-4xl rounded-xl bg-white p-5 text-slate-600">Restaurant not found.</p>;
  }

  return (
    <article className="mx-auto my-10 max-w-4xl overflow-hidden rounded-3xl bg-white shadow-sm ring-1 ring-slate-200">
      <div className="bg-emerald-800 px-6 py-10 text-white sm:px-10 sm:py-14">
        <Link className="text-sm text-emerald-100 hover:text-white" to="/">
          ← All restaurants
        </Link>
        <div className="mt-8 flex flex-wrap items-start justify-between gap-4">
          <div>
            <p className="text-sm font-medium text-emerald-100">
              {restaurant.cuisine} · {restaurant.city}
            </p>
            <h1 className="mt-2 text-3xl font-bold sm:text-4xl">
              {restaurant.name}
            </h1>
          </div>
          <span className="rounded-full bg-white px-3 py-1.5 font-semibold text-emerald-900">
            ★ {restaurant.rating.toFixed(1)}
          </span>
        </div>
        <p className="mt-5 max-w-2xl leading-7 text-emerald-50">
          {restaurant.description}
        </p>
      </div>
      <div className="grid gap-6 p-6 sm:grid-cols-2 sm:p-10">
        <div>
          <h2 className="font-semibold">Restaurant details</h2>
          <dl className="mt-4 space-y-3 text-sm">
            <div className="flex justify-between gap-4">
              <dt className="text-slate-500">Status</dt>
              <dd className="font-medium">{restaurant.is_open ? "Open" : "Closed"}</dd>
            </div>
            <div className="flex justify-between gap-4">
              <dt className="text-slate-500">Hours</dt>
              <dd className="font-medium">{restaurant.open_hours}</dd>
            </div>
            <div className="flex justify-between gap-4">
              <dt className="text-slate-500">Price level</dt>
              <dd className="font-medium">{restaurant.price_band} / 4</dd>
            </div>
            <div className="flex justify-between gap-4">
              <dt className="text-slate-500">Location</dt>
              <dd className="font-medium">{restaurant.lat}, {restaurant.lng}</dd>
            </div>
          </dl>
        </div>
        <div className="flex items-end">
          <Link
            className="w-full rounded-xl bg-emerald-700 px-5 py-3 text-center font-semibold text-white hover:bg-emerald-800"
            to={`/restaurants/${encodeURIComponent(restaurant.id)}/menu`}
          >
            Explore the menu
          </Link>
        </div>
      </div>
    </article>
  );
}
