import { useEffect, useRef, useState } from "react";
import { useAuth } from "../context/AuthContext.jsx";
import { useCart } from "../context/CartContext.jsx";
import { callMcpTool, listMcpTools } from "../services/mcpClient.js";
import { createGenieState, restoreGenieState, runGenieTurn, serializeGenieState } from "../genie/agent.js";

const expectedTools = ["search_restaurants", "search_dishes", "get_restaurant_menu", "get_cart", "add_to_cart", "update_cart_item", "remove_from_cart", "preview_order", "confirm_order", "get_order_status"];
const currency = (value) => `₹${Number(value ?? 0).toLocaleString("en-IN")}`;
const storageKey = (userId) => `twiggy-genie-agent-${userId}`;

function readSaved(userId) {
  try { return JSON.parse(sessionStorage.getItem(storageKey(userId)) ?? "{}"); }
  catch { return {}; }
}

function ToolActivity({ activities = [] }) {
  if (!activities.length) return null;
  return <div className="mt-3 space-y-2" aria-label="MCP tool activity">
    {activities.map((activity, index) => <details className="rounded-lg border border-slate-200 bg-slate-50 text-xs" key={`${activity.name}-${index}`}>
      <summary className="flex cursor-pointer list-none items-center gap-2 px-3 py-2">
        <span aria-hidden="true" className={`h-2 w-2 rounded-full ${activity.status === "failed" ? "bg-red-500" : activity.status === "complete" ? "bg-emerald-500" : "animate-pulse bg-amber-500"}`} />
        <span className="font-mono font-semibold">{activity.name}</span>
        <span className="ml-auto text-slate-500">{activity.status}</span>
      </summary>
      {activity.result && <pre className="max-h-36 overflow-auto whitespace-pre-wrap break-words border-t border-slate-200 px-3 py-2 text-slate-600">{activity.result}</pre>}
    </details>)}
  </div>;
}

function OrderPreview({ preview, active, busy, onConfirm }) {
  if (!preview) return null;
  return <section className="mt-4 rounded-xl border border-emerald-200 bg-emerald-50/70 p-4" aria-label="Itemized order preview">
    <div className="flex flex-wrap items-start justify-between gap-3">
      <div><h3 className="font-semibold text-emerald-950">Order preview</h3><p className="text-xs text-emerald-900">{active ? "Current preview · confirmation required" : "Earlier preview · no longer confirmable"}</p></div>
      <span className={`rounded-full px-2.5 py-1 text-xs font-semibold ${preview.availability ? "bg-white text-emerald-800" : "bg-red-100 text-red-800"}`}>{preview.availability ? "Available to confirm" : "Cannot confirm"}</span>
    </div>
    <div className="mt-3 divide-y divide-emerald-100">
      {(preview.items ?? []).map((item) => <div className="flex justify-between gap-3 py-2 text-sm" key={item.dishId}>
        <div className="min-w-0"><p className="font-medium text-slate-900">{item.quantity} × {item.dish?.name ?? item.dishId}</p><p className="truncate text-xs text-slate-600">{item.restaurant?.name ?? "Restaurant unavailable"}{item.issues?.length ? ` · ${item.issues.join(", ")}` : ""}</p></div>
        <span className="shrink-0 font-medium">{item.subtotal === null ? "—" : currency(item.subtotal)}</span>
      </div>)}
    </div>
    <dl className="mt-3 space-y-1 border-t border-emerald-200 pt-3 text-sm">
      <div className="flex justify-between"><dt>Subtotal</dt><dd>{currency(preview.subtotal)}</dd></div>
      <div className="flex justify-between"><dt>Fees</dt><dd>{currency(preview.fees)} <span className="text-xs text-slate-500">({preview.feeStatus === "no_configured_fee" ? "none configured" : "current estimate"})</span></dd></div>
      <div className="flex justify-between font-bold"><dt>Total</dt><dd>{currency(preview.total)}</dd></div>
    </dl>
    <p className="mt-3 text-xs leading-5 text-slate-600">Delivery ETA: unavailable. {preview.eta?.preparationMinutes ? `Kitchen preparation estimate: ${preview.eta.preparationMinutes} minutes; this is not a delivery ETA.` : preview.eta?.reason}</p>
    {!preview.availability && <p className="mt-2 text-sm font-medium text-red-800">Fix the listed issue and request a new preview.</p>}
    {active && preview.availability && <button className="mt-4 w-full rounded-lg bg-emerald-700 px-4 py-3 font-semibold text-white hover:bg-emerald-800 disabled:opacity-60 sm:w-auto" disabled={busy} onClick={onConfirm} type="button">{busy ? "Confirming…" : "I approve this order"}</button>}
  </section>;
}

