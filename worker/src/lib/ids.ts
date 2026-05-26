// Crockford base32 ULIDs. 26 chars, lexicographically sortable by time.
const ENCODING = "0123456789ABCDEFGHJKMNPQRSTVWXYZ";

export function ulid(time = Date.now()): string {
  let timeChars = "";
  let t = time;
  for (let i = 0; i < 10; i++) {
    const mod = t % 32;
    timeChars = ENCODING[mod] + timeChars;
    t = (t - mod) / 32;
  }

  const rand = new Uint8Array(16);
  crypto.getRandomValues(rand);
  let randChars = "";
  for (let i = 0; i < 16; i++) {
    randChars += ENCODING[rand[i]! % 32];
  }
  return timeChars + randChars;
}

export function randomToken(bytes = 32): string {
  const buf = new Uint8Array(bytes);
  crypto.getRandomValues(buf);
  // URL-safe base64
  let bin = "";
  for (let i = 0; i < buf.length; i++) bin += String.fromCharCode(buf[i]!);
  return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

export async function sha256Hex(input: string): Promise<string> {
  const data = new TextEncoder().encode(input);
  const buf = await crypto.subtle.digest("SHA-256", data);
  const bytes = new Uint8Array(buf);
  let hex = "";
  for (let i = 0; i < bytes.length; i++) hex += bytes[i]!.toString(16).padStart(2, "0");
  return hex;
}
