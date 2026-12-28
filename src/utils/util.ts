import { AsyncLocalStorage } from "node:async_hooks";
import { SERVER_VERSION, USER_AGENT } from "./consts.js";
import { DEMO_TOKEN, getDemoResponse } from "./demoData.js";
import { createHttpError, DoitRequestError, requestRecoveryGuidance } from "./requestError.js";

export const DOIT_API_BASE = process.env.DOIT_API_BASE || "https://api.doit.com";

let runtimeDoiTApiBase = DOIT_API_BASE;

export function configureDoiTApiBase(apiBase?: string): void {
    if (!apiBase) return;

    runtimeDoiTApiBase = apiBase.replace(/\/$/, "");
}

function applyRuntimeDoiTApiBase(url: string): string {
    if (runtimeDoiTApiBase === DOIT_API_BASE) {
        return url;
    }

    const parsedUrl = new URL(url);
    const parsedRuntimeBase = new URL(runtimeDoiTApiBase);

    parsedUrl.protocol = parsedRuntimeBase.protocol;
    parsedUrl.host = parsedRuntimeBase.host;

    return parsedUrl.toString();
}

// --- MCP tracking context ---
// Uses AsyncLocalStorage for request-scoped tracking. Module-level globals are unsafe in the
// SSE/Cloudflare path because Durable Object instances can share module scope on the same isolate.
// AsyncLocalStorage is supported via the nodejs_compat flag in the remote Worker's wrangler
// config (separate private repo).

export interface TrackingContext {
    mcpTool?: string;
    mcpClient?: string;
    mcpClientVersion?: string;
    mcpProtocolVersion?: string;
}

const trackingStore = new AsyncLocalStorage<TrackingContext>();

export function runWithTracking<T>(ctx: TrackingContext, fn: () => T): T {
    return trackingStore.run(ctx, fn);
}

export function getTrackingContext(): TrackingContext | undefined {
    return trackingStore.getStore();
}

// --- Console request context ---
// A few tools (e.g. search_customers) call DoiT *console* endpoints (console.doit.com
// /api/...) rather than the public api.doit.com. In the Cloudflare worker those calls
// must go through the CONSOLE_PROXY service binding (a same-zone fetch of console.doit.com
// bypasses the console-worker route), so the worker sets this request-scoped env around
// tool execution. Outside the worker (stdio) the store is empty and makeConsoleRequest
// falls back to the DOIT_CONSOLE_BASE / AUTH_SERVER_URL env vars with a plain fetch.

export interface ConsoleRequestEnv {
    baseUrl: string;
    proxyFetch?: typeof fetch;
}

const consoleEnvStore = new AsyncLocalStorage<ConsoleRequestEnv>();

export function runWithConsoleEnv<T>(env: ConsoleRequestEnv, fn: () => T): T {
    return consoleEnvStore.run(env, fn);
}

export function getConsoleEnv(): ConsoleRequestEnv | undefined {
    return consoleEnvStore.getStore();
}

/**
 * Debug levels for controlling log verbosity
 */
export enum DebugLevel {
    /** No debug output */
    OFF = 0,
    /** Basic debug information (default when debugging is enabled) */
    INFO = 1,
    /** Detailed debug information */
    VERBOSE = 2,
    /** Most verbose execution diagnostics; sensitive request/response data must be omitted */
    TRACE = 3,
}

/**
 * Parse and validate the DOIT_DEBUG_LEVEL environment variable
 * Supports: 0 (off), 1 (info), 2 (verbose), 3 (trace)
 */
const parseDebugLevel = (): DebugLevel => {
    const envValue = process.env.DOIT_DEBUG_LEVEL;
    if (!envValue) {
        return DebugLevel.OFF;
    }
    try {
        const numValue = parseInt(envValue, 10);
        if (Number.isNaN(numValue)) {
            return DebugLevel.OFF;
        }
        if (numValue <= 0) return DebugLevel.OFF;
        if (numValue >= 3) return DebugLevel.TRACE;
        return numValue as DebugLevel;
    } catch {
        return DebugLevel.OFF;
    }
};

const DOIT_DEBUG_LEVEL = parseDebugLevel();

/**
 * Logs a message to standard error when debug mode is enabled and the message level
 * is less than or equal to the configured debug level.
 * Standard output may be mixed with MCP server output.
 * @param message Message or data to log (will be stringified if not a string)
 * @param level Debug level for this message (default: INFO).
 * @param optionalArgs Optional additional arguments (logged after the message, like console.log)
 */
