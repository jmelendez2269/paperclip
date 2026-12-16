import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { normalizeEmbeddedPostgresConfigForPlatform } from "./embedded-postgres-config.js";

const tempDirs: string[] = [];

afterEach(() => {
  for (const dir of tempDirs.splice(0)) {
    try {
      rmSync(dir, { recursive: true, force: true });
    } catch {
      // Ignore cleanup failures in temp dirs.
    }
  }
});

function createConfigFile(contents: string): string {
  const dir = mkdtempSync(path.join(os.tmpdir(), "paperclip-embedded-postgres-config-"));
  tempDirs.push(dir);
  writeFileSync(path.join(dir, "postgresql.conf"), contents, "utf8");
  return dir;
}

describe("normalizeEmbeddedPostgresConfigForPlatform", () => {
  it("rewrites Linux dynamic shared memory config for Windows", () => {
    const dataDir = createConfigFile("dynamic_shared_memory_type = posix\n");

    const result = normalizeEmbeddedPostgresConfigForPlatform(dataDir, "win32");

    expect(result.updated).toBe(true);
    expect(readFileSync(path.join(dataDir, "postgresql.conf"), "utf8")).toContain(
      "dynamic_shared_memory_type = windows",
    );
  });

  it("leaves already-correct config unchanged", () => {
    const dataDir = createConfigFile("dynamic_shared_memory_type = windows\n");

    const result = normalizeEmbeddedPostgresConfigForPlatform(dataDir, "win32");

    expect(result.updated).toBe(false);
    expect(readFileSync(path.join(dataDir, "postgresql.conf"), "utf8")).toBe(
      "dynamic_shared_memory_type = windows\n",
    );
  });
});