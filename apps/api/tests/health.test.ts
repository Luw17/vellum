import { describe, expect, it } from "vitest";
import { buildServer } from "../src/server.js";

describe("GET /health", () => {
  it("returns ok with core version", async () => {
    const app = buildServer({ persistPath: null, logger: false });
    const response = await app.inject({
      method: "GET",
      url: "/health",
    });

    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual({
      status: "ok",
      service: "vellum-api",
      coreVersion: "0.1.0",
    });

    await app.close();
  });
});
