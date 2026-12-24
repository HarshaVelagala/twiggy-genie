import { useState } from "react";
import { Link } from "react-router-dom";
import { getFoodRecommendations } from "../services/aiApi.js";

export default function AIRecommendationsPage() {
  const [message, setMessage] = useState("");
  const [result, setResult] = useState(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  async function handleSubmit(event) {
    event.preventDefault();
    setError("");
    setResult(null);
    setLoading(true);
    try {
      setResult(await getFoodRecommendations(message));
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="mx-auto max-w-5xl pb-12">
      <section className="py-10 sm:py-14">
        <p className="text-sm font-semibold uppercase tracking-[0.18em] text-emerald-800">
          Personalised food discovery
        </p>
        <h1 className="mt-3 text-3xl font-bold tracking-tight text-slate-950 sm:text-5xl">
          What are you craving?
        </h1>
        <p className="mt-4 max-w-2xl leading-7 text-slate-600">
          Tell Twiggy Genie what sounds good. Recommendations are checked
          against your saved diet, allergens, and budget.
        </p>
      </section>

      <form
        className="rounded-2xl bg-white p-5 shadow-sm ring-1 ring-slate-200 sm:p-7"
        onSubmit={handleSubmit}
      >
        <label className="block text-sm font-semibold" htmlFor="food-request">
          Describe what you would like to eat
        </label>
        <textarea
          className="mt-2 min-h-32 w-full resize-y rounded-xl border border-slate-300 px-4 py-3 text-sm leading-6 outline-none focus:border-emerald-700 focus:ring-2 focus:ring-emerald-100"
          id="food-request"
          maxLength={2000}
          onChange={(event) => setMessage(event.target.value)}
          placeholder="For example: Find spicy chicken dishes under 400 rupees in Hyderabad without peanuts"
          required
          value={message}
        />
        <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
          <p className="text-xs text-slate-500">
            Saved dietary and allergen restrictions cannot be overridden.
          </p>
          <button
            className="rounded-lg bg-emerald-700 px-5 py-2.5 font-semibold text-white hover:bg-emerald-800 disabled:cursor-not-allowed disabled:opacity-60"
            disabled={loading || !message.trim()}
            type="submit"
          >
            {loading ? "Finding recommendations…" : "Get recommendations"}
          </button>
        </div>
      </form>

      <section className="mt-8" aria-live="polite">
        {loading && (
          <p className="rounded-xl bg-white p-6 text-center text-slate-600">
            Checking your preferences and finding open restaurants…
          </p>
        )}
        {!loading && error && (
          <p className="rounded-xl bg-red-50 p-5 text-red-800" role="alert">
            {error}
          </p>
        )}
        {!loading && result?.recommendations?.length === 0 && (
          <p className="rounded-xl bg-white p-6 text-center text-slate-600" role="status">
            {result.message || "No matching dishes were found. Try another request."}
          </p>
        )}
        {!loading && result?.recommendations?.length > 0 && (
          <>
            <h2 className="mb-4 text-xl font-semibold text-slate-900">
              Recommendations for you
            </h2>
            <div className="grid gap-5 md:grid-cols-2">
              {result.recommendations.map(({ dish, restaurant, explanation }) => (
                <article
                  className="rounded-2xl bg-white p-5 shadow-sm ring-1 ring-slate-200"
                  key={dish.id}
                >
                  <div className="flex items-start justify-between gap-4">
                    <div>
                      <h3 className="text-lg font-semibold text-slate-900">
                        {dish.name}
                      </h3>
                      <p className="mt-1 text-sm text-slate-600">
                        {restaurant.name} · {restaurant.cuisine} · {restaurant.city}
                      </p>
                    </div>
                    <span className="shrink-0 rounded-full bg-emerald-50 px-3 py-1 font-semibold text-emerald-900">
                      ₹{dish.price}
                    </span>
                  </div>
                  <div className="mt-4 flex flex-wrap gap-2 text-xs text-slate-600">
                    <span className="rounded-full bg-slate-100 px-2.5 py-1">
                      Dish ★ {dish.rating.toFixed(1)}
                    </span>
                    <span className="rounded-full bg-slate-100 px-2.5 py-1">
                      Restaurant ★ {restaurant.rating.toFixed(1)}
                    </span>
                    <span className="rounded-full bg-slate-100 px-2.5 py-1">
                      {dish.prep_minutes} min
                    </span>
                  </div>
                  <p className="mt-4 rounded-xl bg-emerald-50 p-3 text-sm leading-6 text-emerald-950">
                    {explanation}
                  </p>
                  <p className="mt-3 text-xs text-slate-500">
                    Allergens: {Array.isArray(dish.allergens)
                      ? dish.allergens.length
                        ? dish.allergens.join(", ")
                        : "none listed"
                      : "information unavailable"}
                  </p>
                  <div className="mt-4 flex flex-wrap gap-4 text-sm">
                    <Link
                      className="font-semibold text-emerald-800 hover:underline"
                      to={`/restaurants/${encodeURIComponent(restaurant.id)}`}
                    >
                      Restaurant details
                    </Link>
                    <Link
                      className="font-semibold text-emerald-800 hover:underline"
                      to={`/restaurants/${encodeURIComponent(restaurant.id)}/menu`}
                    >
                      View menu
                    </Link>
                  </div>
                </article>
              ))}
            </div>
          </>
        )}
      </section>
    </div>
  );
}
