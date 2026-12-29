// src/github.ts
import { randomUUID } from "node:crypto";
import { appendFile } from "node:fs/promises";
var GitHub = class {
  #env;
  #write;
  constructor(env, write) {
    this.#env = env;
    this.#write = write;
  }
  input(name) {
    return this.#env[`INPUT_${name.toUpperCase()}`]?.trim() ?? "";
  }
  mask(secret) {
    for (const line of secret.split(/\r?\n/)) {
      if (line) this.#write(`::add-mask::${escape(line)}`);
    }
  }
  /**
   * Prints text that may contain API values. A line starting with "::" would be
   * run as a command by the runner, so every line is made harmless.
   */
  info(text) {
    this.#write(text.replace(/[\r\n]+/g, " ").replace(/::/g, ": :"));
  }
  annotate(level, text) {
    this.#write(`::${level} title=Dreambase health::${escape(text)}`);
  }
  async output(name, value) {
    const end = `end_${randomUUID()}`;
    await this.#append("GITHUB_OUTPUT", `${name}<<${end}
${value ?? ""}
${end}
`);
  }
  async summary(markdown) {
    await this.#append("GITHUB_STEP_SUMMARY", `${markdown}
`);
  }
  async #append(variable, text) {
    const file = this.#env[variable];
    if (file) await appendFile(file, text);
  }
};
var escape = (text) => text.replace(/%/g, "%25").replace(/\r/g, "%0D").replace(/\n/g, "%0A");

// ../client/src/client.ts
import { setTimeout as sleep } from "node:timers/promises";

// ../node_modules/.pnpm/openapi-fetch@0.17.0/node_modules/openapi-fetch/dist/index.mjs
var PATH_PARAM_RE = /\{[^{}]+\}/g;
var supportsRequestInitExt = () => {
  return typeof process === "object" && Number.parseInt(process?.versions?.node?.substring(0, 2)) >= 18 && process.versions.undici;
};
function randomID() {
  return Math.random().toString(36).slice(2, 11);
}
function createClient(clientOptions) {
  let {
    baseUrl = "",
    Request: CustomRequest = globalThis.Request,
    fetch: baseFetch = globalThis.fetch,
    querySerializer: globalQuerySerializer,
    bodySerializer: globalBodySerializer,
    pathSerializer: globalPathSerializer,
    headers: baseHeaders,
    requestInitExt = void 0,
    ...baseOptions
  } = { ...clientOptions };
  requestInitExt = supportsRequestInitExt() ? requestInitExt : void 0;
  baseUrl = removeTrailingSlash(baseUrl);
  const globalMiddlewares = [];
  async function coreFetch(schemaPath, fetchOptions) {
    const {
      baseUrl: localBaseUrl,
      fetch: fetch2 = baseFetch,
      Request: Request2 = CustomRequest,
      headers,
      params = {},
      parseAs = "json",
      querySerializer: requestQuerySerializer,
      bodySerializer = globalBodySerializer ?? defaultBodySerializer,
      pathSerializer: requestPathSerializer,
      body,
      middleware: requestMiddlewares = [],
      ...init
    } = fetchOptions || {};
    let finalBaseUrl = baseUrl;
    if (localBaseUrl) {
      finalBaseUrl = removeTrailingSlash(localBaseUrl) ?? baseUrl;
    }
    let querySerializer = typeof globalQuerySerializer === "function" ? globalQuerySerializer : createQuerySerializer(globalQuerySerializer);
    if (requestQuerySerializer) {
      querySerializer = typeof requestQuerySerializer === "function" ? requestQuerySerializer : createQuerySerializer({
        ...typeof globalQuerySerializer === "object" ? globalQuerySerializer : {},
        ...requestQuerySerializer
      });
    }
    const pathSerializer = requestPathSerializer || globalPathSerializer || defaultPathSerializer;
    const serializedBody = body === void 0 ? void 0 : bodySerializer(
      body,
      // Note: we declare mergeHeaders() both here and below because it’s a bit of a chicken-or-egg situation:
      // bodySerializer() needs all headers so we aren’t dropping ones set by the user, however,
      // the result of this ALSO sets the lowest-priority content-type header. So we re-merge below,
      // setting the content-type at the very beginning to be overwritten.
      // Lastly, based on the way headers work, it’s not a simple “present-or-not” check becauase null intentionally un-sets headers.
      mergeHeaders(baseHeaders, headers, params.header)
    );
    const finalHeaders = mergeHeaders(
      // with no body, we should not to set Content-Type
      serializedBody === void 0 || // if serialized body is FormData; browser will correctly set Content-Type & boundary expression
      serializedBody instanceof FormData ? {} : {
        "Content-Type": "application/json"
      },
      baseHeaders,
      headers,
      params.header
    );
    const finalMiddlewares = [...globalMiddlewares, ...requestMiddlewares];
    const requestInit = {
      redirect: "follow",
      ...baseOptions,
      ...init,
      body: serializedBody,
      headers: finalHeaders
    };
    let id;
    let options;
    let request = new Request2(
      createFinalURL(schemaPath, { baseUrl: finalBaseUrl, params, querySerializer, pathSerializer }),
      requestInit
    );
    let response;
    for (const key in init) {
      if (!(key in request)) {
        request[key] = init[key];
      }
    }
    if (finalMiddlewares.length) {
      id = randomID();
      options = Object.freeze({
        baseUrl: finalBaseUrl,
        fetch: fetch2,
        parseAs,
        querySerializer,
        bodySerializer,
        pathSerializer
      });
      for (const m of finalMiddlewares) {
        if (m && typeof m === "object" && typeof m.onRequest === "function") {
          const result = await m.onRequest({
            request,
            schemaPath,
            params,
            options,
            id
          });
          if (result) {
            if (result instanceof Request2) {
              request = result;
            } else if (result instanceof Response) {
              response = result;
              break;
            } else {
              throw new Error("onRequest: must return new Request() or Response() when modifying the request");
            }
          }
        }
      }
    }
    if (!response) {
      try {
        response = await fetch2(request, requestInitExt);
      } catch (error2) {
        let errorAfterMiddleware = error2;
        if (finalMiddlewares.length) {
          for (let i = finalMiddlewares.length - 1; i >= 0; i--) {
            const m = finalMiddlewares[i];
            if (m && typeof m === "object" && typeof m.onError === "function") {
              const result = await m.onError({
                request,
                error: errorAfterMiddleware,
                schemaPath,
                params,
                options,
                id
              });
              if (result) {
                if (result instanceof Response) {
                  errorAfterMiddleware = void 0;
                  response = result;
                  break;
                }
                if (result instanceof Error) {
                  errorAfterMiddleware = result;
                  continue;
                }
                throw new Error("onError: must return new Response() or instance of Error");
              }
            }
          }
        }
        if (errorAfterMiddleware) {
          throw errorAfterMiddleware;
        }
      }
      if (finalMiddlewares.length) {
        for (let i = finalMiddlewares.length - 1; i >= 0; i--) {
          const m = finalMiddlewares[i];
          if (m && typeof m === "object" && typeof m.onResponse === "function") {
            const result = await m.onResponse({
              request,
              response,
              schemaPath,
              params,
              options,
              id
            });
            if (result) {
              if (!(result instanceof Response)) {
                throw new Error("onResponse: must return new Response() when modifying the response");
              }
              response = result;
            }
          }
        }
      }
    }
    const contentLength = response.headers.get("Content-Length");
    if (response.status === 204 || request.method === "HEAD" || contentLength === "0" && !response.headers.get("Transfer-Encoding")?.includes("chunked")) {
      return response.ok ? { data: void 0, response } : { error: void 0, response };
    }
    if (response.ok) {
      const getResponseData = async () => {
        if (parseAs === "stream") {
          return response.body;
        }
        if (parseAs === "json" && !contentLength) {
          const raw = await response.text();
          return raw ? JSON.parse(raw) : void 0;
        }
        return await response[parseAs]();
      };
      return { data: await getResponseData(), response };
    }
    let error = await response.text();
    try {
      error = JSON.parse(error);
    } catch {
    }
    return { error, response };
  }
  return {
    request(method, url, init) {
      return coreFetch(url, { ...init, method: method.toUpperCase() });
    },
    /** Call a GET endpoint */
    GET(url, init) {
      return coreFetch(url, { ...init, method: "GET" });
    },
    /** Call a PUT endpoint */
    PUT(url, init) {
      return coreFetch(url, { ...init, method: "PUT" });
    },
    /** Call a POST endpoint */
    POST(url, init) {
      return coreFetch(url, { ...init, method: "POST" });
    },
    /** Call a DELETE endpoint */
    DELETE(url, init) {
      return coreFetch(url, { ...init, method: "DELETE" });
    },
    /** Call a OPTIONS endpoint */
    OPTIONS(url, init) {
      return coreFetch(url, { ...init, method: "OPTIONS" });
    },
    /** Call a HEAD endpoint */
    HEAD(url, init) {
      return coreFetch(url, { ...init, method: "HEAD" });
    },
    /** Call a PATCH endpoint */
    PATCH(url, init) {
      return coreFetch(url, { ...init, method: "PATCH" });
    },
    /** Call a TRACE endpoint */
    TRACE(url, init) {
      return coreFetch(url, { ...init, method: "TRACE" });
    },
    /** Register middleware */
    use(...middleware) {
      for (const m of middleware) {
        if (!m) {
          continue;
        }
        if (typeof m !== "object" || !("onRequest" in m || "onResponse" in m || "onError" in m)) {
          throw new Error("Middleware must be an object with one of `onRequest()`, `onResponse() or `onError()`");
        }
        globalMiddlewares.push(m);
      }
    },
    /** Unregister middleware */
    eject(...middleware) {
      for (const m of middleware) {
        const i = globalMiddlewares.indexOf(m);
        if (i !== -1) {
          globalMiddlewares.splice(i, 1);
        }
      }
    }
  };
}
function serializePrimitiveParam(name, value, options) {
  if (value === void 0 || value === null) {
    return "";
  }
  if (typeof value === "object") {
    throw new Error(
      "Deeply-nested arrays/objects aren\u2019t supported. Provide your own `querySerializer()` to handle these."
    );
  }
  return `${name}=${options?.allowReserved === true ? value : encodeURIComponent(value)}`;
}
function serializeObjectParam(name, value, options) {
  if (!value || typeof value !== "object") {
    return "";
  }
  const values = [];
  const joiner = {
    simple: ",",
    label: ".",
    matrix: ";"
  }[options.style] || "&";
  if (options.style !== "deepObject" && options.explode === false) {
    for (const k in value) {
      values.push(k, options.allowReserved === true ? value[k] : encodeURIComponent(value[k]));
    }
    const final2 = values.join(",");
    switch (options.style) {
      case "form": {
        return `${name}=${final2}`;
      }
      case "label": {
        return `.${final2}`;
      }
      case "matrix": {
        return `;${name}=${final2}`;
      }
      default: {
        return final2;
      }
    }
  }
  for (const k in value) {
    const finalName = options.style === "deepObject" ? `${name}[${k}]` : k;
    values.push(serializePrimitiveParam(finalName, value[k], options));
  }
  const final = values.join(joiner);
  return options.style === "label" || options.style === "matrix" ? `${joiner}${final}` : final;
}
function serializeArrayParam(name, value, options) {
  if (!Array.isArray(value)) {
    return "";
  }
  if (options.explode === false) {
    const joiner2 = { form: ",", spaceDelimited: "%20", pipeDelimited: "|" }[options.style] || ",";
    const final = (options.allowReserved === true ? value : value.map((v) => encodeURIComponent(v))).join(joiner2);
    switch (options.style) {
      case "simple": {
        return final;
      }
      case "label": {
        return `.${final}`;
      }
      case "matrix": {
        return `;${name}=${final}`;
      }
      // case "spaceDelimited":
      // case "pipeDelimited":
      default: {
        return `${name}=${final}`;
      }
    }
  }
  const joiner = { simple: ",", label: ".", matrix: ";" }[options.style] || "&";
  const values = [];
  for (const v of value) {
    if (options.style === "simple" || options.style === "label") {
      values.push(options.allowReserved === true ? v : encodeURIComponent(v));
    } else {
      values.push(serializePrimitiveParam(name, v, options));
    }
  }
  return options.style === "label" || options.style === "matrix" ? `${joiner}${values.join(joiner)}` : values.join(joiner);
}
function createQuerySerializer(options) {
  return function querySerializer(queryParams) {
    const search = [];
    if (queryParams && typeof queryParams === "object") {
      for (const name in queryParams) {
        const value = queryParams[name];
        if (value === void 0 || value === null) {
          continue;
        }
        if (Array.isArray(value)) {
          if (value.length === 0) {
            continue;
          }
          search.push(
            serializeArrayParam(name, value, {
              style: "form",
              explode: true,
              ...options?.array,
              allowReserved: options?.allowReserved || false
            })
          );
          continue;
        }
        if (typeof value === "object") {
          search.push(
            serializeObjectParam(name, value, {
              style: "deepObject",
              explode: true,
              ...options?.object,
              allowReserved: options?.allowReserved || false
            })
          );
          continue;
        }
        search.push(serializePrimitiveParam(name, value, options));
      }
    }
    return search.join("&");
  };
}
function defaultPathSerializer(pathname, pathParams) {
  let nextURL = pathname;
  for (const match of pathname.match(PATH_PARAM_RE) ?? []) {
    let name = match.substring(1, match.length - 1);
    let explode = false;
    let style = "simple";
    if (name.endsWith("*")) {
      explode = true;
      name = name.substring(0, name.length - 1);
    }
    if (name.startsWith(".")) {
      style = "label";
      name = name.substring(1);
    } else if (name.startsWith(";")) {
      style = "matrix";
      name = name.substring(1);
    }
    if (!pathParams || pathParams[name] === void 0 || pathParams[name] === null) {
      continue;
    }
    const value = pathParams[name];
    if (Array.isArray(value)) {
      nextURL = nextURL.replace(match, serializeArrayParam(name, value, { style, explode }));
      continue;
    }
    if (typeof value === "object") {
      nextURL = nextURL.replace(match, serializeObjectParam(name, value, { style, explode }));
      continue;
    }
    if (style === "matrix") {
      nextURL = nextURL.replace(match, `;${serializePrimitiveParam(name, value)}`);
      continue;
    }
    nextURL = nextURL.replace(match, style === "label" ? `.${encodeURIComponent(value)}` : encodeURIComponent(value));
  }
  return nextURL;
}
function defaultBodySerializer(body, headers) {
  if (body instanceof FormData) {
    return body;
  }
  if (headers) {
    const contentType = headers.get instanceof Function ? headers.get("Content-Type") ?? headers.get("content-type") : headers["Content-Type"] ?? headers["content-type"];
    if (contentType === "application/x-www-form-urlencoded") {
      return new URLSearchParams(body).toString();
    }
  }
  return JSON.stringify(body);
}
function createFinalURL(pathname, options) {
  let finalURL = `${options.baseUrl}${pathname}`;
  if (options.params?.path) {
    finalURL = options.pathSerializer(finalURL, options.params.path);
  }
  let search = options.querySerializer(options.params.query ?? {});
  if (search.startsWith("?")) {
    search = search.substring(1);
  }
  if (search) {
    finalURL += `?${search}`;
  }
  return finalURL;
}
function mergeHeaders(...allHeaders) {
  const finalHeaders = new Headers();
  for (const h of allHeaders) {
    if (!h || typeof h !== "object") {
      continue;
    }
    const iterator = h instanceof Headers ? h.entries() : Object.entries(h);
    for (const [k, v] of iterator) {
      if (v === null) {
        finalHeaders.delete(k);
      } else if (Array.isArray(v)) {
        for (const v2 of v) {
          finalHeaders.append(k, v2);
        }
      } else if (v !== void 0) {
        finalHeaders.set(k, v);
      }
    }
  }
  return finalHeaders;
}
function removeTrailingSlash(url) {
  if (url.endsWith("/")) {
    return url.substring(0, url.length - 1);
  }
  return url;
}

