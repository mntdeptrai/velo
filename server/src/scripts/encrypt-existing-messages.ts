import { prisma } from '../config/prisma.js';
import { encryptMessageContent, isEncryptedContent } from '../lib/crypto.js';

async function main() {
  const batchSize = 200;
  let cursorId: string | undefined;
  let encryptedCount = 0;

  while (true) {
    const rows = await prisma.message.findMany({
      where: { NOT: { content: { startsWith: 'enc:v1:' } } },
      select: { id: true, content: true },
      orderBy: { id: 'asc' },
      take: batchSize,
      ...(cursorId ? { cursor: { id: cursorId }, skip: 1 } : {}),
    });

    if (rows.length === 0) break;

    for (const row of rows) {
      if (isEncryptedContent(row.content)) continue;
      await prisma.message.update({
        where: { id: row.id },
        data: { content: encryptMessageContent(row.content) },
      });
      encryptedCount += 1;
    }

    cursorId = rows[rows.length - 1].id;
    if (rows.length < batchSize) break;
  }

  console.log(`Encrypted ${encryptedCount} existing plaintext messages.`);
  await prisma.$disconnect();
}

main().catch(async (err) => {
  console.error(err);
  await prisma.$disconnect();
  process.exit(1);
});