export function debugLog(message: unknown, level: DebugLevel = DebugLevel.INFO, ...optionalArgs: unknown[]): void {
    if (DOIT_DEBUG_LEVEL < level) return;

    const levelName = DebugLevel[level];
    const text = typeof message === "string" ? message : JSON.stringify(message, null, 2);

    if (optionalArgs.length > 0) {
        console.error(`[doit-mcp debug:${levelName}]`, text, ...optionalArgs);
    } else {
        console.error(`[doit-mcp debug:${levelName}]`, text);
    }
}

/**
 * Creates a standardized error response
 * @param message Error message to display to the user
 * @returns Formatted error response object
 */
export function createErrorResponse(message: string) {
    return {
        content: [
            {
                type: "text",
                text: message,
            },
        ],
        isError: true,
    };
}

/**
 * Creates a standardized success response
 * @param text Content text to display to the user
 * @returns Formatted success response object
 */
export function createSuccessResponse(text: string) {
    return {
        content: [
            {
                type: "text",
                text,
            },
        ],
    };
}

/**
 * Formats an error message from a ZodError
 * @param error The ZodError object
 * @returns Formatted error message string
 */
export function formatZodError(error: any): string {
    // zod 4 renamed ZodError.errors to .issues. Both are read here because this is
    // reached with plain `any`: .issues first, .errors as the zod-3 fallback. Dropping
    // the fallback silently is the trap — the guard below returns a generic string
    // rather than throwing, so a missed rename degrades every validation message in
    // the product instead of failing loudly.
    const issues = error?.issues ?? error?.errors;
    if (!Array.isArray(issues)) {
        return "Invalid arguments provided";
    }

    return `Invalid arguments: ${issues.map((e: any) => (e.path.length > 0 ? `${e.path.join(".")}: ${e.message}` : e.message)).join(", ")}`;
}

/**
 * Helper function to handle general errors
 * @param error The error object
 * @param context Additional context to include in the log message
 * @returns Standardized error response
 */
export function handleGeneralError(
    error: any,
    context: string,
    validationGuidance?: string
): ReturnType<typeof createErrorResponse> {
    // Request errors already contain safe text; do not log response details or stacks.
    if (!(error instanceof DoitRequestError)) console.error(`Error ${context}:`, error);
    let message = error instanceof Error ? error.message : String(error);
    if (validationGuidance && error instanceof DoitRequestError && [400, 422].includes(error.status ?? 0)) {
        message += `\n${validationGuidance}`;
    }
    // For HTTP 401 errors, include a WWW-Authenticate challenge in _meta so ChatGPT
    // can trigger its native OAuth re-linking UI (MCP Apps SDK requirement).
    if (message.startsWith("HTTP 401")) {
        return {
            content: [{ type: "text", text: message || "Unauthorized" }],
            isError: true,
            // @ts-expect-error
            _meta: {
                "mcp/www_authenticate": 'Bearer error="invalid_token", error_description="Token expired or invalid"',
            },
        };
    }
    return createErrorResponse(message || "An error occurred while processing your request");
}

/**
 * Header the DoiT API reads the customer (tenant) scope from. It is sent in addition to the
 * `customerContext` query parameter — the API accepts either, and newer endpoints only read
 * the header.
 */
export const TENANT_ID_HEADER = "X-Tenant-Id";

const MAX_DECODE_PASSES = 10;

function decodeAsciiPercentEscapes(value: string): string {
    return value.replace(/%[0-7][0-9a-fA-F]/g, (match) => String.fromCharCode(Number.parseInt(match.slice(1), 16)));
}

/**
 * Returns true if `value` contains a dot path segment (`.` or `..`), either directly,
 * separated by `/` or `\`, or after repeated ASCII percent-decoding passes (e.g. `%2e%2e`,
 * `%252e%252e`, `%25252e%25252e`, `a%2f..%2fb`). Decodes valid ASCII escapes per token so
 * malformed `%` sequences cannot abort decoding.
 */
