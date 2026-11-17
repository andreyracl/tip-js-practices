export class ApiError extends Error {
  constructor(message, {
    kind,
    status = null,
    code = null,
    details = null,
    url = null,
    cause,
  } = {}) {
    super(message, cause === undefined ? undefined : { cause });
    this.name = "ApiError";
    this.kind = kind;
    this.status = status;
    this.code = code;
    this.details = details;
    this.url = url;
  }
}

function parseBaseUrl(baseUrl) {
  if (typeof baseUrl !== "string" || baseUrl.trim() === "") {
    throw new TypeError("baseUrl должен быть непустой строкой");
  }

  let url;
  try {
    url = new URL(baseUrl);
  } catch {
    throw new TypeError("baseUrl должен быть абсолютным адресом");
  }

  if (url.protocol !== "http:" && url.protocol !== "https:") {
    throw new TypeError("baseUrl должен использовать http или https");
  }
  if (url.search !== "" || url.hash !== "") {
    throw new TypeError("baseUrl не должен содержать query и hash");
  }

  return url;
}

const ALLOWED_METHODS = new Set(["GET", "POST", "PATCH", "DELETE"]);

function isPlainObject(value) {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function isPositiveSafeInteger(value) {
  return Number.isSafeInteger(value) && value > 0;
}

export function buildUrl(baseUrl, path, query = {}) {
  const base = parseBaseUrl(baseUrl);

  if (typeof path !== "string" || path.replace(/^\/+|\/+$/g, "") === "") {
    throw new TypeError("path должен быть непустым относительным путём");
  }
  if (!isPlainObject(query)) {
    throw new TypeError("query должен быть обычным объектом");
  }

  const basePath = base.pathname.replace(/\/+$/, "");
  const relativePath = path.replace(/^\/+|\/+$/g, "");
  const url = new URL(`${base.origin}${basePath}/${relativePath}`);

  for (const [key, value] of Object.entries(query)) {
    if (value === undefined || value === null || value === "") continue;
    url.searchParams.append(key, String(value));
  }

  return url.toString();
}

function isJsonContentType(contentType) {
  if (typeof contentType !== "string") return false;
  const mediaType = contentType.split(";")[0].trim().toLowerCase();
  return mediaType === "application/json" || mediaType.endsWith("+json");
}

async function readErrorPayload(response) {
  if (!isJsonContentType(response.headers.get("content-type"))) return null;
  try {
    return await response.json();
  } catch {
    return null;
  }
}

async function createHttpError(response, url) {
  const payload = await readErrorPayload(response);
  const apiError = isPlainObject(payload?.error) ? payload.error : null;
  const fallback = `Сервер вернул ошибку HTTP ${response.status}`;

  return new ApiError(
    typeof apiError?.message === "string" && apiError.message !== ""
      ? apiError.message
      : fallback,
    {
      kind: "http",
      status: response.status,
      code: typeof apiError?.code === "string" ? apiError.code : null,
      details: apiError?.details ?? null,
      url,
    },
  );
}

export function createApiClient({
  baseUrl,
  fetchFn = globalThis.fetch,
  timeoutMs = 3000,
} = {}) {
  const normalizedBaseUrl = parseBaseUrl(baseUrl).toString();

  if (typeof fetchFn !== "function") {
    throw new TypeError("fetchFn должен быть функцией");
  }
  if (!isPositiveSafeInteger(timeoutMs)) {
    throw new TypeError("timeoutMs должен быть положительным целым числом");
  }

  async function requestJson(path, {
    method = "GET",
    query = {},
    body,
    signal,
    timeoutMs: requestTimeoutMs = timeoutMs,
  } = {}) {
    const normalizedMethod = typeof method === "string" ? method.toUpperCase() : "";
    if (!ALLOWED_METHODS.has(normalizedMethod)) {
      throw new TypeError(`Метод ${method} не поддерживается`);
    }
    if (normalizedMethod === "GET" && body !== undefined) {
      throw new TypeError("GET-запрос не может содержать тело");
    }
    if (!isPositiveSafeInteger(requestTimeoutMs)) {
      throw new TypeError("timeoutMs должен быть положительным целым числом");
    }
    if (signal !== undefined && !(signal instanceof AbortSignal)) {
      throw new TypeError("signal должен быть AbortSignal");
    }

    const url = buildUrl(normalizedBaseUrl, path, query);
    const headers = { Accept: "application/json" };
    const init = { method: normalizedMethod, headers };
    if (body !== undefined) {
      headers["Content-Type"] = "application/json";
      init.body = JSON.stringify(body);
    }
    const timeoutSignal = AbortSignal.timeout(requestTimeoutMs);
    const combinedSignal = signal
      ? AbortSignal.any([signal, timeoutSignal])
      : timeoutSignal;

    let response;
    try {
      response = await fetchFn(url, { ...init, signal: combinedSignal });
    } catch (error) {
      if (signal?.aborted) {
        throw new ApiError("Запрос отменён.", { kind: "aborted", url, cause: error });
      }
      if (timeoutSignal.aborted) {
        throw new ApiError(
          `Превышено время ожидания ответа (${requestTimeoutMs} мс).`,
          { kind: "timeout", url, cause: error },
        );
      }
      throw new ApiError("Сервер недоступен: сетевая ошибка.", {
        kind: "network",
        url,
        cause: error,
      });
    }

    if (!(response instanceof Response)) {
      throw new ApiError("fetchFn вернул значение, не являющееся Response.", {
        kind: "invalid-response",
        url,
      });
    }

    if (!response.ok) {
      throw await createHttpError(response, url);
    }

    if (response.status === 204) {
      return null;
    }

    const contentType = response.headers.get("content-type");
    if (!isJsonContentType(contentType)) {
      throw new ApiError(
        `Ожидался JSON, получен Content-Type: ${contentType ?? "отсутствует"}.`,
        { kind: "invalid-response", status: response.status, url },
      );
    }

    try {
      return await response.json();
    } catch (error) {
      throw new ApiError("Сервер вернул повреждённый JSON.", {
        kind: "invalid-response",
        status: response.status,
        url,
        cause: error,
      });
    }
  }

  return { requestJson };
}
