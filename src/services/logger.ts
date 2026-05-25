import type { LogLevel } from "../types.js";

type LogMeta = Record<string, unknown>;

export type Logger = {
  debug: (message: string, meta?: LogMeta) => void;
  info: (message: string, meta?: LogMeta) => void;
  warn: (message: string, meta?: LogMeta) => void;
  error: (message: string, meta?: LogMeta) => void;
};

function writeLog(level: LogLevel, message: string, meta?: LogMeta): void {
  const payload = JSON.stringify({
    level,
    message,
    ...(meta ?? {})
  });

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

export function createLogger(): Logger {
  return {
    debug(message, meta) {
      writeLog("debug", message, meta);
    },
    info(message, meta) {
      writeLog("info", message, meta);
    },
    warn(message, meta) {
      writeLog("warn", message, meta);
    },
    error(message, meta) {
      writeLog("error", message, meta);
    }
  };
}
