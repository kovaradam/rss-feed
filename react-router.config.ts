import type { Config } from "@react-router/dev/config";
export default {
  ssr: true,
  // TLS is terminated by the Fly proxy, so the server sees `http://` while the
  // browser's Origin header is `https://`. RR v8 compares full origins in its
  // action CSRF check, so allowlist the public host(s) explicitly.
  allowedActionOrigins: ["web-journal.app"],
} satisfies Config;