// ../client/src/errors.ts
var DreamError = class extends Error {
  name = "DreamError";
};
var DreamApiError = class extends DreamError {
  name = "DreamApiError";
  status;
  /** For example `FORBIDDEN`. Undefined if the body wasn't the usual envelope. */
  code;
  details;
  operation;
  /** Every scope this operation needs. The API may not say which is missing. */
  requiredScopes;
  constructor(message, fields) {
    super(message);
    this.status = fields.status;
    this.code = fields.code;
    this.details = fields.details;
    this.operation = fields.operation;
    this.requiredScopes = fields.requiredScopes;
  }
};
var DreamNetworkError = class extends DreamError {
  name = "DreamNetworkError";
  operation;
  timedOut;
  /** True for writes: the server may have acted, so check before retrying. */
  mayHaveSucceeded;
  constructor(message, options) {
    super(message, { cause: options.cause });
    this.operation = options.operation;
    this.timedOut = options.timedOut;
    this.mayHaveSucceeded = options.mayHaveSucceeded;
  }
};
var DreamResponseError = class extends DreamError {
  name = "DreamResponseError";
  operation;
  constructor(operation, problem, cause) {
    super(
      `Unexpected response from ${operation}: ${problem}. The API may have changed, or the spec may have guessed wrong.`,
      { cause }
    );
    this.operation = operation;
  }
};

