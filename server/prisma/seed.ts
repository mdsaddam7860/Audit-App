import "dotenv/config";
import { PrismaClient, Role } from "@prisma/client";
import argon2 from "argon2";

const prisma = new PrismaClient();

async function main() {
  const email = (process.env.INITIAL_ADMIN_EMAIL || "admin@yourcompany.com").trim().toLowerCase();
  const password = process.env.INITIAL_ADMIN_PASSWORD || "Admin123456!";
  const passwordHash = await argon2.hash(password, { type: argon2.argon2id });

  await prisma.user.upsert({
    where: { email },
    update: { role: Role.ADMIN, isActive: true, passwordHash },
    create: { email, name: "Initial Admin", role: Role.ADMIN, isActive: true, passwordHash },
  });

  await prisma.inviteAllowlist.upsert({
    where: { email },
    update: { role: Role.ADMIN },
    create: { email, role: Role.ADMIN, invitedBy: "system-seed" },
  });

  console.log(`[seed] Ready ADMIN account: ${email}`);
}

main()
  .catch((err) => {
    console.error(err);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
