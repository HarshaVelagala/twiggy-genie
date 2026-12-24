const allowedMethods = new Set(["initialize", "notifications/initialized", "tools/list", "tools/call", "ping"]);

export async function forwardMcpRequest(request, response) {
  const message = request.body;
  if (!message || typeof message !== "object" || Array.isArray(message) || message.jsonrpc !== "2.0" || !allowedMethods.has(message.method)) {
    return response.status(400).json({ error: "Unsupported MCP request" });
  }
  const target = process.env.MCP_SERVER_URL;
  if (!target) return response.status(503).json({ error: "Genie tools are not configured" });
  let targetUrl;
  try { targetUrl = new URL(target); } catch { return response.status(503).json({ error: "Genie tools are not configured" }); }
  if (!["http:", "https:"].includes(targetUrl.protocol) || targetUrl.pathname !== "/mcp" || targetUrl.search || targetUrl.hash || targetUrl.username || targetUrl.password) {
    return response.status(503).json({ error: "Genie tools are not configured" });
  }
  try {
    const upstream = await fetch(targetUrl, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${request.authToken}`,
        Accept: "application/json, text/event-stream",
        "Content-Type": "application/json",
        ...(request.get("MCP-Protocol-Version") ? { "MCP-Protocol-Version": request.get("MCP-Protocol-Version") } : {}),
      },
      body: JSON.stringify(message),
      signal: AbortSignal.timeout(30_000),
    });
    const contentType = upstream.headers.get("content-type");
    response.status(upstream.status);
    if (contentType) response.set("Content-Type", contentType);
    if (upstream.status === 204 || upstream.status === 202) return response.end();
    const body = await upstream.arrayBuffer();
    return response.send(Buffer.from(body));
  } catch {
    return response.status(503).json({ error: "Genie tools are temporarily unavailable" });
  }
}