// ../client/src/generated/scopes.ts
var operationScopes = {
  listWorkspaces: ["workspaces:read"],
  listDashboards: ["dashboards:read"],
  listConnections: ["connections:read"],
  listDatasets: ["datasets:read"],
  getDataset: ["datasets:read"],
  refreshDataset: ["datasets:read", "datasets:write"],
  getSupabaseMonitoring: ["health-reports:read"],
  listHealthReports: ["health-reports:read"],
  createHealthReport: ["health-reports:write"],
  getHealthReport: ["health-reports:read"]
};

// ../client/src/pagination.ts
async function* paginate(operation, fetchPage) {
  const seen = /* @__PURE__ */ new Set();
  let cursor;
  do {
    const page = await fetchPage(cursor);
    if (!Array.isArray(page.data)) {
      throw new DreamResponseError(operation, 'expected a list in "data"');
    }
    yield* page.data;
    cursor = page.nextCursor || void 0;
    if (cursor !== void 0) {
      if (seen.has(cursor)) {
        throw new DreamResponseError(operation, "the same page came back twice");
      }
      seen.add(cursor);
    }
  } while (cursor !== void 0);
}
async function collect(items, max = Number.POSITIVE_INFINITY) {
  const result = [];
  if (max <= 0) return result;
  for await (const item of items) {
    result.push(item);
    if (result.length >= max) break;
  }
  return result;
}

