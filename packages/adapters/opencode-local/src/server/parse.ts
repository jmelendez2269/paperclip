import { asNumber, asString, parseJson, parseObject } from "@paperclipai/adapter-utils/server-utils";

function errorText(value: unknown): string {
  if (typeof value === "string") return value;
  const rec = parseObject(value);
  const message = asString(rec.message, "").trim();
  if (message) return message;
  const data = parseObject(rec.data);
  const nestedMessage = asString(data.message, "").trim();
  if (nestedMessage) return nestedMessage;
  const name = asString(rec.name, "").trim();
  if (name) return name;
  const code = asString(rec.code, "").trim();
  if (code) return code;
  try {
    return JSON.stringify(rec);
  } catch {
    return "";
  }
}

export function parseOpenCodeJsonl(stdout: string) {
  let sessionId: string | null = null;
  const messages: string[] = [];
  const errors: string[] = [];
  const usage = {
    inputTokens: 0,
    cachedInputTokens: 0,
    outputTokens: 0,
  };
  let costUsd = 0;

  for (const rawLine of stdout.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line) continue;

    const event = parseJson(line);
    if (!event) continue;

    const currentSessionId = asString(event.sessionID, "").trim();
    if (currentSessionId) sessionId = currentSessionId;

    const type = asString(event.type, "");

    if (type === "text") {
      const part = parseObject(event.part);
      const text = asString(part.text, "").trim();
      if (text) messages.push(text);
      continue;
    }

    if (type === "step_finish") {
      const part = parseObject(event.part);
      const tokens = parseObject(part.tokens);
      const cache = parseObject(tokens.cache);
      usage.inputTokens += asNumber(tokens.input, 0);
      usage.cachedInputTokens += asNumber(cache.read, 0);
      usage.outputTokens += asNumber(tokens.output, 0) + asNumber(tokens.reasoning, 0);
      costUsd += asNumber(part.cost, 0);
      continue;
    }

    if (type === "tool_use") {
      const part = parseObject(event.part);
      const state = parseObject(part.state);
      if (asString(state.status, "") === "error") {
        const text = asString(state.error, "").trim();
        if (text) errors.push(text);
      }
      continue;
    }

    if (type === "error") {
      const text = errorText(event.error ?? event.message).trim();
      if (text) errors.push(text);
      continue;
    }
  }

  return {
    sessionId,
    summary: messages.join("\n\n").trim(),
    usage,
    costUsd,
    errorMessage: errors.length > 0 ? errors.join("\n") : null,
  };
}

export function isOpenCodeUnknownSessionError(stdout: string, stderr: string): boolean {
  const haystack = `${stdout}\n${stderr}`
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean)
    .join("\n");

  return /unknown\s+session|session\b.*\bnot\s+found|resource\s+not\s+found:.*[\\/]session[\\/].*\.json|notfounderror|no session/i.test(
    haystack,
  );
}

const THROTTLE_PATTERNS = [
  /request\s+rate\s+increased\s+too\s+quickly/i,
  /\bprovider_unavailable\b/i,
  /\brate\s*limit(?:ed|ing)?\b/i,
  /\btoo\s+many\s+requests\b/i,
  /\bstatus\s*[:=]?\s*429\b/i,
  /\bhttp\s*429\b/i,
  /\bthrottl(?:e|ed|ing)\b/i,
];

function inferThrottleProvider(text: string): string | null {
  if (/\balibaba\b/i.test(text)) return "alibaba";
  if (/\bdashscope\b/i.test(text)) return "dashscope";
  const fromProvider = text.match(/\bfrom\s+([a-z0-9._-]{2,})\b/i)?.[1];
  if (fromProvider) return fromProvider.toLowerCase();
  return null;
}

export function detectOpenCodeProviderThrottle(
  stdout: string,
  stderr: string,
  parsedError: string | null | undefined,
): { isThrottle: boolean; provider: string | null; reason: string | null } {
  const chunks = [parsedError ?? "", stdout, stderr]
    .map((value) => value.trim())
    .filter(Boolean);
  const haystack = chunks.join("\n");
  if (!haystack) {
    return { isThrottle: false, provider: null, reason: null };
  }

  const matched = THROTTLE_PATTERNS.find((pattern) => pattern.test(haystack));
  if (!matched) {
    return { isThrottle: false, provider: null, reason: null };
  }

  const reason =
    haystack
      .split(/\r?\n/)
      .map((line) => line.trim())
      .find((line) => matched.test(line)) ?? "provider_throttle_detected";

  return {
    isThrottle: true,
    provider: inferThrottleProvider(haystack),
    reason,
  };
}
