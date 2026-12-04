# AI handover — contract A

## Implementation plan and scope

Preserve the merged client-safe ISBAR/request schemas and quote validators. Complete only the missing handover modules and `/api/handover/structure`; leave voice, transfers, database, UI, dependencies, shared environment files and the user's README changes untouched.

1. Test and implement deterministic labelled-line demo extraction.
2. Test and implement a server-only Responses API provider with strict structured output, explicit live configuration, no stored response, bounded time/response size, and source-quotation validation.
3. Test and implement the service and HTTP route, including synthetic consent, origin/content-type checks, actual streamed size limits and sanitized errors.
4. Run the full tests, lint, typecheck and production build sequentially, then exercise the demo endpoint locally. No paid provider calls, delegation, commits or pushes.

The existing implementation contained validation and validation tests only. Demo extraction, live provider, service, route and documentation were absent. The voice implementation is independent; the only cross-feature change is the type compatibility correction identified during final verification and documented below.

## HTTP contract

`POST /api/handover/structure`, `Content-Type: application/json`:

```json
{
  "rawHandover": "Identification: DEMO CASE 01.\nSituation: Fictional review request.\nBackground: History not supplied.\nAssessment: Observations not supplied.\nRecommendation: Sending clinician requests specialist assessment.",
  "syntheticConfirmed": true
}
```

Response (HTTP 200):

```json
{
  "handover": {
    "identification": "DEMO CASE 01.",
    "situation": "Fictional review request.",
    "background": "History not supplied.",
    "assessment": "Observations not supplied.",
    "recommendation": "Sending clinician requests specialist assessment."
  },
  "mode": "demo"
}
```

Every section is required and is either null or a trimmed 1–6,000-character exact contiguous quotation from the submitted notes. Null means no information was extracted; no missing observations are invented. This example is fictional and is not clinical advice. Recommendation is the sending clinician's explicitly stated request, never approval, acceptance, transport booking or model-authored advice.

The request accepts exactly the two documented keys. Notes are trimmed and must contain 1–6,000 characters, without null bytes. `syntheticConfirmed` must be the boolean `true`; a missing value, false, or the string `"true"` is invalid. A caller cannot select live/demo mode. The server validates consent again at the service and live-provider boundaries before any external call.

All endpoint responses set `Cache-Control: no-store`. Errors contain exactly `{ "error": "safe message" }`:

| Status | Meaning |
| --- | --- |
| 400 | Invalid JSON, UTF-8, request shape, source length or synthetic confirmation |
| 403 | Origin does not match, or Sec-Fetch-Site is cross-site |
| 408 | Request-body read exceeded 10 seconds or was aborted |
| 413 | Request exceeds 48 KiB, including actual streamed bytes |
| 415 | Content type is not application/json |
| 502 | Provider/network failure, refusal, incomplete/malformed/oversized response or unsupported quotation |
| 503 | Invalid/missing server configuration or unexpected internal failure |
| 504 | Live provider exceeded the 30-second deadline |

Same-origin validation is not authentication. Requests without browser origin headers can use the endpoint locally. The existing loopback-only app boundary remains necessary. No database reads or writes occur, and there are no UI or coordination changes.

## Demo mode

`RELAY_AI_MODE` defaults to `demo`. It does not require a key or model and makes no external request. The result is explicitly marked `mode: "demo"`.

Only single labelled lines are extracted. Full ISBAR labels and `I:`, `S:`, `B:`, `A:`, `R:` are accepted case-insensitively. The text following the colon is trimmed; unlabeled continuation lines are ignored. For duplicate labels, the first non-empty labelled line wins. Empty, absent and unlabelled sections stay null. Demo mode does not semantically interpret source text or fabricate output for arbitrary prose.

## Live mode

Set these **server-only** values in your existing ignored `.env.local` or process environment; this task does not edit shared environment files:

```dotenv
RELAY_AI_MODE=live
OPENAI_API_KEY=YOUR_SERVER_SIDE_KEY
RELAY_HANDOVER_MODEL=gpt-4.1-mini
```

