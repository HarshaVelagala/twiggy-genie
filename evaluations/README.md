# Competition-style evaluations

Run the complete deterministic scenario suite from the repository root:

```powershell
npm run evaluate
```

The runner invokes the current frontend Genie intent/state handler with deterministic mock MCP tools and catalog fixtures. It checks agent behavior and a mocked commerce contract; it does not connect to Atlas, call a live MCP service, create real orders, or represent live production verification. Reports are written to `evaluations/reports/latest.json` and `evaluations/reports/latest.md`. A failing scenario makes the command exit nonzero.

These competition-style evaluations are distinct from workspace unit tests. Backend, MCP, and frontend test suites provide unit/integration coverage; the evaluation fixtures exercise multi-turn user-facing ordering scenarios reproducibly. Scenario 15 uses an in-memory mock for idempotency, ownership, and status transitions, so those claims must also be checked against backend tests and code inspection.

The 15 scenarios cover dietary/allergen restrictions, ambiguity, full basket budgets, untrusted catalog text, quantity extraction and edits, restaurant availability changes, explicit preview approval, and mocked idempotency/ownership/status rules. Fixtures are defined in `run.js`; no environment values or production data are read.