// ../client/src/client.ts
var DEFAULT_BASE_URL = "https://api.dreambase.com/v1";
var RETRY_DELAY_MS = 250;
function createDreamClient(options) {
  const {
    token,
    baseUrl = DEFAULT_BASE_URL,
    timeoutMs = 3e4,
    fetch: send = fetch
  } = options;
  assertSafeUrl(baseUrl);
  const http = createClient({
    baseUrl,
    headers: { "user-agent": "dream-client/0.1.0 (unofficial)" },
    fetch: attempt
  });
  http.use({
    async onRequest({ request }) {
      const value = typeof token === "string" ? token : await callToken(token);
      request.headers.set("authorization", `Bearer ${value}`);
      return request;
    }
  });
  async function attempt(request) {
    const once = (attempted) => send(
      new Request(attempted, {
        signal: AbortSignal.any([
          attempted.signal,
          AbortSignal.timeout(timeoutMs)
        ])
      })
    );
    if (request.method !== "GET") return once(request);
    try {
      const response = await once(request.clone());
      if (response.status < 500) return response;
      await response.body?.cancel();
    } catch (error) {
      if (isTimeout(error)) throw error;
    }
    await sleep(RETRY_DELAY_MS);
    return once(request);
  }
  async function run(operation, call, { write = false } = {}) {
    let result;
    try {
      result = await call();
    } catch (error2) {
      if (error2 instanceof TokenFailure) throw error2.cause;
      if (error2 instanceof SyntaxError) {
        throw new DreamResponseError(operation, "the body is not JSON", error2);
      }
      const timedOut = isTimeout(error2);
      const host = new URL(baseUrl).host;
      throw new DreamNetworkError(
        timedOut ? `${host} did not answer within ${timeoutMs / 1e3}s` : `Could not reach ${host}`,
        { cause: error2, operation, timedOut, mayHaveSucceeded: write }
      );
    }
    const { data, error, response } = result;
    if (!response.ok) throw apiError(operation, response, error);
    if (typeof data !== "object" || data === null) {
      throw new DreamResponseError(operation, "expected a JSON object");
    }
    return data;
  }
  const supabase = (workspace_id, connection_id) => ({
    workspace_id,
    connection_id
  });
  const pageQuery = (cursor, limit) => ({
    ...cursor !== void 0 && { cursor },
    ...limit !== void 0 && { limit }
  });
  return {
    workspaces: {
      list: ({ pageSize } = {}) => paginate(
        "listWorkspaces",
        (cursor) => run(
          "listWorkspaces",
          () => http.GET("/workspaces", {
            params: { query: pageQuery(cursor, pageSize) }
          })
        )
      )
    },
    dashboards: {
      list: (workspaceId, { pageSize } = {}) => paginate(
        "listDashboards",
        (cursor) => run(
          "listDashboards",
          () => http.GET("/workspaces/{workspace_id}/dashboards", {
            params: {
              path: { workspace_id: workspaceId },
              query: pageQuery(cursor, pageSize)
            }
          })
        )
      )
    },
    connections: {
      list: (workspaceId, { pageSize, type } = {}) => paginate(
        "listConnections",
        (cursor) => run(
          "listConnections",
          () => http.GET("/workspaces/{workspace_id}/connections", {
            params: {
              path: { workspace_id: workspaceId },
              query: {
                ...pageQuery(cursor, pageSize),
                ...type !== void 0 && { type }
              }
            }
          })
        )
      )
    },
    datasets: {
      list: (workspaceId, { pageSize } = {}) => paginate(
        "listDatasets",
        (cursor) => run(
          "listDatasets",
          () => http.GET("/workspaces/{workspace_id}/datasets", {
            params: {
              path: { workspace_id: workspaceId },
              query: pageQuery(cursor, pageSize)
            }
          })
        )
      ),
      get: (workspaceId, datasetId) => run(
        "getDataset",
        () => http.GET("/workspaces/{workspace_id}/datasets/{dataset_id}", {
          params: {
            path: { workspace_id: workspaceId, dataset_id: datasetId }
          }
        })
      ),
      /** Re-runs the real source, which may cost money or have side effects. */
      refresh: (workspaceId, datasetId) => run(
        "refreshDataset",
        () => http.POST(
          "/workspaces/{workspace_id}/datasets/{dataset_id}/refresh",
          {
            params: {
              path: { workspace_id: workspaceId, dataset_id: datasetId }
            }
          }
        ),
        { write: true }
      )
    },
    monitoring: {
      /** Reads the latest stored check. It does not start a new one. */
      get: (workspaceId, connectionId, query = {}) => run(
        "getSupabaseMonitoring",
        () => http.GET(
          "/workspaces/{workspace_id}/connections/supabase/{connection_id}/monitoring",
          { params: { path: supabase(workspaceId, connectionId), query } }
        )
      )
    },
    /** @deprecated Replaced by monitoring; see docs/open-questions.md. */
    healthReports: {
      create: (workspaceId, connectionId) => run(
        "createHealthReport",
        () => http.POST(
          "/workspaces/{workspace_id}/connections/supabase/{connection_id}/health-reports",
          { params: { path: supabase(workspaceId, connectionId) } }
        ),
        { write: true }
      ),
      list: (workspaceId, connectionId, { pageSize } = {}) => paginate(
        "listHealthReports",
        (cursor) => run(
          "listHealthReports",
          () => http.GET(
            "/workspaces/{workspace_id}/connections/supabase/{connection_id}/health-reports",
            {
              params: {
                path: supabase(workspaceId, connectionId),
                query: pageQuery(cursor, pageSize)
              }
            }
          )
        )
      ),
      get: (workspaceId, connectionId, reportId) => run(
        "getHealthReport",
        () => http.GET(
          "/workspaces/{workspace_id}/connections/supabase/{connection_id}/health-reports/{report_id}",
          {
            params: {
              path: {
                ...supabase(workspaceId, connectionId),
                report_id: reportId
              }
            }
          }
        )
      )
    }
  };
}
function apiError(operation, response, body) {
  const envelope = typeof body === "object" && body !== null ? body : {};
  const { error, code, details } = envelope;
  return new DreamApiError(
    typeof error === "string" && error ? error : `The API answered with HTTP ${response.status}`,
    {
      status: response.status,
      code: typeof code === "string" ? code : void 0,
      details,
      operation,
      requiredScopes: operationScopes[operation]
    }
  );
}
var TokenFailure = class extends Error {
};
async function callToken(token) {
  try {
    return await token();
  } catch (cause) {
    throw new TokenFailure("The token function failed", { cause });
  }
}
function assertSafeUrl(baseUrl) {
  const url = URL.canParse(baseUrl) ? new URL(baseUrl) : void 0;
  const local = ["localhost", "127.0.0.1", "[::1]"].includes(
    url?.hostname ?? ""
  );
  if (url?.protocol === "https:" || url?.protocol === "http:" && local) {
    return;
  }
  throw new DreamError(
    `Invalid API URL "${baseUrl}". Use https://, or http:// for localhost.`
  );
}
function isTimeout(error) {
  return error instanceof DOMException && error.name === "TimeoutError";
}

