# Twiggy Genie

**Order Food from Any AI Assistant, over MCP.**

Twiggy Genie is a full-stack food discovery and ordering platform built for India AI Open Round 2. It combines a React storefront, an Express and MongoDB commerce backend, Gemini-powered recommendation support, and an authenticated Model Context Protocol (MCP) server so AI assistants can safely search restaurants, manage carts, preview orders, and place confirmed orders.

Live frontend: https://twiggy-genie-web-iota.vercel.app  
Live backend: https://twiggy-genie-blush.vercel.app  
GitHub: https://github.com/HarshaVelagala/twiggy-genie

## Table of Contents

- [Project Overview](#project-overview)
- [Problem Statement](#problem-statement)
- [Solution](#solution)
- [Key Features](#key-features)
- [Application Screenshots](#application-screenshots)
- [System Architecture](#system-architecture)
- [Project Structure](#project-structure)
- [Technology Stack](#technology-stack)
- [Backend Architecture](#backend-architecture)
- [MCP Architecture](#mcp-architecture)
- [Genie Workflow](#genie-workflow)
- [Database Design](#database-design)
- [Authentication and Security](#authentication-and-security)
- [Food Safety and Guardrails](#food-safety-and-guardrails)
- [Installation and Setup](#installation-and-setup)
- [Environment Variables](#environment-variables)
- [Running the Project](#running-the-project)
- [Testing and Evaluation](#testing-and-evaluation)
- [Deployment](#deployment)
- [Limitations](#limitations)
- [Future Improvements](#future-improvements)
- [Contributing](#contributing)
- [License](#license)
- [Acknowledgements](#acknowledgements)

## Project Overview

Twiggy Genie is a food discovery and ordering application designed for AI-assisted commerce. Customers can browse restaurants and dishes, receive recommendations, manage carts, and complete checkout through a web interface or through MCP tools exposed to AI assistants.

The MCP layer is a core part of the product. It exposes typed, authenticated tools over Streamable HTTP and forwards verified user identity to the backend. Orders cannot be placed from a preview alone; the user must explicitly approve a fresh, validated checkout preview.

## Problem Statement

Food ordering across AI assistants is difficult because recommendations must respect dietary restrictions, allergens, spice preferences, city, cuisine, budget, restaurant availability, and explicit user confirmation. Unsafe or incomplete implementations can expose users to allergens, exceed budgets, or place orders without clear approval.

Twiggy Genie addresses this by combining personalized discovery with server-side commerce validation and a strict preview-before-confirmation checkout flow.

## Solution

Twiggy Genie separates concerns across three layers:

- A React frontend for discovery, cart, orders, profile, recommendations, and the Genie interface.
- An Express backend that owns authentication, catalog data, carts, orders, validation, and checkout transactions.
- An MCP server that exposes authenticated tools to AI assistants and calls backend APIs with the user's verified JWT.

The backend remains the source of truth for pricing, availability, restrictions, and order creation. MCP previews are validated again inside the checkout transaction before any order is inserted.

## Key Features

- Restaurant and dish discovery with filters.
- Natural-language dish search through MCP tools.
- Gemini-backed recommendations with database-derived candidate filtering.
- Secure registration, login, logout, and profile management.
- Dietary preference and allergen profile support.
- Budget-aware search and checkout.
- Authenticated MCP tools over Streamable HTTP.
- Cart management.
- Read-only order preview with fingerprint.
- Explicit order confirmation before placement.
- Order status and history.
- Admin routes for catalog and order management.

## Customer and Admin Access

### Customer Access

Open the deployed frontend: https://twiggy-genie-web-iota.vercel.app

1. Register a new customer account or sign in.
2. Browse restaurants and dishes.
3. Manage the cart.
4. Use the Genie AI food discovery and ordering interface.
5. Preview and explicitly confirm orders.

### Admin Portal Access

Admin routes are protected by the dmin role. Ordinary customer accounts cannot access them.

- Admin portal path: /admin
- Full deployed admin URL: https://twiggy-genie-web-iota.vercel.app/admin
- Admin navigation appears only for accounts with 
ole: "admin".
- Admin capabilities include restaurant, dish, and order management.

Admin accounts are provisioned through the documented operator-only bootstrap process using ADMIN_BOOTSTRAP_EMAIL and 
pm run admin:promote. No public admin registration endpoint exists.

Evaluator note: If demo admin access is needed, contact the repository owner privately. No admin credentials are published in this repository.
### Temporary Evaluator Admin Access

For evaluation purposes, temporary administrator access is available until **January 11, 2027**.

- **Admin Portal:** https://twiggy-genie-web-iota.vercel.app/admin
- **Access Type:** Administrator
- **Username / Email:** [Your admin email]
- **Password:** [Share securely with authorized evaluators]

**Important:**
- These credentials are provided exclusively for project evaluation.
- Access expires on January 11, 2027.
- Please do not share these credentials publicly.
- Normal customer accounts do not have administrator privileges.

## Application Screenshots

Place screenshots in a `docs/screenshots/` directory using the suggested filenames below.

![Home and Discovery](docs/screenshots/home-discovery.png)  
![Restaurant Listing](docs/screenshots/restaurant-listing.png)  
![Restaurant Menu](docs/screenshots/restaurant-menu.png)  
![Login and Registration](docs/screenshots/login-registration.png)  
![User Profile](docs/screenshots/user-profile.png)  
![Genie Chat Interface](docs/screenshots/genie-chat.png)  
![MCP Tool Activity](docs/screenshots/mcp-tool-activity.png)  
![Cart and Order Preview](docs/screenshots/cart-order-preview.png)  
![Admin Dashboard](docs/screenshots/admin-dashboard.png)

## System Architecture

```mermaid
flowchart LR
  U[User] --> F[React Frontend]
  U --> AI[AI Assistant]
  AI --> MCP[MCP Streamable HTTP Server]
  F --> G[Authenticated Genie Gateway /api/genie/mcp]
  G --> MCP
  MCP --> A[Express Backend API]
  F --> A
  A --> DB[(MongoDB Atlas)]
  A --> GM[Gemini Recommendation Service]
```

## Project Structure

```text
twiggy-genie/
├── backend/
│   ├── src/
│   │   ├── app.js
│   │   ├── server.js
│   │   ├── config/
│   │   ├── controllers/
│   │   ├── middleware/
│   │   ├── models/
│   │   ├── routes/
│   │   ├── services/
│   │   └── validators/
│   ├── tests/
│   ├── scripts/
│   └── package.json
├── frontend/
│   ├── src/
│   │   ├── pages/
│   │   ├── components/
│   │   ├── context/
│   │   ├── services/
│   │   └── genie/
│   ├── tests/
│   └── package.json
├── mcp-server/
│   ├── src/
│   │   ├── index.js
│   │   ├── server.js
│   │   ├── tools.js
│   │   ├── api.js
│   │   └── dishSearch.js
│   ├── tests/
│   └── package.json
├── dataset/
├── evaluations/
├── docs/
├── package.json
├── README.md
└── render.yaml
```

## Technology Stack

### Frontend
- React
- Vite
- Tailwind CSS
- React Router

### Backend
- Node.js
- Express
- Mongoose
- JWT
- bcryptjs

### Database
- MongoDB Atlas

### AI Integration
- Google Gemini via `@google/genai`

### MCP
- Official MCP SDK
- Streamable HTTP transport
- Zod schemas

### Testing
- Vitest
- Supertest

### Deployment
- Vercel
- Render Blueprint

## Backend Architecture

The backend owns all commerce and security-critical logic. Routes are mounted under `/api`, with authentication middleware protecting customer and admin routes.

### API Endpoint Reference

| Method | Route | Purpose |
|---|---|---|
| POST | `/api/auth/register` | Register customer |
| POST | `/api/auth/login` | Login |
| GET | `/api/auth/me` | Restore session |
| POST | `/api/auth/logout` | Logout |
| GET/PUT | `/api/users/profile` | Profile management |
| GET | `/api/restaurants` | List restaurants |
| GET | `/api/restaurants/:id` | Restaurant details |
| GET | `/api/restaurants/:id/menu` | Restaurant menu |
| GET | `/api/dishes` | List dishes |
| GET | `/api/dishes/:id` | Dish details |
| POST | `/api/ai/recommend` | AI recommendations |
| GET/POST/PATCH/DELETE | `/api/cart` | Cart operations |
| POST | `/api/orders/preview` | Checkout preview |
| POST | `/api/orders` | Place confirmed order |
| GET | `/api/orders` | List orders |
| GET | `/api/orders/:orderId` | Order details |
| `/api/admin/*` | Admin routes | Catalog and order management |

## MCP Architecture

The MCP server uses the official SDK's stateless Streamable HTTP transport. Each request requires a Bearer JWT. The server validates the token against `/api/auth/me`, registers tools for that user, and calls backend APIs with the same token.

### MCP Tools

| Tool | Purpose |
|---|---|
| `search_restaurants` | Search restaurants by filters |
| `search_dishes` | Search dishes with dietary/allergy/budget restrictions |
| `get_restaurant_menu` | Fetch a filtered restaurant menu |
| `get_cart` | Read the authenticated cart |
| `add_to_cart` | Add a dish to cart |
| `update_cart_item` | Update cart item quantity |
| `remove_from_cart` | Remove a cart item |
| `preview_order` | Generate a read-only checkout preview |
| `confirm_order` | Place an order only with `confirmed: true` |
| `get_order_status` | Read an owned order |

OAuth onboarding for third-party MCP clients is not implemented.

## Genie Workflow

```mermaid
sequenceDiagram
  participant User
  participant Genie
  participant MCP
  participant Backend
  User->>Genie: Natural language request
  Genie->>MCP: search_dishes / cart tools
  MCP->>Backend: Authenticated API calls
  Backend-->>MCP: Results
  MCP-->>Genie: Tool results
  Genie->>MCP: preview_order
  MCP->>Backend: Preview request
  Backend-->>MCP: Fingerprinted preview
  User->>Genie: Explicit confirmation
  Genie->>MCP: confirm_order
  MCP->>Backend: Checkout with fingerprint
  Backend-->>Genie: Orders created
```

Restrictions such as diet, allergens, spice preference, city, and budget are preserved across turns and rechecked by the backend during preview and checkout.

## Database Design

Primary models include:

- `User`: identity, role, supported diet, allergens, default budget.
- `Restaurant`: catalog identity, city, cuisine, rating, open status.
- `Dish`: restaurant reference, price, veg type, allergens, spice level, preparation time.
- `Cart`: user-owned cart items.
- `Order`: checkout result, restaurant grouping, items, totals, payment details.

## Authentication and Security

- JWT authentication with Bearer and HTTP-only cookie support.
- CSRF double-submit validation for cookie-authenticated writes.
- Trusted origin validation.
- Password hashing with bcryptjs.
- Admin authorization checked against MongoDB on each request.
- MCP Bearer token validation against `/api/auth/me`.
- User isolation on carts and orders.
- Server-side price recalculation during checkout.
- MongoDB transactions for checkout.
- Idempotency via `Idempotency-Key`.
- Preview fingerprint validation before order placement.
- Explicit confirmation requirement.
- Rate limiting for API, auth, and AI routes.

## Food Safety and Guardrails

- Dietary restrictions are enforced server-side.
- Allergens are checked against user and request-level exclusions.
- Missing or unverified allergen data fails closed.
- Vegan requests are withheld because the dataset lacks verified vegan fields.
- Budget limits are enforced.
- Restaurant open status is checked.
- Restaurant and dish text is treated as untrusted catalog content.
- Prompt injection resistance relies on typed tools and backend validation.

## Installation and Setup

### Prerequisites
- Node.js 20.19.0 or newer
- npm 9 or newer
- MongoDB Atlas or another MongoDB deployment supporting transactions

### Install

```sh
npm install
```

### Configure

Copy `.env.example` files to `.env` in `backend/`, `frontend/`, and `mcp-server/`, then fill in local values.

### Start development

```sh
npm run dev
```

Backend defaults to port `3000`; Vite defaults to `5173`.

## Environment Variables

### Backend

| Variable | Required | Purpose |
|---|---:|---|
| `MONGODB_URI` | Yes | MongoDB connection |
| `JWT_SECRET` | Yes | JWT signing |
| `CORS_ORIGINS` | Production | Trusted browser origins |
| `PORT` | No | HTTP port |
| `TRUST_PROXY_HOPS` | No | Reverse proxy hop count |
| `GEMINI_API_KEY` | No | Recommendations |
| `MCP_SERVER_URL` | Combined mode | MCP endpoint |
| `BACKEND_API_URL` | Production | Backend origin |

### Frontend

| Variable | Required | Purpose |
|---|---:|---|
| `VITE_API_BASE_URL` | No | Backend origin |

### Standalone MCP

| Variable | Required | Purpose |
|---|---:|---|
| `BACKEND_API_URL` | Yes | Backend origin |
| `PORT` | No | MCP port |
| `MCP_ALLOWED_HOSTS` | Production | Accepted Host values |
| `MCP_ALLOWED_ORIGINS` | No | Accepted Origin values |

## Running the Project

```sh
npm run dev
npm run dev:backend
npm run dev:frontend
npm run dev:mcp
npm test
npm run lint --workspace=@twiggy-genie/frontend
npm run build
npm run evaluate
```

## Testing and Evaluation

Latest local verification results:

- Backend tests: 139 passed.
- MCP tests: 8 passed.
- Frontend lint: passed.
- Frontend production build: passed.
- Evaluation scenarios: 15/15 passed.

These results reflect the latest local verification, not proof that every live-production scenario has been tested.

Evaluation scenarios cover vegetarian, Jain, allergen, ambiguous, budget, prompt injection, quantity, multi-turn, and checkout safety cases.

## Deployment

Twiggy Genie supports Vercel and Render-style deployments.

Live frontend: https://twiggy-genie-web-iota.vercel.app  
Live backend: https://twiggy-genie-blush.vercel.app

The frontend and backend are deployed as separate Vercel projects. The backend requires MongoDB Atlas and environment variables for JWT, CORS, MCP, and optional Gemini support. The latest local uncommitted changes are not assumed to be deployed.

## Limitations

- Delivery ETA is unavailable.
- Delivery fee is not configured.
- Genie uses deterministic intent handling rather than a fully autonomous LLM agent.
- MCP preview state is process-local.
- Vegan compatibility is not claimed because the dataset lacks a verified vegan field.

## Future Improvements

- Persistent MCP preview state for multi-instance deployments.
- OAuth onboarding for third-party MCP clients.
- Delivery fee and ETA integrations.
- Additional frontend and integration tests.
- Expanded recommendation evaluation.

## Contributing

1. Create a feature branch.
2. Keep changes scoped and tested.
3. Run backend, MCP, frontend lint, build, and evaluation checks.
4. Submit a pull request with a clear description.

## License

No license file was found in the repository. No license is specified.

## Acknowledgements

Twiggy Genie is built with React, Express, MongoDB, the Model Context Protocol SDK, and Google Gemini.

