import 'dotenv/config';
import bcrypt from 'bcryptjs';
import { prisma } from '../config/prisma.js';

function readArg(flag: string): string | undefined {
  const idx = process.argv.indexOf(flag);
  if (idx === -1) return undefined;
  return process.argv[idx + 1];
}

async function main() {
  const identifier = readArg('--email') || readArg('--username');
  const fullName = readArg('--name') || 'Admin';
  const password = readArg('--password');

  if (!identifier || !password) {
    console.error(
      'Usage: npm run create-boss -- --email <username-or-email> --name "<Full Name>" --password "<secret>"',
    );
    process.exit(1);
  }

  const normalized = identifier.trim().toLowerCase();
  const passwordHash = await bcrypt.hash(password, 10);

  const user = await prisma.user.upsert({
    where: { email: normalized },
    create: {
      email: normalized,
      fullName: fullName.trim(),
      passwordHash,
      systemRole: 'boss',
      isActive: true,
    },
    update: {
      fullName: fullName.trim(),
      passwordHash,
      systemRole: 'boss',
      isActive: true,
    },
    select: { id: true, email: true, fullName: true, systemRole: true },
  });

  console.log('Boss account ready:', user);
}

main()
  .catch((err) => {
    console.error(err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