// ../client/src/health-reports.ts
import { setTimeout as sleep2 } from "node:timers/promises";
async function startReport({ healthReports }, { workspaceId, connectionId }) {
  try {
    const report = await healthReports.create(workspaceId, connectionId);
    return { report, existing: false };
  } catch (error) {
    if (!(error instanceof DreamApiError) || error.status !== 409) throw error;
    for await (const report of healthReports.list(workspaceId, connectionId)) {
      if (report.status === "generating") return { report, existing: true };
    }
    throw error;
  }
}
var DreamReportTimeoutError = class extends DreamError {
  name = "DreamReportTimeoutError";
};
var DreamReportFailedError = class extends DreamError {
  name = "DreamReportFailedError";
};
async function waitForReport({ healthReports }, { workspaceId, connectionId }, started, { timeoutMs, intervalMs, onPoll }) {
  const { id } = started;
  const begun = Date.now();
  let report = started;
  while (report.status === "generating") {
    if (Date.now() - begun + intervalMs > timeoutMs) {
      throw new DreamReportTimeoutError(
        `Report ${id} was not ready after ${timeoutMs / 1e3}s.`
      );
    }
    await sleep2(intervalMs);
    report = await healthReports.get(workspaceId, connectionId, id);
    onPoll?.(Date.now() - begun);
  }
  if (report.status !== "completed") {
    throw new DreamReportFailedError(
      `Report ${id} ended as "${report.status}", not completed.`
    );
  }
  return report;
}

