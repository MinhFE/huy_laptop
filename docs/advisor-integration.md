# Advisor sessions, confirmation and provider

Implemented 2026-11-09 after explicit approval of advisor V2.7 R2. UI uses the existing Layout, navigation and breadcrumbs. See [acceptance report](acceptance/results/2026-11-09-advisor-integration.md).

## Endpoints and ownership

- `GET /api/advisor/session` reads the current session or returns null. No session is created by a GET.
- `POST /api/advisor/session` accepts `{reset:boolean}` and issues/reuses an HttpOnly, SameSite=Strict cookie (`Secure` in production).
- `POST /api/advisor/needs` accepts `{sessionId,version,requestId,needs}`; needs must pass the strict ranking schema and be explicitly confirmed.
- `POST /api/advisor/messages` accepts `{sessionId,version,requestId,text}`; text is limited to 2000 characters.

Every mutation uses the existing allowed-origin/JSON/request-header guard plus an IP rate limit (30/minute, bounded in-process map). The cookie is a random capability stored only as SHA-256. A session is bound to a valid authentication session hash or to guest mode. Login/register/logout revoke the presented advisor capability transactionally and clear its cookie. Reset revokes the old capability. Sessions expire after seven days. The UI remounts on account generation changes and ignores responses to an unmounted identity.

Expected session ID and version prevent an old tab from writing into a new cookie's session. Request IDs are idempotent; reuse with different input conflicts. Confirmation writes needs, messages, safe result projection, request record and immutable ranking snapshot in the same REPEATABLE READ transaction. Concurrent version updates return 409. No candidate parameters or unverified source state is promoted by this module.

## Chat boundary

AI proposes a JSON patch only. Each changed value requires an exact quote from the latest message; budget units/direction, RAM versus SSD, weight operators and field-specific removals are checked. Explicit unambiguous purpose/money can complete omitted fields. Whole-message coverage conservatively retains unfamiliar requirements even if the model omits them. Unmentioned fields remain intact. Unresolved conditions persist and block confirmation; a clear follow-up resolves only its matching purpose/range/currency ambiguity. Mixed clauses with unsupported hardware remain unresolved. A user may explicitly withdraw all unresolved conditions by sending `Bỏ các yêu cầu chưa rõ` (also `Bỏ các yêu cầu chưa hỗ trợ`) and then confirm the form. This local command works without AI. It does not imply those conditions have been met.

Interpretation is fallible; deterministic guards do not prove every natural-language meaning is correct. Confirmation remains mandatory. A syntactically valid JSON response that violates the patch contract is discarded; the server recovers only explicit purpose/currency from user text and retains unfamiliar clauses for clarification. Audit records `validationStatus: recovered` rather than claiming the AI patch was valid. Malformed/truncated/blank JSON, HTTP errors and timeout retain confirmed needs and use the manual form. After three clarification rounds the server directs the user to the form. It never lets provider prose execute queries or alter products, prices or ranking order.

Provider work holds no database locks. A short reservation transaction increments the revision and reserves a daily call slot; a later transaction checks ownership/revision before accepting a result. Late replies are audited as discarded. The whole send operation budgets 27 seconds, including database acquisition/transactions; provider timeout is at most22 seconds. No automatic retry. A session is capped at approximately50 conversation exchanges (101 stored messages); reset remains available. Daily reservations include failed calls and are intentionally not refunded after uncertain outcomes.

## Private provider setup

Set `DEEPSEEK_API_KEY`, `DEEPSEEK_MODEL` and a positive integer `DEEPSEEK_DAILY_CALL_LIMIT` in `apps/api/.env`, never in the frontend or chat. Missing key/model or a zero/invalid cap disables external requests. A call-count cap is not a currency spending guarantee. The checked API contract uses a fixed `https://api.deepseek.com/chat/completions` destination, JSON response mode, non-thinking mode and an 800-token output cap. No SDK added. Consult the current [official chat API](https://api-docs.deepseek.com/api/create-chat-completion/) and [JSON output guide](https://api-docs.deepseek.com/guides/json_mode/) when choosing an available model.

Only the latest laptop-needs message and structured needs are sent; no account, shipping or product-admin records. Common credential/email patterns are rejected before saving. This pattern check is not a general-purpose PII detector; users should only enter laptop requirements. Stored provider audit includes prompt version, configured model, duration, status, validation status and actual returned usage when present; it does not invent usage/costs or store provider headers/raw error bodies.

Explanations are deterministic templates built from captured prices, hardware and score components. DeepSeek does not generate or reorder cards. This uses one provider call per chat turn instead of adding an optional explanation call.

## Verification and remaining deployment work

`npm test`, `npm run build`, `npm run test:advisor:postgres -w apps/api`, `npm run test:ranking:postgres -w apps/api`. PostgreSQL checks use disposable private schemas, never the public product dataset.

Actual DeepSeek checks completed10/11/2026: the first17-case language run failed8 cases; its report is retained. The second run passed17/17 with27 valid responses, and real HTTP/session/confirmation checks passed. Both recordings replay against the final validator in offline tests. This development suite was used to fix the code and is not an independent held-out language evaluation or complete M1 ranking acceptance. [Results and limitations](acceptance/results/2026-11-10-provider-recovery.md).

Explicit paid runs (never part of `npm test`): from `apps/api`, `node ../../node_modules/tsx/dist/cli.mjs test/advisor-live.ts --live`; from the repository root, `node scripts/check-advisor-live.mjs --live`. The standalone harness has a cap of30 calls **per invocation**, separately from the application's DB-backed daily reservation cap; it records synthetic raw model responses and actual tokens, stops on auth/quota failures and does not retry. The HTTP smoke makes at most two chat calls through the application, removes only its own synthetic session and retains the daily usage count. Review the reports instead of blindly rerunning paid checks.

Source evidence, parameter acceptance/sensitivity testing, clean-machine recovery and deployment remain unfinished M1 steps. Same-instance local recovery has passed; see the linked report. Rate limiting is per API process; multiple instances would need a shared limiter. Expired/revoked chat and audit rows are retained; establish a retention policy before a public deployment.
