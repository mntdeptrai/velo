-- AlterTable
ALTER TABLE "daily_reports" ADD COLUMN "attachments" JSONB NOT NULL DEFAULT '[]';
