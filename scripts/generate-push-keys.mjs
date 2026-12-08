import { URL } from "node:url";
import { Buffer } from "node:buffer";
import { createECDH, randomBytes } from "node:crypto";
import { writeFileSync } from "node:fs";
import process from "node:process";

const [
  path = "worker/.dev.vars",
  origin = "http://localhost:4173",
  subject = "mailto:owner@example.com",
] = process.argv.slice(2);
const parsed = new URL(origin);
if (parsed.origin !== origin || !/^mailto:[^\s=@]+@[^\s=@]+$/.test(subject))
  throw new Error("Expected an origin and a valid mailto contact");
const pair = createECDH("prime256v1");
pair.generateKeys();
const secret = pair.getPrivateKey();
const padded = Buffer.concat([Buffer.alloc(32 - secret.length), secret]);
writeFileSync(
  path,
  [
    `APP_ORIGIN=${origin}`,
    `VAPID_SUBJECT=${subject}`,
    `VAPID_PUBLIC_KEY=${pair.getPublicKey().toString("base64url")}`,
    `VAPID_PRIVATE_KEY=${padded.toString("base64url")}`,
    `RATE_LIMIT_SECRET=${randomBytes(32).toString("base64url")}`,
    "",
  ].join("\n"),
  { mode: 0o600, flag: "wx" },
);
process.stdout.write(`Created private key file: ${path}\n`);
