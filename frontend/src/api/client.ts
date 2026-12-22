/** Erro de negócio devolvido pela API ({ code, message, details }). */
export class ApiError extends Error {
  readonly status: number;
  readonly code: string;
  readonly details: Record<string, unknown> | null;

  constructor(status: number, code: string, message: string, details: Record<string, unknown> | null) {
    super(message);
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

/** Sem conexão com a API (rede ausente ou servidor fora do ar). */
export class OfflineError extends Error {
  constructor() {
    super("Sem conexão com o servidor.");
  }
}

type TokenProvider = () => Promise<string | null>;
let tokenProvider: TokenProvider = async () => null;

export function setTokenProvider(provider: TokenProvider) {
  tokenProvider = provider;
}

export interface RequestOptions {
  method?: "GET" | "POST" | "PUT" | "DELETE";
  body?: unknown;
  query?: Record<string, string | number | undefined | null>;
  headers?: Record<string, string>;
}

export async function api<T>(path: string, options: RequestOptions = {}): Promise<T> {
  const url = new URL("/api" + path, location.origin);
  for (const [key, value] of Object.entries(options.query ?? {})) {
    if (value !== undefined && value !== null && value !== "") url.searchParams.set(key, String(value));
  }
  const headers: Record<string, string> = { Accept: "application/json", ...options.headers };
  const token = await tokenProvider();
  if (token) headers.Authorization = `Bearer ${token}`;
  if (options.body !== undefined) headers["Content-Type"] = "application/json";

  let response: Response;
  try {
    response = await fetch(url, {
      method: options.method ?? "GET",
      headers,
      body: options.body === undefined ? undefined : JSON.stringify(options.body),
    });
  } catch {
    throw new OfflineError();
  }
  // Servidor indisponível: temporário. O app usa a cópia do aparelho e a fila
  // tenta de novo depois. Vale para todo 5xx, inclusive os de proxies e CDNs
  // na frente da API (ex.: 520–530 do Cloudflare quando a origem está fora do
  // ar); a API não guarda o resultado de um 5xx, então o reenvio é seguro.
  if (isTemporary(response.status)) {
    throw new OfflineError();
  }
  if (response.status === 204) return undefined as T;
  const text = await response.text();
  let data: any;
  try {
    data = text ? JSON.parse(text) : undefined;
  } catch {
    // Página HTML no lugar da API (proxy, CDN, portal de Wi-Fi): o servidor
    // não foi alcançado de verdade. Sucesso assim não é resposta da API.
    if (response.ok) throw new OfflineError();
    data = undefined;
  }
  if (!response.ok) {
    if (response.status === 401) {
      throw new ApiError(401, "UNAUTHORIZED", "Sua sessão expirou. Entre novamente.", null);
    }
    const message =
      data?.message ??
      (data?.violations?.[0]?.message as string | undefined) ??
      `Erro ${response.status} ao falar com o servidor.`;
    throw new ApiError(response.status, data?.code ?? "HTTP_" + response.status, message, data?.details ?? null);
  }
  return data as T;
}

/** Status que indicam servidor indisponível no momento, e não recusa do pedido. */
export function isTemporary(status: number): boolean {
  return status === 408 || status === 429 || status >= 500;
}

/** Erro com mensagem já pronta para a pessoa (ex.: recusa do navegador). */
export class UserError extends Error {}

export function errorMessage(error: unknown): string {
  if (error instanceof ApiError || error instanceof OfflineError || error instanceof UserError) return error.message;
  return "Algo deu errado. Tente novamente.";
}