export function hasTraversalSegment(value: string): boolean {
    let candidate = value;
    for (let pass = 0; pass <= MAX_DECODE_PASSES; pass += 1) {
        if (candidate.split(/[/\\]/).some((piece) => piece === "." || piece === "..")) {
            return true;
        }
        if (pass === MAX_DECODE_PASSES) break;
        const decoded = decodeAsciiPercentEscapes(candidate);
        if (decoded === candidate) break;
        candidate = decoded;
    }
    return false;
}

function hasControlChar(value: string): boolean {
    for (let i = 0; i < value.length; i += 1) {
        const code = value.charCodeAt(i);
        if (code <= 0x1f || code === 0x7f) return true;
    }
    return false;
}

/**
 * Rejects URLs whose raw authority/path contains control/edge whitespace, non-standard
 * scheme syntax, backslashes, or raw/percent-encoded dot segments before `fetch` / WHATWG
 * URL normalization can strip or collapse them onto a different route.
 */
export function assertSafeRequestUrl(url: string): void {
    if (hasControlChar(url) || url !== url.trim()) {
        throw new DoitRequestError("Invalid request URL.");
    }
    const schemeMatch = /^[a-zA-Z][a-zA-Z0-9+.-]*:\/\//.exec(url);
    if (!schemeMatch) {
        throw new DoitRequestError("Invalid request URL.");
    }
    const rest = url.slice(schemeMatch[0].length);
    const queryOrHash = rest.search(/[?#]/);
    const authorityAndPath = queryOrHash === -1 ? rest : rest.slice(0, queryOrHash);
    if (authorityAndPath.includes("\\")) {
        throw new DoitRequestError("Invalid request path: backslashes are not allowed.");
    }
    const pathStart = authorityAndPath.indexOf("/");
    if (pathStart === -1) return;
    const rawPath = authorityAndPath.slice(pathStart);
    for (const segment of rawPath.split("/")) {
        if (segment && hasTraversalSegment(segment)) {
            throw new DoitRequestError("Invalid request path: path traversal segments are not allowed.");
        }
    }
}

/**
 * Resolves the customer context for a request: the explicitly passed value first, then the
 * CUSTOMER_CONTEXT env var (how the stdio server persists a selected customer).
 */
export function resolveCustomerContext(customerContextId?: string): string | undefined {
    return customerContextId || process.env.CUSTOMER_CONTEXT || undefined;
}

/**
 * Applies caller-supplied headers over the request defaults. Header names are
 * case-insensitive, so a default is dropped when any caller key matches it in any casing;
 * a plain object spread would keep both keys and `fetch` would join their values with ", ",
 * which is invalid for singleton fields such as User-Agent and Content-Type. Caller keys are
 * kept as given (including differently cased duplicates) so later checks, such as the
 * tenant-scope conflict check, still see them.
 */
function overrideDefaultHeaders(
    defaults: Record<string, string>,
    overrides?: Record<string, string>
): Record<string, string> {
    if (!overrides) return defaults;
    const overridden = new Set(Object.keys(overrides).map((key) => key.toLowerCase()));
    const merged: Record<string, string> = {};
    for (const [key, value] of Object.entries(defaults)) {
        if (!overridden.has(key.toLowerCase())) merged[key] = value;
    }
    return Object.assign(merged, overrides);
}

/**
 * Sets the X-Tenant-Id header from the resolved customer context, mutating and returning
 * `headers`. If a tenant header is already set (any casing), every matching key must match
 * the resolved customer context; conflicting values fail closed instead of sending two
 * different tenants.
 */
export function applyTenantIdHeader(
    headers: Record<string, string>,
    customerContextId?: string
): Record<string, string> {
    const customerContext = resolveCustomerContext(customerContextId);
    if (!customerContext) return headers;

    const existingKeys = Object.keys(headers).filter((key) => key.toLowerCase() === TENANT_ID_HEADER.toLowerCase());
    if (existingKeys.length > 0) {
        if (existingKeys.some((key) => headers[key] !== customerContext)) {
            throw new DoitRequestError(
                `Conflicting tenant scope: ${TENANT_ID_HEADER} header does not match customerContext.`
            );
        }
        for (const key of existingKeys.slice(1)) {
            delete headers[key];
        }
        return headers;
    }

    headers[TENANT_ID_HEADER] = customerContext;
    return headers;
}

/**
 * Helper function to append customer context to URL if available
 * @param baseUrl The base URL to append parameters to
 * @returns URL with maxResults and optional customerContext parameters
 */
export function appendUrlParameters(baseUrl: string, customerContextId?: string): string {
    // Check if the URL already has query parameters
    const separator = baseUrl.includes("?") ? "&" : "?";
    let url = baseUrl;

    // Only add maxResults if it's not already in the URL
    if (!baseUrl.includes("maxResults=")) {
        url += `${separator}maxResults=40`;
    }

    const customerContext = resolveCustomerContext(customerContextId);

    if (customerContext) {
        // Use & as separator since we know the URL now has parameters
        url += `&customerContext=${encodeURIComponent(customerContext)}`;
    }

    return url;
}

/**
 * Helper function for making DoiT API requests.
 * Throws sanitized HTTP/transport errors for callers to pass to handleGeneralError.
 * Null is reserved for successful empty or JSON-null responses. Callers that tolerate
 * partial results must explicitly catch failures (e.g. Promise.allSettled).
 * Timeouts retain the DOMException name "TimeoutError" for existing callers.
 *
 * @param url The API endpoint URL
 * @param token The authentication token
 * @param options Additional request options
 * @param options.method HTTP method (GET, POST, etc.)
 * @param options.body Request body for POST/PUT requests
 * @param options.appendParams Whether to append URL parameters (maxResults and customerContext)
 * @param options.timeoutMs If set, aborts the request after this many milliseconds and throws TimeoutError
 * @returns The parsed response, or null for an empty/JSON-null success
 */
export async function makeDoitRequest<T>(
    url: string,
    token: string,
    options: {
        method?: string;
        /** Explicitly identify a read-only endpoint that uses POST. Affects retry advice only. */
        readOnly?: boolean;
        body?: any;
        appendParams?: boolean;
        customerContext?: string;
        parseResponse?: boolean;
        timeoutMs?: number;
        /** Response parsing mode on success. Defaults to "json". Use "text" when the caller
         *  can't assume every response is JSON (e.g. an empty 204 body from a generated
         *  DELETE tool). Empty text responses remain the empty string. */
        parseAs?: "json" | "text";
        /** Extra headers to send alongside the default Authorization/Accept/Content-Type
         *  headers (e.g. an OpenAPI operation's required header parameters). */
        headers?: Record<string, string>;
        /** Opt-in access to successful response headers without changing the parsed body. */
        onResponseHeaders?: (headers: Headers) => void;
        /** Endpoint-specific structured problem capture. Receives a clone; standard error sanitization still runs. */
        onErrorResponse?: (response: Response) => Promise<void>;
    } = {}
): Promise<T | null> {
    const {
        method = "GET",
        readOnly = false,
        body = undefined,
        appendParams = true,
        customerContext,
        parseResponse = true,
        timeoutMs,
        parseAs = "json",
        headers: extraHeaders,
    } = options;

    assertSafeRequestUrl(url);
    const resolvedUrl = applyRuntimeDoiTApiBase(url);
    // Demo mode: return canned data without hitting the real API.
    // The auth flow in app.ts gates demo_key login behind the DEMO_MODE_ENABLED env var.
    // If the token is DEMO_TOKEN here, the user already passed that gate.
    if (token === DEMO_TOKEN) {
        if (!parseResponse) return {} as T;
        const demo = getDemoResponse(url, method, body);
        if (demo !== null) return demo as T;
        // No fixture for this endpoint — return empty success so the tool doesn't error.
        return {} as T;
    }

    // FormData bodies (generated multipart tools) must NOT get a JSON Content-Type or be
    // JSON.stringify'd — fetch sets the correct multipart boundary itself when the header
    // is left unset and the body is a FormData instance.
    const isFormDataBody = typeof FormData !== "undefined" && body instanceof FormData;
    const headers = overrideDefaultHeaders(
        {
            Authorization: `Bearer ${token}`,
            Accept: "application/json",
            "User-Agent": USER_AGENT,
            ...(isFormDataBody ? {} : { "Content-Type": "application/json" }),
        },
        extraHeaders
    );

    // The customer scope goes out as both the customerContext query param (below) and the
    // X-Tenant-Id header, since the API reads the scope from the header on newer endpoints.
    applyTenantIdHeader(headers, customerContext);

    let requestUrl = appendParams ? appendUrlParameters(resolvedUrl, customerContext) : resolvedUrl;
    let responseStatus: number | undefined;

    try {
        const requestOptions: RequestInit = {
            method,
            headers,
        };

        if (timeoutMs !== undefined) {
            requestOptions.signal = AbortSignal.timeout(timeoutMs);
        }

        // Add body for non-GET requests if provided
        if (method !== "GET" && body !== undefined) {
            requestOptions.body = isFormDataBody ? (body as FormData) : JSON.stringify(body);
        }

        // add mcp tracking params to the url
        requestUrl = appendTrackingParams(requestUrl);

        if (!process.env.CUSTOMER_CONTEXT) {
            // request from the sse server
            requestUrl += `&sse=true`;
        }

        debugLog("Sending DoiT API request", DebugLevel.VERBOSE);
        const response = await fetch(requestUrl, requestOptions);
        responseStatus = response.status;

        if (!response.ok) {
            await options.onErrorResponse?.(response.clone());
            throw await createHttpError(response, token, headers, method, readOnly);
        }
        options.onResponseHeaders?.(response.headers);
        if (!parseResponse) {
            return {} as T;
        }
        const text = await response.text();
        if (parseAs === "text") return text as T;
        if (!text.trim()) return null;
        try {
            return JSON.parse(text) as T;
        } catch {
            throw new DoitRequestError(
                `HTTP ${response.status}: The API reported success, but returned an invalid JSON response. ${requestRecoveryGuidance(method, readOnly)}`,
                response.status
            );
        }
    } catch (error) {
        const timedOut = error instanceof DOMException && error.name === "TimeoutError";
        // Log fixed metadata only: no URL, customer context, header, body, or upstream message.
        console.error("DoiT API request failed", {
            method: /^(GET|HEAD|OPTIONS|POST|PUT|PATCH|DELETE)$/.test(method) ? method : "OTHER",
            status: responseStatus ?? null,
            kind: timedOut
                ? "timeout"
                : responseStatus === undefined
                  ? "transport"
                  : responseStatus >= 400
                    ? "http"
                    : "response",
        });
        if (timedOut) {
            throw new DOMException(
                `DoiT API request timed out. ${requestRecoveryGuidance(method, readOnly)}`,
                "TimeoutError"
            );
        }
        if (error instanceof DoitRequestError) throw error;
        // Fetch errors may include credentials, URLs, headers, or runtime diagnostics.
        if (responseStatus !== undefined) {
            throw new DoitRequestError(
                `HTTP ${responseStatus}: The API reported success, but its response could not be read. ${requestRecoveryGuidance(method, readOnly)}`,
                responseStatus
            );
        }
        throw new DoitRequestError(
            `Unable to reach the DoiT API or read its response. Check your connection. ${requestRecoveryGuidance(method, readOnly)}`
        );
    }
}

// appendTrackingParams appends the shared MCP tracking query params (mcp, mcpVersion, plus any
// mcpTool/mcpClient/mcpClientVersion/mcpProtocolVersion present in the tracking context) to a URL.
function appendTrackingParams(url: string): string {
    const tracking = getTrackingContext();
    const sep = url.includes("?") ? "&" : "?";
    let out = `${url}${sep}mcp=true&mcpVersion=${encodeURIComponent(SERVER_VERSION)}`;

    if (tracking?.mcpTool) {
        out += `&mcpTool=${encodeURIComponent(tracking.mcpTool)}`;
    }
    if (tracking?.mcpClient) {
        out += `&mcpClient=${encodeURIComponent(tracking.mcpClient)}`;
    }
    if (tracking?.mcpClientVersion) {
        out += `&mcpClientVersion=${encodeURIComponent(tracking.mcpClientVersion)}`;
    }
    if (tracking?.mcpProtocolVersion) {
        out += `&mcpProtocolVersion=${encodeURIComponent(tracking.mcpProtocolVersion)}`;
    }

    return out;
}

// throwHttpError reads a non-OK response body, extracts the most specific message available,
// and throws an Error carrying the HTTP status.
async function throwHttpError(response: Response): Promise<never> {
    const bodyText = await response.text();
    let detail = bodyText;
    try {
        const parsed = JSON.parse(bodyText);
        detail =
            parsed.message ||
            parsed.error ||
            (typeof parsed.detail === "string" ? parsed.detail : JSON.stringify(parsed));
    } catch {
        // use bodyText as-is
    }

    throw new Error(`HTTP ${response.status}: ${detail || response.statusText}`);
}

function resolveConsoleBase(): { baseUrl: string; doFetch: typeof fetch } {
    const scoped = getConsoleEnv();
    if (scoped?.baseUrl) {
        return {
            baseUrl: scoped.baseUrl.replace(/\/$/, ""),
            doFetch: scoped.proxyFetch ?? fetch,
        };
    }

    const fallback = process.env.DOIT_CONSOLE_BASE || process.env.AUTH_SERVER_URL || "https://console.doit.com";

    return { baseUrl: fallback.replace(/\/$/, ""), doFetch: fetch };
}

/**
 * Calls a DoiT *console* endpoint (console.doit.com /api/...) rather than the public
 * api.doit.com that makeDoitRequest targets. In the worker it routes through the
 * CONSOLE_PROXY service binding (set via runWithConsoleEnv); elsewhere it uses the
 * DOIT_CONSOLE_BASE / AUTH_SERVER_URL env vars. It does NOT append a customerContext
 * (these endpoints are cross-customer). It throws on HTTP and network errors so callers
 * can surface the upstream message (e.g. 403 for non-doers).
 */
export async function makeConsoleRequest<T>(
    path: string,
    token: string,
    options: { method?: string; body?: any; timeoutMs?: number } = {}
): Promise<T> {
    const { method = "GET", body = undefined, timeoutMs } = options;
    const { baseUrl, doFetch } = resolveConsoleBase();

    if (token === DEMO_TOKEN) {
        return {} as T;
    }

    let requestUrl = `${baseUrl}${path.startsWith("/") ? path : `/${path}`}`;
    assertSafeRequestUrl(requestUrl);

    requestUrl = appendTrackingParams(requestUrl);

    const requestOptions: RequestInit = {
        method,
        headers: {
            Authorization: `Bearer ${token}`,
            "Content-Type": "application/json",
            Accept: "application/json",
            "User-Agent": USER_AGENT,
        },
    };

    if (timeoutMs !== undefined) {
        requestOptions.signal = AbortSignal.timeout(timeoutMs);
    }

    if (method !== "GET" && body !== undefined) {
        requestOptions.body = JSON.stringify(body);
    }

    debugLog("Console API request URL: ", DebugLevel.VERBOSE, requestUrl);
    const response = await doFetch(requestUrl, requestOptions);

    if (!response.ok) {
        await throwHttpError(response);
    }

    return (await response.json()) as T;
}

/**
 * Opens an SSE connection via POST and yields parsed events as they arrive.
 * Throws on non-2xx responses. The caller is responsible for consuming all
 * events or breaking early (the generator will cancel the reader on GC).
 */
const DATA_LINE_PREFIX = "data:";

export async function* makeDoitSSERequest(
    url: string,
    body: object,
    authToken: string,
    customerContext?: string
): AsyncGenerator<{ data: string }> {
    assertSafeRequestUrl(url);
    const resolvedUrl = applyRuntimeDoiTApiBase(url);
    const parsedUrl = new URL(resolvedUrl);

    const tracking = getTrackingContext();
    parsedUrl.searchParams.set("mcp", "true");
    parsedUrl.searchParams.set("mcpVersion", SERVER_VERSION);
    if (tracking?.mcpTool) parsedUrl.searchParams.set("mcpTool", tracking.mcpTool);
    if (tracking?.mcpClient) parsedUrl.searchParams.set("mcpClient", tracking.mcpClient);
    if (tracking?.mcpClientVersion) parsedUrl.searchParams.set("mcpClientVersion", tracking.mcpClientVersion);
    if (tracking?.mcpProtocolVersion) parsedUrl.searchParams.set("mcpProtocolVersion", tracking.mcpProtocolVersion);

    const requestUrl = parsedUrl.href;
    debugLog("SSE request URL:", DebugLevel.VERBOSE, requestUrl);

    const headers: Record<string, string> = {
        Authorization: `Bearer ${authToken}`,
        "Content-Type": "application/json",
        Accept: "text/event-stream",
        "User-Agent": USER_AGENT,
    };
    // Scope the stream to the customer the same way the non-streaming client does; the
    // standalone TENANT_ID env var stays as a fallback for deployments that set it.
    applyTenantIdHeader(headers, customerContext);
    if (!headers[TENANT_ID_HEADER] && process.env.TENANT_ID) {
        headers[TENANT_ID_HEADER] = process.env.TENANT_ID;
    }

    const response = await fetch(requestUrl, {
        method: "POST",
        headers,
        body: JSON.stringify(body),
    });

    if (!response.ok) {
        const bodyText = await response.text();
        let detail = bodyText;
        try {
            const parsed = JSON.parse(bodyText);
            detail =
                parsed.message ||
                parsed.error ||
                (typeof parsed.detail === "string" ? parsed.detail : JSON.stringify(parsed));
        } catch {
            // use bodyText as-is
        }
        throw new Error(`HTTP ${response.status}: ${detail || response.statusText}`);
    }

    if (!response.body) throw new Error("SSE response has no body");
    const reader = response.body.getReader();
    const decoder = new TextDecoder();
    let buffer = "";
    let currentData = "";

    try {
        while (true) {
            const { done, value } = await reader.read();
            if (done) break;

            buffer += decoder.decode(value, { stream: true });
            const lines = buffer.split(/\r\n|\r|\n/);
            buffer = lines.pop() ?? "";

            for (const line of lines) {
                if (line === "") {
                    if (currentData) {
                        yield { data: currentData };
                    }
                    currentData = "";
                } else if (line.startsWith(DATA_LINE_PREFIX)) {
                    currentData = line.slice(DATA_LINE_PREFIX.length).replace(/^ /, "");
                }
            }
        }
        // flush any trailing event not terminated by a blank line
        if (currentData) {
            yield { data: currentData };
        }
    } finally {
        reader.cancel();
    }
}

/**
 * Formats a timestamp (number) as a human-readable date string
 * @param timestamp The timestamp in milliseconds
 * @returns Formatted date string (e.g., '2024-04-27')
 */
export function formatDate(timestamp: number): string {
    if (!timestamp) return "";
    return new Date(timestamp).toISOString().split("T")[0];
}

/**
 * Decodes a JWT token without validation
 * @param token The JWT token string
 * @returns The decoded JWT object containing header, payload, and signature
 */
/**
 * Decode (but NOT verify) a JWT. Used only for extracting metadata labels
 * (email, DoitEmployee flag) during the OAuth authorization form flow.
 * The actual authentication is handled by the OAuthProvider; this function
 * is NOT a security boundary.
 */
export function decodeJWT(token: string): {
    header: any;
    payload: any;
    signature: string;
} | null {
    try {
        const parts = token.split(".");

        if (parts.length !== 3) {
            return null;
        }

        // JWT uses base64url encoding — convert to standard base64 before decoding
        const b64url = (s: string) => s.replace(/-/g, "+").replace(/_/g, "/");

        const header = JSON.parse(atob(b64url(parts[0])));
        const payload = JSON.parse(atob(b64url(parts[1])));
        const signature = parts[2];

        return {
            header,
            payload,
            signature,
        };
    } catch (error) {
        console.error("Error decoding JWT:", error);
        return null;
    }
}

export function homeCustomerOfToken(token: string): string | undefined {
    const customerId = decodeJWT(token)?.payload?.CustomerID;
    return typeof customerId === "string" && customerId !== "" ? customerId : undefined;
}

export function formatEnumValues(values: readonly string[], separator = ", "): string {
    return values.join(separator);
}

/**
 * Finds items whose `nameKey` field partially matches `query` (case-insensitive).
 *
 * Returns:
 *   { resolved: string }  — exactly one match; resolved is the item's `id`
 *   { error: string }     — no matches, or multiple matches (error lists the names so the LLM
 *                           can ask the user to be more specific)
 */
export function matchByName<T extends Record<string, any>>(
    items: T[],
    query: string,
    nameKey: string = "name",
    idKey: string = "id"
): { resolved: string } | { error: string } {
    const q = query.toLowerCase();
    const matches = items.filter((item) => {
        const val = item[nameKey];
        return typeof val === "string" && val.toLowerCase().includes(q);
    });
    if (matches.length === 0) return { error: `No items found matching "${query}".` };
    if (matches.length === 1) {
        const id = matches[0][idKey];
        if (!id)
            return {
                error: `Found "${matches[0][nameKey]}" but it has no ${idKey} field.`,
            };
        return { resolved: String(id) };
    }
    const names = matches.map((m) => `"${m[nameKey]}"`).join(", ");
    return {
        error: `Multiple items match "${query}": ${names}. Please provide a more specific name.`,
    };
}
