import type { LogLevel } from "../types.js";

type LogMeta = Record<string, unknown>;
type LoggerOptions = {
  level?: LogLevel;
};

export type Logger = {
  debug: (message: string, meta?: LogMeta) => void;
  info: (message: string, meta?: LogMeta) => void;
  warn: (message: string, meta?: LogMeta) => void;
  error: (message: string, meta?: LogMeta) => void;
};

const LOG_LEVEL_PRIORITY: Record<LogLevel, number> = {
  debug: 10,
  info: 20,
  warn: 30,
  error: 40
};

function shouldLog(level: LogLevel, minLevel: LogLevel): boolean {
  return LOG_LEVEL_PRIORITY[level] >= LOG_LEVEL_PRIORITY[minLevel];
}

function toSerializableValue(value: unknown, seen: WeakSet<object>): unknown {
  if (typeof value === "bigint") {
    return value.toString();
  }

  if (value instanceof Error) {
    return {
      name: value.name,
      message: value.message,
      stack: value.stack
    };
  }

  if (typeof value === "function") {
    return `[Function ${value.name || "anonymous"}]`;
  }

  if (typeof value === "symbol") {
    return value.toString();
  }

  if (!value || typeof value !== "object") {
    return value;
  }

  if (seen.has(value)) {
    return "[Circular]";
  }

  seen.add(value);
  return value;
}

function sanitizeMeta(meta?: LogMeta): LogMeta {
  if (!meta) {
    return {};
  }

  const { level: _level, message: _message, ...rest } = meta;
  return rest;
}

function serializeLogEntry(level: LogLevel, message: string, meta?: LogMeta): string {
  const safeMeta = sanitizeMeta(meta);
  const seen = new WeakSet<object>();

  return JSON.stringify(
    {
      ...safeMeta,
      level,
      message
    },
    (_key, value) => toSerializableValue(value, seen)
  );
}

function writeLog(minLevel: LogLevel, level: LogLevel, message: string, meta?: LogMeta): void {
  if (!shouldLog(level, minLevel)) {
    return;
  }

  const payload = serializeLogEntry(level, message, meta);

  if (level === "error") {
    console.error(payload);
    return;
  }

  if (level === "warn") {
    console.warn(payload);
    return;
  }

  console.log(payload);
}

export function createLogger(options: LoggerOptions = {}): Logger {
  const minLevel = options.level ?? "info";

  return {
    debug(message, meta) {
      writeLog(minLevel, "debug", message, meta);
    },
    info(message, meta) {
      writeLog(minLevel, "info", message, meta);
    },
    warn(message, meta) {
      writeLog(minLevel, "warn", message, meta);
    },
    error(message, meta) {
      writeLog(minLevel, "error", message, meta);
    }
  };
}
