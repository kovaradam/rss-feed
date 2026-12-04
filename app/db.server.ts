import { PrismaBetterSqlite3 } from "@prisma/adapter-better-sqlite3";
import { PrismaClient } from "./__generated__/prisma/client/client";
import { SERVER_ENV } from "./env.server";

let prisma: PrismaClient;

declare global {
  // eslint-disable-next-line no-var
  var __db__: PrismaClient;
}

function createPrismaClient() {
  const databaseUrl = process.env.DATABASE_URL;
  if (!databaseUrl) {
    throw new Error("DATABASE_URL is not set");
  }

  // the adapter treats everything after `file:` as the path, so drop
  // query params like `?connection_limit=1` which are Prisma 6 leftovers
  const adapter = new PrismaBetterSqlite3({ url: databaseUrl.split("?")[0]! });
  return new PrismaClient({ adapter });
}

// this is needed because in development we don't want to restart
// the server with every change, but we want to make sure we don't
// create a new connection to the DB with every change either.
// in production we'll have a single connection to the DB.
if (SERVER_ENV.is.prod) {
  prisma = createPrismaClient();
} else {
  if (!global.__db__) {
    global.__db__ = createPrismaClient();
  }
  prisma = global.__db__;
  prisma.$connect();
}

export { prisma };
