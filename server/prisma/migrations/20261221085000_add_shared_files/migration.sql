CREATE TABLE "shared_folders" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "parent_id" TEXT,
    "created_by" TEXT NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "shared_folders_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "shared_files" (
    "id" TEXT NOT NULL,
    "folder_id" TEXT,
    "file_name" TEXT NOT NULL,
    "storage_name" TEXT NOT NULL,
    "mime_type" TEXT NOT NULL DEFAULT '',
    "file_size" INTEGER NOT NULL,
    "description" TEXT NOT NULL DEFAULT '',
    "uploaded_by" TEXT NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "shared_files_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "shared_folders_parent_id_name_idx" ON "shared_folders"("parent_id", "name");
CREATE INDEX "shared_folders_created_by_idx" ON "shared_folders"("created_by");

CREATE UNIQUE INDEX "shared_files_storage_name_key" ON "shared_files"("storage_name");
CREATE INDEX "shared_files_folder_id_created_at_idx" ON "shared_files"("folder_id", "created_at");
CREATE INDEX "shared_files_uploaded_by_idx" ON "shared_files"("uploaded_by");
CREATE INDEX "shared_files_file_name_idx" ON "shared_files"("file_name");

ALTER TABLE "shared_folders" ADD CONSTRAINT "shared_folders_parent_id_fkey" FOREIGN KEY ("parent_id") REFERENCES "shared_folders"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "shared_folders" ADD CONSTRAINT "shared_folders_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "shared_files" ADD CONSTRAINT "shared_files_folder_id_fkey" FOREIGN KEY ("folder_id") REFERENCES "shared_folders"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "shared_files" ADD CONSTRAINT "shared_files_uploaded_by_fkey" FOREIGN KEY ("uploaded_by") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
