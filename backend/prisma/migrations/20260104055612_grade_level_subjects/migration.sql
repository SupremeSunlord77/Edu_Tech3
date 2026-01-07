/*
  Warnings:

  - You are about to drop the column `gradeSubjectId` on the `TutorSubjectAssignment` table. All the data in the column will be lost.
  - You are about to drop the column `sectionId` on the `TutorSubjectAssignment` table. All the data in the column will be lost.
  - A unique constraint covering the columns `[tutorId,sectionSubjectId]` on the table `TutorSubjectAssignment` will be added. If there are existing duplicate values, this will fail.
  - Added the required column `sectionSubjectId` to the `TutorSubjectAssignment` table without a default value. This is not possible if the table is not empty.

*/
-- DropForeignKey
ALTER TABLE "TutorSubjectAssignment" DROP CONSTRAINT "TutorSubjectAssignment_gradeSubjectId_fkey";

-- DropIndex
DROP INDEX "TutorSubjectAssignment_tutorId_gradeSubjectId_sectionId_key";

-- AlterTable
ALTER TABLE "TutorSubjectAssignment" DROP COLUMN "gradeSubjectId",
DROP COLUMN "sectionId",
ADD COLUMN     "sectionSubjectId" TEXT NOT NULL;

-- CreateIndex
CREATE UNIQUE INDEX "TutorSubjectAssignment_tutorId_sectionSubjectId_key" ON "TutorSubjectAssignment"("tutorId", "sectionSubjectId");

-- AddForeignKey
ALTER TABLE "TutorSubjectAssignment" ADD CONSTRAINT "TutorSubjectAssignment_sectionSubjectId_fkey" FOREIGN KEY ("sectionSubjectId") REFERENCES "SectionSubject"("id") ON DELETE CASCADE ON UPDATE CASCADE;
