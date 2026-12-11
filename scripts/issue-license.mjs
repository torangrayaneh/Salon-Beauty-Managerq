import crypto from "node:crypto";
import fs from "node:fs";

const [deviceId, phone, owner] = process.argv.slice(2);
if (!deviceId || !phone || !owner) {
  console.error("Usage: node scripts/issue-license.mjs <device-id> <manager-phone> <owner-name>");
  process.exit(2);
}
const privateKey = process.env.SALON_LICENSE_PRIVATE_KEY;
if (!privateKey) {
  console.error("Set SALON_LICENSE_PRIVATE_KEY to the PEM private key. Never commit or share that key.");
  process.exit(2);
}
const payload = { deviceId, phone, owner, issuedAt: new Date().toISOString() };
const payloadB64 = Buffer.from(JSON.stringify(payload), "utf8").toString("base64url");
const signature = crypto.sign(null, Buffer.from(payloadB64, "ascii"), privateKey).toString("base64");
console.log("SALON1." + payloadB64 + "." + signature);
