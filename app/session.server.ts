import { createCookieSessionStorage, href, redirect } from "react-router";

import type { User } from "~/models/user.server";
import { getUserById } from "~/models/user.server";
import { mapValue } from "./utils/map-value";
import { SERVER_ENV } from "./env.server";
import { safeRedirect } from "./utils";
import { prisma } from "./db.server";
import { Prisma } from "~/__generated__/prisma/client/client";
import { createTtl } from "./utils.server";

const sessionStorage = createCookieSessionStorage({
  cookie: {
    name: "__session",
    httpOnly: true,
    maxAge: 0,
    path: "/",
    sameSite: "lax",
    secrets: [SERVER_ENV.sessionSecret],
    secure: SERVER_ENV.is.prod,
  },
});

const SESSION_MAX_AGE_IN_MS = createTtl(
  60 * 60 * 24 * 400 * 1000 /** 400 days */,
  async (ttl) => {
    prisma.session.deleteMany({
      where: {
        createdAt: { lte: new Date(Date.now() - ttl) },
      },
    });
  },
  "0 0,12 * * *", // at 00 and 12
);
const BROWSER_SESSION_ID_KEY = "sessionId";

async function getBrowserSession(request: Request) {
  const cookie = request.headers.get("Cookie");
  return sessionStorage.getSession(cookie);
}

export async function getBrowserSessionId(request: Request) {
  const browserSession = await getBrowserSession(request);
  return browserSession.get(BROWSER_SESSION_ID_KEY);
}

export async function getUserId(request: Request): Promise<User["id"] | null> {
  const sessionId = await getBrowserSessionId(request);

  if (!sessionId) {
    return null;
  }
  const serverSession = await prisma.session
    .findUnique({
      where: { id: sessionId },
    })
    .catch(() => null);

  if (serverSession) {
    const expiry = serverSession.createdAt.getTime() + SESSION_MAX_AGE_IN_MS;
    if (expiry < Date.now()) {
      prisma.session.delete({ where: { id: sessionId } });
      return null;
    }
  }

  return serverSession?.userId ?? null;
}

export async function getUser<T extends Prisma.UserSelect>(
  request: Request,
  select: T,
) {
  const userId = await getUserId(request);
  if (userId === null) return null;

  const user = await getUserById(userId, select);
  if (user) return user;

  throw await logout(request);
}

/**
 * Since React Router v8, `request.url` is passed through untouched, so for
 * data requests it contains the `.data` suffix and internal search params.
 * This maps it back to the URL of the document the user is on.
 */
function getDocumentUrl(request: Request) {
  const url = new URL(request.url);
  if (url.pathname.endsWith(".data")) {
    url.pathname = url.pathname
      .replace(/\/_\.data$/, "/")
      .replace(/\.data$/, "");
    url.searchParams.delete("_routes");
    url.searchParams.delete("index");
  }
  return url;
}

export async function requireUserId(
  request: Request,
  redirectTo: string = mapValue(getDocumentUrl(request))(
    (url) => url.pathname + url.search + url.hash,
  ),
) {
  const userId = await getUserId(request);
  if (!userId) {
    const searchParams = new URLSearchParams([["redirectTo", redirectTo]]);
    throw redirect(`${href("/welcome/login")}?${searchParams}`);
  }
  return userId;
}

export async function requireUser<T extends Prisma.UserSelect>(
  request: Request,
  select: T,
) {
  const userId = await requireUserId(request);

  const user = await getUserById(userId, {
    ...select,
    emailRequest: { select: { id: true } },
  });

  if (!user) {
    throw await logout(request);
  }

  if ("emailRequest" in user && user.emailRequest) {
    throw redirect(href(`/welcome/confirm-email`));
  }

  return user;
}

export async function createUserSession(params: {
  request: Request;
  userId: string;
  redirectTo: string;
  credential:
    | {
        type: "password";
        passwordId: string;
      }
    | { type: "passkey"; passkeyId: string };
}) {
  const serverSession = prisma.session.create({
    data: {
      userId: params.userId,
      passwordId:
        params.credential.type === "password"
          ? params.credential.passwordId
          : undefined,
      webAuthnCredentialId:
        params.credential.type === "passkey"
          ? params.credential.passkeyId
          : undefined,
    },
  });
  const browserSession = await getBrowserSession(params.request);

  browserSession.set(BROWSER_SESSION_ID_KEY, (await serverSession).id);

  throw redirect(safeRedirect(params.redirectTo, "/"), {
    headers: new Headers([
      [
        "Set-Cookie",
        await sessionStorage.commitSession(browserSession, {
          maxAge: SESSION_MAX_AGE_IN_MS / 1000,
        }),
      ],
      ["Set-Cookie", KNOWN_USER_COOKIE],
    ]),
  });
}

export async function logout(request: Request, target: string = "/") {
  const browserSession = await getBrowserSession(request);
  const sessionId = browserSession.get(BROWSER_SESSION_ID_KEY);

  await prisma.session.delete({ where: { id: sessionId } }).catch(() => {
    return null;
  });

  const r = redirect(target, {
    headers: new Headers([
      ["Set-Cookie", await sessionStorage.destroySession(browserSession)],
      ["Set-Cookie", KNOWN_USER_COOKIE],
    ]),
  });
  throw r;
}

export function isKnownUser(request: Request) {
  return request.headers.get("Cookie")?.includes(KNOWN_USER_COOKIE);
}

const KNOWN_USER_COOKIE = "known-user=true";
