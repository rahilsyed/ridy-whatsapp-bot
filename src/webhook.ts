import crypto from "crypto";
import { Request, Response, NextFunction, Router } from "express";
import { isDuplicateMessage } from "./store/sessionStore";
import { handleMessage } from "./flows/bookingFlow";
import { waitUntil } from "@vercel/functions";
import { getLogger } from "./logging";

const log = getLogger("webhook");
const router = Router();


function verifySignature(req: Request, res: Response, next: NextFunction) {
  log.debug("verifying signature");

  const signature = req.get("x-hub-signature-256");
  const appSecret = process.env.META_APP_SECRET;

  if (!appSecret) {
    log.error("META_APP_SECRET is not set — refusing request");
    return res.sendStatus(500);
  }

  if (!signature) {
    log.warn("missing x-hub-signature-256 header");
    return res.sendStatus(401);
  }

  const expected = `sha256=${crypto
    .createHmac("sha256", appSecret)
    .update((req as any).rawBody || Buffer.alloc(0))
    .digest("hex")}`;

  const a = Buffer.from(signature);
  const b = Buffer.from(expected);

  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
    log.warn("signature mismatch");
    return res.sendStatus(401);
  }

  next();
}
// Verification
router.get("/", (req: Request, res: Response) => {
  
  if (req.query["hub.verify_token"] === process.env.VERIFY_TOKEN) {
    log.info("webhook verified");
    return res.send(req.query["hub.challenge"]);
  }
  log.warn("webhook verification failed: verify token mismatch");
  res.sendStatus(403);
});

router.get("/health", (req :Request, res:Response) => {
    if(req){
        res.send("ok");
    }
});


router.post("/", verifySignature, async (req:Request, res:Response) => {
  const entry = req.body.entry?.[0];
  const msg = entry?.changes?.[0]?.value?.messages?.[0];

  // Always ack quickly so Meta doesn't redeliver.
  res.sendStatus(200);

  // Status updates (sent/delivered/read) have no message — nothing to do.
  if (!msg) return;

  // The business number that received this message; PHONE_NUMBER_ID must match it.
  log.info("message received", {
    entryId: entry?.id,
    metadata: entry?.changes?.[0]?.value?.metadata,
    messageId: msg.id,
    type: msg.type,
  });

  // On Vercel, keep the function alive until processing finishes.
  waitUntil(
    (async () => {
      try {
        if (await isDuplicateMessage(msg.id)) {
          log.info("duplicate delivery, skipping", { messageId: msg.id });
          return;
        }
        await handleMessage(msg.from, msg);
      } catch (err: any) {
        log.error("message processing failed", err);
      }
    })(),
  );
});
export default router
