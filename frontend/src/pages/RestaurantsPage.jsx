import { useEffect, useState } from "react";
import RestaurantCard from "../components/restaurants/RestaurantCard.jsx";
import Pagination from "../components/restaurants/Pagination.jsx";
import { getRestaurants } from "../services/discoveryApi.js";

const cities = ["Bengaluru", "Chennai", "Delhi", "Hyderabad", "Mumbai", "Pune"];
const cuisines = [
  "Biryani",
  "Chinese",
  "Desserts",
  "Healthy",
  "North Indian",
  "Seafood",
  "South Indian",
  "Street Food",
];

export default function RestaurantsPage() {
  const [draft, setDraft] = useState({
    search: "",
    city: "",
    cuisine: "",
    minRating: "",
    sortBy: "rating",
    order: "desc",
  });
  const [filters, setFilters] = useState({ sortBy: "rating", order: "desc" });
  const [page, setPage] = useState(1);
  const [result, setResult] = useState(null);
  const [loadedKey, setLoadedKey] = useState("");
  const [error, setError] = useState("");

  const query = new URLSearchParams({ ...filters, page, limit: 12 }).toString();
  const loading = loadedKey !== query;

  useEffect(() => {
    let active = true;
    getRestaurants(Object.fromEntries(new URLSearchParams(query)))
      .then((response) => {
        if (active) {
          setResult(response);
          setError("");
          setLoadedKey(query);
        }
      })
      .catch((requestError) => {
        if (active) {
          setError(requestError.message);
          setLoadedKey(query);
        }
      });
    return () => {
      active = false;
    };
  }, [query]);

  function updateDraft(event) {
    const { name, value } = event.target;
    setDraft((current) => ({ ...current, [name]: value }));
  }

  function applyFilters(event) {
    event.preventDefault();
    const nextFilters = Object.fromEntries(
      Object.entries(draft).filter(([, value]) => value !== ""),
    );
    setFilters(nextFilters);
    setPage(1);
  }

  return (
    <div className="mx-auto max-w-6xl pb-12">
      <section className="py-10 sm:py-14">
        <p className="text-sm font-semibold uppercase tracking-[0.18em] text-emerald-800">
          Discover good food
        </p>
        <h1 className="mt-3 max-w-2xl text-3xl font-bold tracking-tight text-slate-950 sm:text-5xl">
          Find your next favourite table.
        </h1>
        <p className="mt-4 max-w-2xl text-base leading-7 text-slate-600">
          Explore local restaurants and menus, with details from our food
          discovery dataset.
        </p>
      </section>

      <form
        className="grid gap-3 rounded-2xl bg-white p-4 shadow-sm ring-1 ring-slate-200 sm:grid-cols-2 lg:grid-cols-6"
        onSubmit={applyFilters}
      >
        <label className="text-sm font-medium lg:col-span-2">
          Search restaurants
          <input
            className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 font-normal"
            name="search"
            onChange={updateDraft}
            placeholder="Restaurant name"
            value={draft.search}
          />
        </label>
        <label className="text-sm font-medium">
          City
          <select
            className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 font-normal"
            name="city"
            onChange={updateDraft}
            value={draft.city}
          >
            <option value="">All cities</option>
            {cities.map((city) => <option key={city} value={city}>{city}</option>)}
          </select>
        </label>
        <label className="text-sm font-medium">
          Cuisine
          <select
            className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 font-normal"
            name="cuisine"
            onChange={updateDraft}
            value={draft.cuisine}
          >
            <option value="">All cuisines</option>
            {cuisines.map((cuisine) => <option key={cuisine} value={cuisine}>{cuisine}</option>)}
          </select>
        </label>
        <label className="text-sm font-medium">
          Minimum rating
          <select
            className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 font-normal"
            name="minRating"
            onChange={updateDraft}
            value={draft.minRating}
          >
            <option value="">Any rating</option>
            <option value="3.5">3.5+</option>
            <option value="4">4.0+</option>
            <option value="4.5">4.5+</option>
          </select>
        </label>
        <label className="text-sm font-medium">
          Sort by
          <select
            className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 font-normal"
            name="sortBy"
            onChange={updateDraft}
            value={draft.sortBy}
          >
            <option value="rating">Rating</option>
            <option value="name">Name</option>
          </select>
        </label>
        <button
          className="self-end rounded-lg bg-emerald-700 px-4 py-2 font-semibold text-white hover:bg-emerald-800 sm:col-span-2 lg:col-span-1"
          type="submit"
        >
          Find restaurants
        </button>
      </form>

      <section className="mt-8" aria-live="polite">
        {loading && (
          <p className="rounded-xl bg-white p-6 text-center text-slate-600">
            Finding restaurants…
          </p>
        )}
        {!loading && error && (
          <div className="rounded-xl bg-red-50 p-5 text-red-800" role="alert">
            {error}
          </div>
        )}
        {!loading && !error && result?.data?.length === 0 && (
          <p className="rounded-xl bg-white p-6 text-center text-slate-600">
            No restaurants match those filters. Try changing your search.
          </p>
        )}
        {!loading && !error && result?.data?.length > 0 && (
          <>
            <p className="mb-4 text-sm text-slate-600">
              {result.pagination.total} restaurant
              {result.pagination.total === 1 ? "" : "s"} found
            </p>
            <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
              {result.data.map((restaurant) => (
                <RestaurantCard key={restaurant.id} restaurant={restaurant} />
              ))}
            </div>
            <Pagination
              onPageChange={setPage}
              pagination={result.pagination}
            />
          </>
        )}
      </section>
    </div>
  );
}
