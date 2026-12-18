import crypto from "crypto";
import { Request, Response, NextFunction } from "express";
import { logContext } from "./context";
import { dateTime, edgeLocation, headerOnce, strictField } from "./format";

// CloudFront-style access log: one tab-separated line per request, fields in
// the same order as CloudFront standard logs. It also opens the request's log
// context, so mount it before every other middleware.
// Disable the lines (not the request id) with ACCESS_LOG=false.

const FIELDS = [
  "date",
  "time",
  "x-edge-location",
  "sc-bytes",
  "c-ip",
  "cs-method",
  "cs(Host)",
  "cs-uri-stem",
  "sc-status",
  "cs(Referer)",
  "cs(User-Agent)",
  "cs-uri-query",
  "x-edge-request-id",
  "cs-protocol",
  "cs-bytes",
  "time-taken",
];

// Query params whose values must never reach the logs.
const SECRET_PARAMS = new Set(["hub.verify_token", "access_token", "token"]);

const printHeader = headerOnce(FIELDS);

function maskQuery(query: string): string {
  if (!query) return "";
  const params = new URLSearchParams(query);
  for (const key of params.keys()) {
    if (SECRET_PARAMS.has(key)) params.set(key, "***");
  }
  return params.toString().replace(/%2A/g, "*");
}

function clientIp(req: Request): string | undefined {
  const fwd = req.get("x-forwarded-for");
  return fwd ? fwd.split(",")[0].trim() : req.socket.remoteAddress;
}

export function accessLog(req: Request, res: Response, next: NextFunction) {
  const start = process.hrtime.bigint();
  const requestId = req.get("x-request-id") || crypto.randomUUID();
  res.setHeader("x-request-id", requestId);

  if (process.env.ACCESS_LOG !== "false") {
    res.on("finish", () => {
      printHeader();
      const [date, time] = dateTime();
      const [stem, query = ""] = req.originalUrl.split("?");
      const seconds = Number(process.hrtime.bigint() - start) / 1e9;

      const line = [
        date,
        time,
        edgeLocation(),
        res.getHeader("content-length") ?? 0,
        clientIp(req),
        req.method,
        req.get("host"),
        stem,
        res.statusCode,
        req.get("referer"),
        req.get("user-agent"),
        maskQuery(query),
        requestId,
        req.get("x-forwarded-proto") || req.protocol,
        req.get("content-length") ?? 0,
        seconds.toFixed(3),
      ].map(strictField);

      console.log(line.join("\t"));
    });
  }

  logContext.run({ requestId }, next);
}
