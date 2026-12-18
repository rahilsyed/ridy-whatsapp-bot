import { getRequestId } from "./context";
import { dateTime, edgeLocation, headerOnce, textField } from "./format";

// App logs in CloudFront style: one tab-separated line per call.
//
//   logging.info("server started", { port });
//   const log = logging.getLogger("webhook");
//   log.error("processing failed", err);
//
// LOG_LEVEL = debug | info | warn | error
//   (default: debug locally, info on Vercel)

export type Level = "debug" | "info" | "warn" | "error";

const RANK: Record<Level, number> = { debug: 10, info: 20, warn: 30, error: 40 };

const FIELDS = [
  "date",
  "time",
  "x-edge-location",
  "x-log-level",
  "x-edge-request-id",
  "x-log-tag",
  "x-log-message",
  "x-log-data",
];

// Values of these keys are replaced with "***" anywhere in logged data.
const SECRET_KEY = /token|authorization|password|secret|client.?key|cookie/i;

const printHeader = headerOnce(FIELDS);

// Read lazily: dotenv may load after this module is first imported.
function minLevel(): Level {
  const v = process.env.LOG_LEVEL?.toLowerCase();
  if (v && v in RANK) return v as Level;
  return process.env.VERCEL ? "info" : "debug";
}

const enabled = (level: Level) => RANK[level] >= RANK[minLevel()];

// Errors (axios errors included) become small plain objects. Axios errors are
// never serialized whole: their config holds the Authorization header.
function errorInfo(err: any): Record<string, unknown> {
  const info: Record<string, unknown> = { name: err.name, message: err.message };
  if (err.code) info.code = err.code;
  if (err.isAxiosError) {
    info.method = err.config?.method?.toUpperCase();
    info.url = [err.config?.baseURL, err.config?.url].filter(Boolean).join("");
    info.status = err.response?.status;
    info.response = err.response?.data;
  }
  if (enabled("debug") && err.stack) info.stack = err.stack;
  return info;
}

function serialize(data: unknown): string | undefined {
  if (data === undefined) return undefined;
  if (typeof data === "string") return data;
  try {
    return JSON.stringify(data, function (this: any, key, value) {
      const raw = this[key]; // the value before toJSON() ran
      if (key && SECRET_KEY.test(key) && raw != null) return "***";
      if (raw instanceof Error) return errorInfo(raw);
      if (typeof raw === "bigint") return raw.toString();
      return value;
    });
  } catch {
    return String(data); // circular structures etc.
  }
}

function write(level: Level, tag: string, message: string, data?: unknown) {
  if (!enabled(level)) return;
  printHeader();

  const [date, time] = dateTime();
  const line = [
    date,
    time,
    edgeLocation(),
    level.toUpperCase(),
    getRequestId(),
    tag,
    message,
    serialize(data),
  ]
    .map(textField)
    .join("\t");

  // Separate streams so Vercel marks warn/error lines with the right severity.
  if (level === "error") console.error(line);
  else if (level === "warn") console.warn(line);
  else console.log(line);
}

export interface Logger {
  debug(message: string, data?: unknown): void;
  info(message: string, data?: unknown): void;
  warn(message: string, data?: unknown): void;
  error(message: string, data?: unknown): void;
  isEnabled(level: Level): boolean;
}

function createLogger(tag: string): Logger {
  return {
    debug: (message, data) => write("debug", tag, message, data),
    info: (message, data) => write("info", tag, message, data),
    warn: (message, data) => write("warn", tag, message, data),
    error: (message, data) => write("error", tag, message, data),
    isEnabled: enabled,
  };
}

const loggers = new Map<string, Logger>();

// Named logger: its tag fills the x-log-tag column, e.g. getLogger("webhook").
export function getLogger(tag: string): Logger {
  let logger = loggers.get(tag);
  if (!logger) loggers.set(tag, (logger = createLogger(tag)));
  return logger;
}

export const logging = Object.assign(getLogger("app"), { getLogger });