// src/evaluate.ts
function evaluate(rules, health) {
  const verdicts = [];
  if (rules.minimum !== void 0) {
    verdicts.push(checkMinimum(rules.minimum, health.current));
  }
  if (rules.regression) verdicts.push(checkRegression(health));
  const result = ["failed", "inconclusive"].find(
    (worst) => verdicts.some((verdict2) => verdict2.result === worst)
  );
  return {
    result: result ?? "passed",
    reasons: verdicts.flatMap(({ reasons }) => reasons)
  };
}
var verdict = (result, ...reasons) => ({
  result,
  reasons
});
function checkMinimum(minimum, { score }) {
  if (score === void 0) {
    return verdict("inconclusive", "The score has not been measured.");
  }
  return score < minimum ? verdict("failed", `The score is ${score}, below the minimum of ${minimum}.`) : verdict("passed", `The score is ${score}, and the minimum is ${minimum}.`);
}
function checkRegression({ current, baseline }) {
  if (current.score === void 0) {
    return verdict("inconclusive", "The score has not been measured.");
  }
  if (baseline?.score === void 0) {
    return verdict("inconclusive", "There is no earlier score to compare with.");
  }
  const now = Object.keys(current.categories);
  const before = Object.keys(baseline.categories);
  const shared = now.filter((name) => before.includes(name));
  const comparable = now.length === 0 || before.length === 0 || shared.length === now.length && shared.length === before.length;
  if (comparable) {
    return current.score < baseline.score ? verdict("failed", `The score dropped from ${baseline.score} to ${current.score}.`) : verdict("passed", `The score went from ${baseline.score} to ${current.score}.`);
  }
  const dropped = shared.filter(
    (name) => current.categories[name] < baseline.categories[name]
  );
  return dropped.length > 0 ? verdict("failed", `These categories dropped: ${dropped.join(", ")}.`) : verdict(
    "inconclusive",
    "The two checks measured different categories, so their scores cannot be compared."
  );
}

