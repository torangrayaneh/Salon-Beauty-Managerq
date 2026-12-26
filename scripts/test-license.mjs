import assert from "node:assert/strict";
import crypto from "node:crypto";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import path from "node:path";

const here = path.dirname(fileURLToPath(import.meta.url));
const { publicKey, privateKey } = crypto.generateKeyPairSync("rsa", {
  modulusLength: 2048,
  publicKeyEncoding: { type: "spki", format: "pem" },
  privateKeyEncoding: { type: "pkcs8", format: "pem" }
});
const result = spawnSync(process.execPath, [path.join(here, "issue-license.mjs"), "test-device-12345678", "09123456789", "Nobtik Test"], {
  encoding: "utf8",
  env: { ...process.env, SALON_LICENSE_PRIVATE_KEY: privateKey, SALON_LICENSE_PUBLIC_KEY_B64: crypto.createPublicKey(publicKey).export({ type: "spki", format: "der" }).toString("base64") }
});
assert.equal(result.status, 0, result.stderr || "issuer exited unsuccessfully");
const license = result.stdout.trim();
assert.ok(license.startsWith("SALON2:"), "license must use SALON2 format");
const [payloadB64, signatureB64, extra] = license.slice("SALON2:".length).split(".");
assert.ok(payloadB64 && signatureB64 && !extra, "license parts are malformed");
const payloadText = Buffer.from(payloadB64, "base64url").toString("utf8");
const payload = JSON.parse(payloadText);
const signature = Buffer.from(signatureB64, "base64url");
assert.equal(crypto.verify("RSA-SHA256", Buffer.from(payloadText, "utf8"), publicKey, signature), true, "RSA signature must verify");
assert.equal(payload.productId, "salon-beauty-manager");
assert.equal(payload.applicationId, "com.torangrayaneh.salonmanager");
assert.equal(payload.licenseType, "lifetime");
assert.equal(payload.maxDevices, 1);
assert.equal(payload.deviceId, "test-device-12345678");
assert.equal(payload.phone, "09123456789");
assert.equal(payload.owner, "Nobtik Test");
assert.ok(Number.isSafeInteger(payload.issuedAt));
assert.ok(payload.licenseId);
console.log("SALON2 issuer test passed.");
