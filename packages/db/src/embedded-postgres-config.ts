import { existsSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";

function desiredDynamicSharedMemoryType(platform: NodeJS.Platform): "posix" | "windows" {
  return platform === "win32" ? "windows" : "posix";
}

export function normalizeEmbeddedPostgresConfigForPlatform(
  dataDir: string,
  platform: NodeJS.Platform = process.platform,
): { updated: boolean; configPath: string } {
  const configPath = path.resolve(dataDir, "postgresql.conf");
  if (!existsSync(configPath)) {
    return { updated: false, configPath };
  }

  const desiredValue = desiredDynamicSharedMemoryType(platform);
  const original = readFileSync(configPath, "utf8");
  const updated = original.replace(
    /^(\s*dynamic_shared_memory_type\s*=\s*)([^#\r\n]+)(\s*(?:#.*)?)$/m,
    (_, prefix: string, rawValue: string, suffix: string) => {
      const currentValue = rawValue.trim().replace(/^['"]|['"]$/g, "").toLowerCase();
      if (currentValue === desiredValue) {
        return `${prefix}${rawValue}${suffix}`;
      }
      return `${prefix}${desiredValue}${suffix}`;
    },
  );

  if (updated === original) {
    return { updated: false, configPath };
  }

  writeFileSync(configPath, updated, "utf8");
  return { updated: true, configPath };
}