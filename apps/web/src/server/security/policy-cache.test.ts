import { beforeEach, describe, expect, it, vi } from "vitest";

import {
  clearPolicyCache,
  POLICY_FRESH_MS,
  POLICY_STALE_MS,
  withPolicyCache,
} from "./policy-cache";

describe("withPolicyCache", () => {
  beforeEach(() => clearPolicyCache());

  it("serves fresh snapshots without reloading", async () => {
    const load = vi.fn(async () => ({ ok: true }));
    let now = 1_000;
    await withPolicyCache("s1", load, () => now);
    now += POLICY_FRESH_MS - 1;
    await expect(withPolicyCache("s1", load, () => now)).resolves.toEqual({
      ok: true,
    });
    expect(load).toHaveBeenCalledTimes(1);
  });

  it("retries a transient failure once", async () => {
    const load = vi
      .fn<() => Promise<string>>()
      .mockRejectedValueOnce(new Error("connection terminated"))
      .mockResolvedValueOnce("policy");
    await expect(withPolicyCache("s1", load)).resolves.toBe("policy");
    expect(load).toHaveBeenCalledTimes(2);
  });

  it("serves stale-if-error, then fails closed past the stale window", async () => {
    let now = 1_000;
    await withPolicyCache("s1", async () => "policy", () => now);
    const failing = async (): Promise<string> => {
      throw new Error("connection terminated");
    };
    now += POLICY_FRESH_MS + 1;
    await expect(withPolicyCache("s1", failing, () => now)).resolves.toBe(
      "policy",
    );
    now += POLICY_STALE_MS;
    await expect(withPolicyCache("s1", failing, () => now)).rejects.toThrow(
      "connection terminated",
    );
  });

  it("propagates errors with no snapshot", async () => {
    await expect(
      withPolicyCache("missing", async () => {
        throw new Error("down");
      }),
    ).rejects.toThrow("down");
  });
});
