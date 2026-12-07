import { PrismaPg } from "@prisma/adapter-pg";

import { PrismaClient } from "@/generated/prisma/client";

const globalForPrisma = globalThis as unknown as {
  prisma?: PrismaClient;
};

const connectionString = process.env.DATABASE_URL ??
  "postgresql://booboo3_user:placeholder@localhost:5432/booboo3";
export const prisma =
  globalForPrisma.prisma ??= new PrismaClient({
    adapter: new PrismaPg(
      { connectionString, max: 5, connectionTimeoutMillis: 3_000 },
      { schema: new URL(connectionString).searchParams.get("schema") ?? "public" },
    ),
  });