// src/health.ts
async function readHealth(client, options) {
  if (options.source === "health-report") return fromReport(client, options);
  const health = await fromMonitoring(client, options);
  if (health.current.score !== void 0 || options.source === "monitoring") {
    return health;
  }
  options.log("Monitoring has no score yet, so starting a health report.");
  try {
    const report = await fromReport(client, options);
    report.notes.unshift("Monitoring had no score, so this is a health report.");
    return report;
  } catch (error) {
    if (!(error instanceof DreamError)) throw error;
    health.notes.push(
      `Monitoring had no score, and a health report failed: ${error.message}`
    );
    return health;
  }
}
async function fromMonitoring({ monitoring }, { target, rules, baselineHours }) {
  const { workspaceId, connectionId } = target;
  const now = await monitoring.get(workspaceId, connectionId);
  const health = {
    source: "monitoring",
    current: monitoringSnapshot(now),
    issues: (now.findings ?? []).map((finding) => ({
      severity: finding.severity ?? "unknown",
      title: finding.title ?? finding.key ?? "Untitled finding"
    })),
    notes: [
      "This is the latest stored check. It does not cover changes made since then."
    ]
  };
  if (rules.regression && health.current.score !== void 0) {
    const asOf = new Date(Date.now() - baselineHours * 36e5).toISOString();
    const before = monitoringSnapshot(
      await monitoring.get(workspaceId, connectionId, { asOf })
    );
    const same = before.at !== void 0 && before.at === health.current.at;
    if (before.score !== void 0 && !same) health.baseline = before;
  }
  return health;
}
async function fromReport(client, options) {
  const { target, rules, log } = options;
  const notes = [];
  let { report, existing } = await startReport(client, target);
  if (existing) {
    log(`Report ${report.id} was already running. Waiting to start a new one.`);
    await waitForReport(client, target, report, options);
    ({ report, existing } = await startReport(client, target));
    if (existing) {
      notes.push(
        "Another report kept running, so this one may have started before the job."
      );
    }
  }
  log(`Waiting for report ${report.id}.`);
  const done = await waitForReport(client, target, report, options);
  const health = {
    source: "health-report",
    current: reportSnapshot(done),
    issues: (done.recommendations ?? []).map((item) => ({
      severity: item.priority ?? "unknown",
      title: item.title ?? "Untitled recommendation"
    })),
    reportId: done.id,
    notes: [
      ...notes,
      "Health reports are a legacy Dreambase feature and may stop working."
    ]
  };
  if (rules.regression && health.current.score !== void 0) {
    const previous = await previousReport(client, target, done.id);
    if (previous) health.baseline = previous;
  }
  return health;
}
async function previousReport({ healthReports }, { workspaceId, connectionId }, currentId) {
  const reports = await collect(
    healthReports.list(workspaceId, connectionId),
    100
  );
  return reports.filter(({ id, status }) => id !== currentId && status === "completed").map(reportSnapshot).filter(({ score }) => score !== void 0).sort((a, b) => (b.at ?? "").localeCompare(a.at ?? ""))[0];
}
function monitoringSnapshot(monitoring) {
  const { score, checkedAt, categoryScores } = monitoring;
  return {
    ...typeof score === "number" && { score },
    ...checkedAt && { at: checkedAt },
    categories: measured(categoryScores)
  };
}
function reportSnapshot({ grade, createdAt, scores }) {
  return {
    // Dreambase documents a report grade of 0 as "nothing was measured".
    ...typeof grade === "number" && grade > 0 && { score: grade },
    ...createdAt && { at: createdAt },
    categories: measured(scores)
  };
}
var measured = (scores = {}) => Object.fromEntries(
  Object.entries(scores).filter(([, score]) => typeof score === "number")
);

// src/inputs.ts
var InputError = class extends Error {
};
function readInputs(github) {
  const required = (name, hint) => {
    const value = github.input(name);
    if (!value) throw new InputError(`The "${name}" input is empty. ${hint}`);
    return value;
  };
  return {
    token: required(
      "token",
      "Check that the secret exists. GitHub does not give secrets to pull requests from forks."
    ),
    target: {
      workspaceId: required("workspace-id", "Find it with: dream workspaces list"),
      connectionId: required(
        "connection-id",
        "Find it with: dream connections list"
      )
    },
    rules: parseFailOn(github.input("fail-on") || "regression"),
    source: choice(github, "source", ["auto", "monitoring", "health-report"]),
    baselineHours: positive(github, "baseline-hours", 24),
    failWhenInconclusive: choice(github, "on-inconclusive", ["warn", "fail"]) === "fail",
    timeoutMs: positive(github, "timeout-seconds", 300) * 1e3,
    apiUrl: github.input("api-url") || "https://api.dreambase.com/v1"
  };
}
function parseFailOn(text) {
  const parts = text.toLowerCase().split(/[\s,]+/).filter(Boolean);
  if (parts.length === 1 && parts[0] === "none") return { regression: false };
  const rules = { regression: false };
  for (const part of parts) {
    const score = Number(part);
    if (part === "regression") {
      rules.regression = true;
    } else if (score >= 0 && score <= 100 && rules.minimum === void 0) {
      rules.minimum = score;
    } else {
      throw new InputError(
        `"fail-on" is "${text}". Use a score from 0 to 100, "regression", both as "80, regression", or "none".`
      );
    }
  }
  return rules;
}
function choice(github, name, options) {
  const value = github.input(name) || options[0];
  const match = options.find((option) => option === value);
  if (!match) {
    throw new InputError(`"${name}" is "${value}". Use ${options.join(" or ")}.`);
  }
  return match;
}
function positive(github, name, fallback) {
  const text = github.input(name);
  const value = text ? Number(text) : fallback;
  if (!Number.isFinite(value) || value <= 0) {
    throw new InputError(`"${name}" is "${text}". Use a number above 0.`);
  }
  return value;
}