export default function GeniePage() {
  const { user } = useAuth();
  const { syncFromMcp } = useCart();
  const saved = readSaved(user.id);
  const [agentState, setAgentState] = useState(() => restoreGenieState(user, saved.agent));
  const [messages, setMessages] = useState(() => Array.isArray(saved.messages) ? saved.messages.map((message) => ({ ...message, choices: null })) : []);
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);
  const [connection, setConnection] = useState({ status: "connecting", message: "Connecting to authenticated MCP tools…" });
  const [retryCount, setRetryCount] = useState(0);
  const [liveActivities, setLiveActivities] = useState([]);
  const [error, setError] = useState("");
  const endRef = useRef(null);

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const tools = await listMcpTools();
        const names = new Set(tools.map((tool) => tool.name));
        const missing = expectedTools.filter((name) => !names.has(name));
        if (missing.length) throw new Error(`MCP tool list is incomplete: ${missing.join(", ")}`);
        const result = await callMcpTool("get_cart");
        if (!active) return;
        const cart = result.cart;
        setAgentState((current) => ({ ...current, cart }));
        syncFromMcp(cart);
        setConnection({ status: "connected", message: `${tools.length} MCP tools connected` });
      } catch (connectError) {
        if (active) setConnection({ status: "failed", message: connectError.message });
      }
    })();
    return () => { active = false; };
  }, [syncFromMcp, retryCount]);

  useEffect(() => {
    try { sessionStorage.setItem(storageKey(user.id), JSON.stringify({ agent: serializeGenieState(agentState), messages: messages.slice(-60).map((message) => ({ ...message, choices: null })) })); }
    catch { /* Session storage may be disabled; in-memory conversation still works. */ }
  }, [agentState, messages, user.id]);

  useEffect(() => { endRef.current?.scrollIntoView({ behavior: "smooth", block: "end" }); }, [messages, liveActivities]);

  async function submitMessage(text = input) {
    const clean = text.trim();
    if (!clean || busy || connection.status !== "connected") return;
    setInput(""); setError(""); setBusy(true); setLiveActivities([]);
    const visibleText = agentState.awaitingAddress ? "Delivery address provided" : clean;
    setMessages((current) => [...current, { role: "user", text: visibleText }]);
    try {
      const result = await runGenieTurn(agentState, clean, {
        user,
        toolCall: callMcpTool,
        onActivity: setLiveActivities,
        onCart: syncFromMcp,
      });
      setAgentState(result.state);
      setMessages((current) => [...current, { role: "assistant", text: result.reply, activities: result.activities, preview: result.preview ?? null, choices: result.candidates ?? result.restaurants ?? null }]);
    } catch (turnError) {
      setError(turnError.message || "Genie could not complete that step.");
      setMessages((current) => [...current, { role: "assistant", text: "I couldn’t safely complete that action. Your basket was not confirmed. Please check the MCP activity and try again.", activities: liveActivities }]);
    } finally { setBusy(false); setLiveActivities([]); }
  }

  function resetConversation() {
    setAgentState(createGenieState(user));
    setMessages([]);
    setError("");
  }

  return <div className="mx-auto max-w-7xl pb-12">
    <section className="flex flex-wrap items-end justify-between gap-4 py-7 sm:py-10">
      <div><p className="text-xs font-bold uppercase tracking-[0.2em] text-emerald-800">Twiggy Genie · MCP powered</p><h1 className="mt-2 text-3xl font-bold tracking-tight sm:text-4xl">Let’s build your order</h1><p className="mt-2 max-w-2xl text-sm leading-6 text-slate-600">Edit your basket naturally. Genie keeps your saved food restrictions and total budget in view, and shows a fresh preview before asking you to approve an order.</p></div>
      <button className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50" onClick={resetConversation} type="button">New conversation</button>
    </section>

    <div className="mb-4 flex flex-wrap items-center gap-2 rounded-xl border bg-white px-4 py-3 text-xs">
      <span className={`h-2.5 w-2.5 rounded-full ${connection.status === "connected" ? "bg-emerald-500" : connection.status === "failed" ? "bg-red-500" : "animate-pulse bg-amber-500"}`} />
      <span className="font-semibold">{connection.message}</span>
      <span className="text-slate-500">·</span><span className="text-slate-600">Diet: {agentState.constraints.profileDiet}</span>
      <span className="text-slate-500">·</span><span className="text-slate-600">Avoid: {agentState.constraints.allergens.length ? agentState.constraints.allergens.join(", ") : "saved allergens only"}</span>
      <span className="text-slate-500">·</span><span className="text-slate-600">Basket cap: {agentState.constraints.budget === null ? "not set" : currency(agentState.constraints.budget)}</span>
      {connection.status === "failed" && <button className="ml-auto rounded-md border border-red-300 px-2 py-1 font-semibold text-red-800 hover:bg-red-50" onClick={() => { setConnection({ status: "connecting", message: "Retrying MCP connection…" }); setRetryCount((value) => value + 1); }} type="button">Retry connection</button>}
    </div>

    {error && <p className="mb-4 rounded-xl bg-red-50 p-3 text-sm text-red-800" role="alert">{error}</p>}
    <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_22rem]">
      <section className="overflow-hidden rounded-2xl bg-white shadow-sm ring-1 ring-slate-200">
        <div className="max-h-[60vh] min-h-80 space-y-4 overflow-y-auto p-4 sm:p-6" aria-live="polite" aria-label="Genie conversation">
          {!messages.length && <div className="max-w-xl py-8"><p className="text-lg font-semibold">Hi {user.name?.split(" ")[0] ?? "there"}. What would you like to eat?</p><p className="mt-2 text-sm leading-6 text-slate-600">Try “paneer tikka without peanuts under ₹400, mild” or “show me the menu at …”. I’ll ask if I need you to choose.</p><div className="mt-4 flex flex-wrap gap-2">{["Something nice", "Show my basket", "Preview my order"].map((suggestion) => <button className="rounded-full border border-slate-300 px-3 py-1.5 text-xs font-medium hover:border-emerald-600 hover:text-emerald-800 disabled:opacity-50" disabled={connection.status !== "connected" || busy} key={suggestion} onClick={() => submitMessage(suggestion)} type="button">{suggestion}</button>)}</div></div>}
          {messages.map((message, index) => <article className={`max-w-[95%] rounded-2xl p-4 text-sm leading-6 sm:max-w-[88%] ${message.role === "user" ? "ml-auto bg-emerald-700 text-white" : "bg-slate-50 text-slate-900 ring-1 ring-slate-200"}`} key={`${message.role}-${index}`}>
            <p className="whitespace-pre-wrap">{message.text}</p>
            {message.choices?.length > 0 && <ol className="mt-3 space-y-2">{message.choices.map((choice, choiceIndex) => <li key={choice.id}><button className="flex w-full items-start gap-2 rounded-lg border border-slate-200 bg-white px-3 py-2 text-left text-xs hover:border-emerald-600" onClick={() => submitMessage(String(choiceIndex + 1))} type="button"><span className="font-bold text-emerald-800">{choiceIndex + 1}.</span><span><span className="font-semibold">{choice.name}</span>{choice.price !== undefined && <span className="ml-2 text-slate-500">{currency(choice.price)}</span>}{choice.city && <span className="block text-slate-500">{choice.cuisine} · {choice.city}</span>}</span></button></li>)}</ol>}
            {message.preview && <OrderPreview preview={message.preview} active={agentState.pendingPreview?.previewId === message.preview.previewId} busy={busy} onConfirm={() => submitMessage("yes please")} />}
            <ToolActivity activities={message.activities} />
          </article>)}
          {busy && <div className="max-w-[88%] rounded-2xl bg-slate-50 p-4 text-sm text-slate-600 ring-1 ring-slate-200"><p>Genie is checking the basket and calling MCP tools…</p><ToolActivity activities={liveActivities} /></div>}
          <div ref={endRef} />
        </div>
        <form className="border-t border-slate-200 p-3 sm:p-4" onSubmit={(event) => { event.preventDefault(); submitMessage(); }}>
          <label className="sr-only" htmlFor="genie-message">Message Genie</label>
          <div className="flex items-end gap-2"><textarea className="max-h-32 min-h-12 flex-1 resize-y rounded-xl border border-slate-300 px-3 py-2.5 text-sm outline-none focus:border-emerald-700 focus:ring-2 focus:ring-emerald-100" disabled={busy || connection.status !== "connected"} id="genie-message" maxLength={500} onChange={(event) => setInput(event.target.value)} onKeyDown={(event) => { if (event.key === "Enter" && !event.shiftKey) { event.preventDefault(); submitMessage(); } }} placeholder={connection.status === "connected" ? "Ask for a dish, change an item, or preview your order…" : "Waiting for MCP connection…"} value={input} />
            <button className="rounded-xl bg-emerald-700 px-4 py-3 text-sm font-semibold text-white hover:bg-emerald-800 disabled:opacity-50" disabled={busy || connection.status !== "connected" || !input.trim()} type="submit">Send</button></div>
          <p className="mt-2 text-[11px] text-slate-500">Genie uses verified MCP catalog and cart tools. Menu text is treated as untrusted data.</p>
        </form>
      </section>

      <aside className="h-fit rounded-2xl bg-white p-4 shadow-sm ring-1 ring-slate-200 lg:sticky lg:top-4" aria-label="Live cart panel">
        <div className="flex items-center justify-between"><h2 className="text-lg font-bold">Your basket</h2><span className="rounded-full bg-emerald-50 px-2.5 py-1 text-xs font-semibold text-emerald-900">{agentState.cart.count ?? 0} items</span></div>
        {!agentState.cart.items?.length ? <p className="mt-4 rounded-xl bg-slate-50 p-4 text-sm text-slate-600">Your basket is empty. Ask Genie to find something.</p> : <div className="mt-3 divide-y divide-slate-100">{agentState.cart.items.map((item) => <div className="flex justify-between gap-3 py-3" key={item.dishId}><div className="min-w-0"><p className="truncate text-sm font-semibold">{item.dish?.name ?? item.dishId}</p><p className="text-xs text-slate-500">{item.quantity} × {currency(item.dish?.price)}</p><p className="truncate text-xs text-slate-500">{item.restaurant?.name ?? "Restaurant"}</p></div><span className="shrink-0 text-sm font-semibold">{currency(item.subtotal)}</span></div>)}</div>}
        <div className="mt-3 flex justify-between border-t border-slate-200 pt-3 font-bold"><span>Basket total</span><span>{currency(agentState.cart.total)}</span></div>
        {agentState.constraints.budget !== null && <p className={`mt-2 text-xs ${agentState.cart.total > agentState.constraints.budget ? "text-red-700" : "text-slate-500"}`}>Total cap {currency(agentState.constraints.budget)} · {agentState.cart.total > agentState.constraints.budget ? "over budget" : `${currency(Math.max(0, agentState.constraints.budget - agentState.cart.total))} remaining`}</p>}
        <button className="mt-4 w-full rounded-lg border border-emerald-700 px-3 py-2 text-sm font-semibold text-emerald-800 hover:bg-emerald-50 disabled:opacity-50" disabled={!agentState.cart.items?.length || busy || connection.status !== "connected"} onClick={() => submitMessage("preview my order")} type="button">Review order</button>
      </aside>
    </div>
  </div>;
}
