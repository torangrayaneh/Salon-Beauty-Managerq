import crypto from "node:crypto";

const [deviceId, phone, owner] = process.argv.slice(2);
if (!deviceId || !phone || !owner) {
  console.error("Usage: node scripts/issue-license.mjs <device-id> <manager-phone> <owner-name>");
  process.exit(2);
}
const privateKey = process.env.SALON_LICENSE_PRIVATE_KEY;
if (!privateKey) {
  console.error("Set SALON_LICENSE_PRIVATE_KEY to the PEM RSA private key. Never commit or share that key.");
  process.exit(2);
}
if (deviceId.length < 8 || phone.replace(/\D/g, "").length < 10 || !owner.trim()) {
  console.error("Invalid device ID, manager phone, or owner name.");
  process.exit(2);
}
const payload = {
  schemaVersion: 2,
  productId: "salon-beauty-manager",
  applicationId: "com.torangrayaneh.salonmanager",
  licenseType: "lifetime",
  maxDevices: 1,
  deviceId,
  phone: phone.trim(),
  owner: owner.trim(),
  licenseId: crypto.randomUUID(),
  issuedAt: Date.now()
};
const payloadText = JSON.stringify(payload);
const payloadB64 = Buffer.from(payloadText, "utf8").toString("base64url");
const signatureB64 = crypto.sign("RSA-SHA256", Buffer.from(payloadText, "utf8"), privateKey).toString("base64url");
console.log("SALON2:" + payloadB64 + "." + signatureB64);