// src/summary.ts
var MAX_ISSUES = 10;
var HEADINGS = {
  passed: "\u2705 Dreambase health: passed",
  failed: "\u274C Dreambase health: failed",
  inconclusive: "\u26A0\uFE0F Dreambase health: not enough data"
};
var SEVERITY_ORDER = ["critical", "high", "warning", "medium", "low", "note"];
function renderSummary({ result, reasons }, { current, baseline, issues, notes }) {
  const names = /* @__PURE__ */ new Set([
    ...Object.keys(current.categories),
    ...Object.keys(baseline?.categories ?? {})
  ]);
  const row = (label, now, before) => [
    label,
    ...baseline ? [show(before)] : [],
    show(now),
    ...baseline ? [change(now, before)] : []
  ];
  const parts = [
    `## ${HEADINGS[result]}`,
    reasons.map(escape2).join(" "),
    table(baseline ? ["", "Before", "Now", "Change"] : ["", "Now"], [
      row("**Overall**", current.score, baseline?.score),
      ...[...names].map(
        (name) => row(escape2(name), current.categories[name], baseline?.categories[name])
      )
    ])
  ];
  if (issues.length > 0) {
    const rank = ({ severity }) => {
      const index = SEVERITY_ORDER.indexOf(severity.toLowerCase());
      return index === -1 ? SEVERITY_ORDER.length : index;
    };
    const top = issues.toSorted((a, b) => rank(a) - rank(b)).slice(0, MAX_ISSUES);
    parts.push(
      "### Top issues",
      table(
        ["Severity", "Issue"],
        top.map(({ severity, title }) => [escape2(severity), escape2(title)])
      )
    );
    if (issues.length > top.length) {
      parts.push(`And ${issues.length - top.length} more in Dreambase.`);
    }
  }
  const checked = [
    current.at && `Checked ${escape2(current.at)}.`,
    baseline?.at && `Compared with ${escape2(baseline.at)}.`
  ].filter(Boolean);
  parts.push([...checked, ...notes.map(escape2)].join(" "));
  return parts.filter(Boolean).join("\n\n");
}
var show = (score) => score === void 0 ? "not measured" : `${score}`;
function change(now, before) {
  if (now === void 0 || before === void 0) return "";
  const difference = Math.round((now - before) * 10) / 10;
  return difference > 0 ? `+${difference}` : `${difference}`;
}
function table(header, rows) {
  const line = (cells) => `| ${cells.join(" | ")} |`;
  return [line(header), line(header.map(() => "---")), ...rows.map(line)].join("\n");
}
function escape2(text) {
  return text.replace(/\s+/g, " ").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/[\\`*_[\]|~#@]/g, (character) => `&#${character.charCodeAt(0)};`);
}

// src/main.ts
async function main(github, { intervalMs = 3e3 } = {}) {
  try {
    github.mask(github.input("token"));
    const inputs = readInputs(github);
    const client = createDreamClient({
      token: inputs.token,
      baseUrl: inputs.apiUrl
    });
    const health = await readHealth(client, {
      ...inputs,
      intervalMs,
      log: (text) => github.info(text)
    });
    const verdict2 = evaluate(inputs.rules, health);
    const failed = verdict2.result === "failed" || verdict2.result === "inconclusive" && inputs.failWhenInconclusive;
    await github.summary(renderSummary(verdict2, health));
    await github.output("result", verdict2.result);
    await github.output("score", health.current.score);
    await github.output("previous-score", health.baseline?.score);
    await github.output("source", health.source);
    await github.output("checked-at", health.current.at);
    await github.output("report-id", health.reportId);
    const message = verdict2.reasons.join(" ") || 'Nothing to check: fail-on is "none".';
    if (failed) github.annotate("error", message);
    else if (verdict2.result === "inconclusive") github.annotate("warning", message);
    else github.info(message);
    return failed ? 1 : 0;
  } catch (error) {
    github.annotate("error", explain(error));
    return 1;
  }
}
function explain(error) {
  if (error instanceof DreamApiError) {
    const { status, code, message, requiredScopes } = error;
    const what = `Dreambase answered ${status}${code ? ` ${code}` : ""}: ${message}.`;
    const next = {
      401: "The token may have expired. Update the secret.",
      403: `The token needs ${requiredScopes.join(" and ")}, from a workspace owner or admin.`,
      404: "Check workspace-id and connection-id."
    };
    return [what, next[status]].filter(Boolean).join(" ");
  }
  if (error instanceof DreamError || error instanceof InputError) {
    return error.message;
  }
  return `Unexpected error: ${error instanceof Error ? error.message : String(error)}`;
}

// src/index.ts
process.exitCode = await main(
  new GitHub(process.env, (line) => console.log(line))
);