Both the key and model are required for live mode. Unsupported modes and incomplete live configuration fail closed. Model names are configurable; select a model supporting the Responses API and strict structured outputs. The documented example is `gpt-4.1-mini`, whose official model page lists Responses and structured-output support. No live credentials or model access have been verified here. [Model documentation](https://developers.openai.com/api/docs/models/gpt-4.1-mini)

The server uses native fetch to the fixed `https://api.openai.com/v1/responses` endpoint with `text.format.type: "json_schema"`, `strict: true`, five required nullable fields, and `additionalProperties: false`. It sends `store: false` and `stream: false`. `store: false` disables response storage for later retrieval; it is not a claim of zero provider retention. [Structured outputs](https://developers.openai.com/api/docs/guides/structured-outputs), [Responses API](https://developers.openai.com/api/reference/resources/responses/methods/create)

One request is made per invocation, with no automatic retry and no silent demo fallback. The provider deadline is 30 seconds **including reading the response body**. Responses are capped at 256 KiB; generated output is capped at 8,192 tokens. Incomplete or truncated output is rejected rather than repaired or silently shortened. Redirects are rejected. The implementation accepts one completed assistant output-text message (and optional reasoning items), rejects refusals/tool calls/ambiguous messages, parses its JSON and applies the existing Zod and exact-quotation validators.

The fixed system instructions treat source notes as untrusted data, ignore embedded instructions and prohibit inference, diagnosis and model-authored recommendations. Source notes are passed separately as JSON in a user-role input. No tools, remote lookups, provider endpoint overrides or third-party services are enabled. Keys and raw provider exceptions never enter client code, logs or error responses.

Exact-quotation validation prevents novel wording; it cannot establish the truth of source text or guarantee correct semantic categorisation. Quoted text can itself contain unsafe instructions. A clinician must review any later display and edit workflow separately; this endpoint does not approve anything. Only explicitly confirmed fictional content may be sent externally. This remains a local synthetic demonstration, not a clinical application.

## Files and verification

- Existing `src/features/handover/validation.ts` and its tests are retained unchanged.
- `demo.ts`: deterministic line extraction.
- `provider.ts`: server configuration, Responses request, timeout and output validation.
- `service.ts`: input/consent validation and explicit mode selection.
- `body.ts`, `http.ts`, `errors.ts`: bounded stream reading and sanitized HTTP errors.
- `src/app/api/handover/structure/route.ts`: uncached Node.js route.
- `tests/handover-demo.test.ts`, `tests/handover-provider.test.ts`, `tests/handover-route.test.ts`: deterministic, mocked-provider and request-boundary tests.

All new tests run without a database or billable calls. Provider tests inject fetch; route tests stub global fetch and all relevant mode/key/model environment values. No additional dependencies are needed. Run checks sequentially:

```bash
npm test
npm run lint
npm run typecheck
npm run build
```

To smoke-test without external calls, start the app with `RELAY_AI_MODE=demo npm run dev` (PowerShell: `$env:RELAY_AI_MODE="demo"; npm run dev`). In a second terminal:

```bash
curl -i http://127.0.0.1:3000/api/handover/structure \
  -H 'Content-Type: application/json' \
  --data '{"rawHandover":"Situation: Fictional review request.","syntheticConfirmed":true}'
```

Expected: HTTP 200, mode `demo`, the exact situation quote, and null for the four other fields. Missing confirmation returns 400. A cross-origin request returns 403. Live mode with missing key/model returns 503 rather than a demo result. Do not use live mode during automated tests.

Voice behavior, shared schemas, routes for existing features, package files, environment files and the user's README modifications are preserved. Coordination and dashboard integration are explicitly deferred.

### Necessary voice compatibility correction

The merged voice HTTP helper failed TypeScript compilation at `new Response(body)` because its return annotation widened its newly allocated bytes to `Uint8Array<ArrayBufferLike>`, which could imply SharedArrayBuffer-backed data. `BodyInit` requires ArrayBuffer-backed bytes. Its return type is now `Promise<Uint8Array<ArrayBuffer>>`, matching the existing `new Uint8Array(bytes)` allocation. This is a one-line type-only correction needed for the shared application build; no voice parsing, provider, API or runtime behavior is changed.

### Verified results

- Merged baseline: 168 tests passed before implementation.
- Final sequential run: `npm test` passed all 230 tests across 10 files, followed by passing lint, typecheck and production build. The build also succeeded with database credentials cleared.
- Production HTTP smoke on loopback with AI explicitly forced to demo passed: labelled and unlabelled output, missing consent, unknown keys, cross-origin requests, incorrect content type, oversized bodies and no-store headers. The temporary server was stopped afterwards.
- Live success, refusals, malformed/unsupported output, errors and timeout behavior were tested with mocked fetch only. No billable request, hosted database access or real clinical data was used. Actual live connectivity/model access is unverified.
- No dependencies, shared environment files, database schemas, existing transfer routes, UI or coordination code were changed. The sole voice change is the type-only compatibility fix above. No worktrees, delegation, commits or pushes were made for this task.
