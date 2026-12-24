import { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import DishCard from "../components/restaurants/DishCard.jsx";
import Pagination from "../components/restaurants/Pagination.jsx";
import { getRestaurant, getRestaurantMenu } from "../services/discoveryApi.js";

const allergens = [
  "dairy",
  "egg",
  "gluten",
  "peanut",
  "shellfish",
  "soy",
  "tree_nut",
];

export default function RestaurantMenuPage() {
  const { restaurantId } = useParams();
  const [restaurant, setRestaurant] = useState(null);
  const [restaurantLoadedId, setRestaurantLoadedId] = useState("");
  const [draft, setDraft] = useState({
    search: "",
    vegetarian: "",
    minPrice: "",
    maxPrice: "",
  });
  const [filters, setFilters] = useState({});
  const [page, setPage] = useState(1);
  const [menu, setMenu] = useState(null);
  const [loadedKey, setLoadedKey] = useState("");
  const [restaurantError, setRestaurantError] = useState("");
  const [menuError, setMenuError] = useState("");

  const query = new URLSearchParams({ ...filters, page, limit: 12 }).toString();
  const menuKey = `${restaurantId}?${query}`;
  const restaurantLoading = restaurantLoadedId !== restaurantId;
  const menuLoading = loadedKey !== menuKey;

  useEffect(() => {
    let active = true;
    getRestaurant(restaurantId)
      .then(({ restaurant: details }) => {
        if (active) {
          setRestaurant(details);
          setRestaurantError("");
          setRestaurantLoadedId(restaurantId);
        }
      })
      .catch((requestError) => {
        if (active) {
          setRestaurantError(requestError.message);
          setRestaurantLoadedId(restaurantId);
        }
      });
    return () => {
      active = false;
    };
  }, [restaurantId]);

  useEffect(() => {
    let active = true;
    getRestaurantMenu(
      restaurantId,
      Object.fromEntries(new URLSearchParams(query)),
    )
      .then((result) => {
        if (active) {
          setMenu(result);
          setMenuError("");
          setLoadedKey(menuKey);
        }
      })
      .catch((requestError) => {
        if (active) {
          setMenuError(requestError.message);
          setLoadedKey(menuKey);
        }
      });
    return () => {
      active = false;
    };
  }, [restaurantId, query, menuKey]);

  function updateDraft(event) {
    const { name, value } = event.target;
    setDraft((current) => ({ ...current, [name]: value }));
  }

  function applyFilters(event) {
    event.preventDefault();
    const formData = new FormData(event.currentTarget);
    const nextFilters = Object.fromEntries(
      Object.entries(draft).filter(([, value]) => value !== ""),
    );
    nextFilters.allergens = formData.getAll("allergens");
    if (nextFilters.allergens.length === 0) {
      delete nextFilters.allergens;
    }
    setFilters(nextFilters);
    setPage(1);
  }

  const loading = restaurantLoading || menuLoading;
  const error = restaurantError || menuError;

  if (!loading && error) {
    return (
      <p className="mx-auto my-12 max-w-5xl rounded-xl bg-red-50 p-5 text-red-800" role="alert">
        {error}
      </p>
    );
  }
  if (loading) {
    return <p className="mx-auto my-12 max-w-5xl text-center text-slate-600">Loading menu…</p>;
  }
  if (!restaurant) {
    return <p className="mx-auto my-12 max-w-5xl rounded-xl bg-white p-5 text-slate-600">Restaurant not found.</p>;
  }

  return (
    <div className="mx-auto max-w-6xl pb-12">
      <section className="py-8">
        <Link className="text-sm font-medium text-emerald-800 hover:underline" to={`/restaurants/${encodeURIComponent(restaurantId)}`}>
          ← Restaurant details
        </Link>
        <p className="mt-5 text-sm font-medium text-emerald-800">
          {restaurant.cuisine} · {restaurant.city}
        </p>
        <h1 className="mt-1 text-3xl font-bold tracking-tight">
          {restaurant.name} menu
        </h1>
      </section>

      <form
        className="grid gap-4 rounded-2xl bg-white p-5 shadow-sm ring-1 ring-slate-200 sm:grid-cols-2 lg:grid-cols-6"
        onSubmit={applyFilters}
      >
        <label className="text-sm font-medium lg:col-span-2">
          Search dishes
          <input className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 font-normal" name="search" onChange={updateDraft} placeholder="Dish name" value={draft.search} />
        </label>
        <label className="text-sm font-medium">
          Diet
          <select className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 font-normal" name="vegetarian" onChange={updateDraft} value={draft.vegetarian}>
            <option value="">All dishes</option>
            <option value="true">Vegetarian</option>
            <option value="false">Non-vegetarian (egg or meat)</option>
          </select>
        </label>
        <label className="text-sm font-medium">
          Minimum price
          <input className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 font-normal" min="0" name="minPrice" onChange={updateDraft} type="number" value={draft.minPrice} />
        </label>
        <label className="text-sm font-medium">
          Maximum price
          <input className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 font-normal" min="0" name="maxPrice" onChange={updateDraft} type="number" value={draft.maxPrice} />
        </label>
        <button className="self-end rounded-lg bg-emerald-700 px-4 py-2 font-semibold text-white hover:bg-emerald-800" type="submit">
          Apply filters
        </button>
        <fieldset className="sm:col-span-2 lg:col-span-6">
          <legend className="text-sm font-medium">Exclude dishes containing</legend>
          <div className="mt-2 flex flex-wrap gap-x-5 gap-y-2">
            {allergens.map((allergen) => (
              <label className="flex items-center gap-2 text-sm text-slate-600" key={allergen}>
                <input className="accent-emerald-700" name="allergens" type="checkbox" value={allergen} />
                {allergen.replace("_", " ")}
              </label>
            ))}
          </div>
          <p className="mt-2 text-xs text-slate-500">
            Dishes with missing allergen lists are never included when excluding allergens.
          </p>
        </fieldset>
      </form>

      <section className="mt-8" aria-live="polite">
        {menuLoading && (
          <p className="rounded-xl bg-white p-6 text-center text-slate-600">Loading dishes…</p>
        )}
        {!menuLoading && menuError && (
          <p className="rounded-xl bg-red-50 p-5 text-red-800" role="alert">{menuError}</p>
        )}
        {!menuLoading && !menuError && menu?.data?.length === 0 && (
          <p className="rounded-xl bg-white p-6 text-center text-slate-600">
            No dishes match those filters.
          </p>
        )}
        {!menuLoading && !menuError && menu?.data?.length > 0 && (
          <>
            <p className="mb-4 text-sm text-slate-600">
              {menu.pagination.total} dish{menu.pagination.total === 1 ? "" : "es"}
            </p>
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {menu.data.map((dish) => <DishCard dish={dish} key={dish.id} />)}
            </div>
            <Pagination onPageChange={setPage} pagination={menu.pagination} />
          </>
        )}
      </section>
    </div>
  );
}
