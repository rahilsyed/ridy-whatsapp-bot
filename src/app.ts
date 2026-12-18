// src/app.js
import 'dotenv/config'
import express, { NextFunction, Request, Response } from 'express';
import webhook from './webhook'
import { accessLog, logging } from './logging'

const app = express();
// First: opens the per-request log context and writes the access log line.
app.use(accessLog);
app.use(
  express.json({
    verify: (req: any, _res, buf) => {
      req.rawBody = buf;
    },
  }),
);

app.use("/webhook", webhook);

// Anything thrown in a route (Express 5 also catches rejected promises).
app.use((err: any, req: Request, res: Response, _next: NextFunction) => {
  const status = err?.status || err?.statusCode || 500;
  // 4xx (e.g. malformed JSON) is the client's fault: warn, don't error.
  const log = status < 500 ? logging.warn : logging.error;
  log(`unhandled error on ${req.method} ${req.path}`, err);
  if (!res.headersSent) res.sendStatus(status);
});

if (!process.env.VERCEL) {
  app.listen(process.env.PORT, () => {
    logging.info("server running", { port: process.env.PORT });
  });
}

// Vercel imports the app instead of running listen().
export default app;
