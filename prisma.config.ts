import "dotenv/config";
import { defineConfig } from "prisma/config";

export default defineConfig({
  schema: "prisma/schema.prisma",
  migrations: {
    path: "prisma/migrations",
    seed: "tsx prisma/seed.ts",
  },
  datasource: {
    // not `env()`: that throws when unset, and `prisma generate` runs without it in Docker
    url: process.env.DATABASE_URL,
  },
});
