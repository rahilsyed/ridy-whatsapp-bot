import { AsyncLocalStorage } from "async_hooks";

// Per-request context. accessLog() opens it, and everything that runs inside
// the request (including waitUntil() work started from the handler) can read
// it, so every log line carries the request id without passing it around.

export interface LogContext {
  requestId: string;
}

export const logContext = new AsyncLocalStorage<LogContext>();

export const getRequestId = (): string | undefined => logContext.getStore()?.requestId;
