/*
  Warnings:

  - You are about to drop the column `name` on the `SectionSubject` table. All the data in the column will be lost.
  - You are about to drop the column `sectionSubjectId` on the `TutorSubjectAssignment` table. All the data in the column will be lost.
  - A unique constraint covering the columns `[sectionId,gradeSubjectId]` on the table `SectionSubject` will be added. If there are existing duplicate values, this will fail.
  - A unique constraint covering the columns `[tutorId,gradeSubjectId,sectionId]` on the table `TutorSubjectAssignment` will be added. If there are existing duplicate values, this will fail.
  - Added the required column `gradeSubjectId` to the `SectionSubject` table without a default value. This is not possible if the table is not empty.
  - Added the required column `gradeSubjectId` to the `TutorSubjectAssignment` table without a default value. This is not possible if the table is not empty.

*/
-- DropForeignKey
ALTER TABLE "TutorSubjectAssignment" DROP CONSTRAINT "TutorSubjectAssignment_sectionSubjectId_fkey";

-- DropIndex
DROP INDEX "SectionSubject_sectionId_name_key";

-- DropIndex
DROP INDEX "TutorSubjectAssignment_tutorId_sectionSubjectId_key";

-- AlterTable
ALTER TABLE "SectionSubject" DROP COLUMN "name",
ADD COLUMN     "gradeSubjectId" TEXT NOT NULL;

-- AlterTable
ALTER TABLE "TutorSubjectAssignment" DROP COLUMN "sectionSubjectId",
ADD COLUMN     "gradeSubjectId" TEXT NOT NULL,
ADD COLUMN     "sectionId" TEXT;

-- CreateTable
CREATE TABLE "GradeSubject" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "gradeId" TEXT NOT NULL,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "GradeSubject_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "GradeSubject_gradeId_name_key" ON "GradeSubject"("gradeId", "name");

-- CreateIndex
CREATE UNIQUE INDEX "SectionSubject_sectionId_gradeSubjectId_key" ON "SectionSubject"("sectionId", "gradeSubjectId");

-- CreateIndex
CREATE UNIQUE INDEX "TutorSubjectAssignment_tutorId_gradeSubjectId_sectionId_key" ON "TutorSubjectAssignment"("tutorId", "gradeSubjectId", "sectionId");

-- AddForeignKey
ALTER TABLE "GradeSubject" ADD CONSTRAINT "GradeSubject_gradeId_fkey" FOREIGN KEY ("gradeId") REFERENCES "Grade"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SectionSubject" ADD CONSTRAINT "SectionSubject_gradeSubjectId_fkey" FOREIGN KEY ("gradeSubjectId") REFERENCES "GradeSubject"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TutorSubjectAssignment" ADD CONSTRAINT "TutorSubjectAssignment_gradeSubjectId_fkey" FOREIGN KEY ("gradeSubjectId") REFERENCES "GradeSubject"("id") ON DELETE CASCADE ON UPDATE CASCADE;
