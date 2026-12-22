import "fake-indexeddb/auto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { api, ApiError, OfflineError } from "../src/api/client";
import { cached } from "../src/db/cache";
import { db } from "../src/db/db";
import { submitReport } from "../src/sync/outbox";

function respond(status: number, body?: string, type = "text/html") {
  return Promise.resolve(new Response(body ?? null, { status, headers: { "Content-Type": type } }));
}

/** Página de erro do Cloudflare quando a origem está fora do ar. */
const CLOUDFLARE_523 = "<!DOCTYPE html><html><head><title>Origin is unreachable | 523</title></head></html>";

describe("servidor indisponível conta como offline", () => {
  const fetchMock = vi.fn<typeof fetch>();

  beforeEach(async () => {
    vi.stubGlobal("location", { origin: "http://app.local" });
    vi.stubGlobal("fetch", fetchMock);
    fetchMock.mockReset();
    await db.outbox.clear();
    await db.cache.clear();
  });
  afterEach(() => vi.unstubAllGlobals());

  it.each([500, 502, 503, 504, 520, 521, 522, 523, 524, 525, 530, 408, 429])("status %i", async (status) => {
    fetchMock.mockImplementation(() => respond(status, CLOUDFLARE_523));
    await expect(api("/me")).rejects.toBeInstanceOf(OfflineError);
  });

  it("página HTML no lugar da API (proxy, portal de Wi-Fi) não é resposta", async () => {
    fetchMock.mockImplementation(() => respond(200, "<html>Faça login no Wi-Fi</html>"));
    await expect(api("/me")).rejects.toBeInstanceOf(OfflineError);
  });

  it("recusa da API continua sendo erro de negócio", async () => {
    fetchMock.mockImplementation(() =>
      respond(404, JSON.stringify({ code: "NOT_FOUND", message: "Família não encontrada." }), "application/json"));
    await expect(api("/families/x")).rejects.toMatchObject({ status: 404, code: "NOT_FOUND" });
  });

  it("recusa com página HTML (ex.: 403 de um proxy) vira erro legível, sem quebrar", async () => {
    fetchMock.mockImplementation(() => respond(403, "<html>Forbidden</html>"));
    const error = await api("/me").catch((e: unknown) => e);
    expect(error).toBeInstanceOf(ApiError);
    expect((error as ApiError).message).toBe("Erro 403 ao falar com o servidor.");
  });

  it("com o Cloudflare devolvendo 523, a tela abre com a cópia do aparelho", async () => {
    fetchMock.mockImplementation(() => respond(200, JSON.stringify({ id: "u1" }), "application/json"));
    await cached("me:u1", () => api("/me"));

    fetchMock.mockImplementation(() => respond(523, CLOUDFLARE_523));
    const offline = await cached("me:u1", () => api("/me"));
    expect(offline).toMatchObject({ data: { id: "u1" }, fresh: false });
  });

  it("com o Cloudflare devolvendo 523, o registro de dose fica na fila", async () => {
    fetchMock.mockImplementation(() => respond(523, CLOUDFLARE_523));
    const result = await submitReport({
      familyId: "f1", occurrenceId: "o1", kind: "ADMINISTER", deviceId: "d1", baseVersion: 1,
    });
    expect(result.state).toBe("queued");
  });
});
