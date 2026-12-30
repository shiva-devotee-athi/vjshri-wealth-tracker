# Master UI Guardrails (`master_ui_guardrails.md`)

## 1. Routing & Data Fetching Boundaries
- **React Router Framework Mode (v7):** Use route modules (`loader`, `action`, `ErrorBoundary`, `HydrateFallback`) and typed navigation/routes. Protect admin routes (`/admin/*`) and subscriber routes (`/subscriber/*`) with role guards.
- **TanStack Query:** Own server-state caching, background refetching, loading/error states, and cache invalidation after mutations (e.g., invalidating ledger and dashboard queries after recording a weekly payment or loan).
- **GraphQL vs. REST in UI:** Fetch dashboard KPIs, charts, and multi-column admin ledger grids via GraphQL; execute form mutations and file uploads via REST endpoints.

---

## 2. Auth & Security Guardrails on the Client
- **Access Token in Memory:** Hold the RS256 access token in a React context/auth store/closure in memory—**never** write access or refresh tokens to `localStorage` or `sessionStorage`.
- **Silent Refresh:** On `401` from an API/GraphQL request, call `POST /api/auth/refresh` (which sends the `HttpOnly` refresh cookie automatically) once via a deduplicated refresh queue, update the in-memory access token, and retry; on failure, redirect to `/login`.
- **PII & Document Protection:** Never embed raw ID proof file paths in client state if unauthorized; render ID proofs only through authenticated viewer endpoints/modals.

---

## 3. Error, Feedback & Visual Asset Guardrails
- **`PlatformError` Rendering:** Map `PlatformError` responses cleanly to field errors, inline banners, or route `ErrorBoundary` fallbacks with actionable user messages and `requestId` support reference.
- **`react-toastify`:** Use toasts for transient mutation confirmations and non-blocking errors (e.g., "Weekly subscription recorded", "Special loan approved", "Notification marked read"). Do not use toasts for critical form validation or fatal page crashes.
- **CSS Discipline:** Use structured CSS (CSS modules / semantic stylesheets + CSS custom properties/tokens) with consistent spacing, tabular numerals (`font-variant-numeric: tabular-nums`) for all rupee amounts and `1–52` week grids, and responsive layout rules.
- **SVG & Icons (`theSVG` + `lucide-react`):**
  - Use `lucide-react` for standard UI icons (navigation, filters, edit, check, alert, bell, upload).
  - Use custom/brand SVG components (`theSVG` / dedicated SVG components) strictly for brand marks, custom emblems, or bespoke visual diagrams—keep SVGs clean, accessible (`aria-hidden` or `<title>`), and sized explicitly.

---

## 4. CSS Guardrails
- Follow `design_system.md`: tokens only, no `px`, raw colours only in `tokens.css`, no `!important`, no inline styles.
- `ui-framework/tests/csstest.test.ts` must pass before merging.