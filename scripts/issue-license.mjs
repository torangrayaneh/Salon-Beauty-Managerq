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
const expectedPublicKeyB64 = process.env.SALON_LICENSE_PUBLIC_KEY_B64 || "MIIBojANBgkqhkiG9w0BAQEFAAOCAY8AMIIBigKCAYEAv6aFuZXVqr/pNEzU8iBms0e3DomGjE3HR/S1vRZoHmmmdANqbwi4AzmQ2JNtpSj/3XKimxFTIeMMBcj+5tfP51pWqdseStfjyhz55QKtnvcGSKtLHKmgswLQV8DwOtL5xEDF1/3y9a3fS6iEnbosK8GZMryyhyAx4asyq5Gn5xRIf5ovekl0U8lAkbSwpra8AELmyv6QGBNa1TDEtBSNoq4CVPTqdE2dqe6BCPjhmQvtwdrL/l7xuZdOgWquNTs390irPfnSQOgDGKaD2EeMrAlChB2d5/HoBHNmXN+gAXBg9+b+qJG2z+pVXRA0KrbiehK7IAEKIMu9Bb625WIdcMOcH8VQJrNTZMVFPB84YGj/YEOpQLUrTTJkbSkZJTg0E/ZWs7mWlAf4nn48p9YoPxj6MZu/HOUbSoT11ZRsDMnWw2mu5CjleyJJt2PXksJuwbR/7y0cqyDav5/ag2QJLpMyHi8SspXGJMU/RbxiW1IdATRaLxHjevgung1hk8mbAgMBAAE=";
const actualPublicKeyB64 = crypto.createPublicKey(privateKey).export({ type: "spki", format: "der" }).toString("base64");
if (actualPublicKeyB64 !== expectedPublicKeyB64) {
  console.error("The supplied private key does not match the public key embedded in the app.");
  process.exit(2);
}
const normalizePhone = value => value.replace(/[۰-۹]/g, d => String("۰۱۲۳۴۵۶۷۸۹".indexOf(d))).replace(/[٠-٩]/g, d => String("٠١٢٣٤٥٦٧٨٩".indexOf(d))).replace(/\D/g, "");
if (deviceId.length < 8 || normalizePhone(phone).length < 10 || !owner.trim()) {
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
