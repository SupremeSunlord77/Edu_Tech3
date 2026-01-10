/*
  Warnings:

  - You are about to drop the column `isActive` on the `ClassTutorAssignment` table. All the data in the column will be lost.
  - You are about to drop the column `isActive` on the `Grade` table. All the data in the column will be lost.
  - You are about to drop the column `isActive` on the `Section` table. All the data in the column will be lost.
  - You are about to drop the column `gradeSubjectId` on the `SectionSubject` table. All the data in the column will be lost.
  - You are about to drop the column `isActive` on the `SectionSubject` table. All the data in the column will be lost.
  - You are about to drop the column `isActive` on the `Tutor` table. All the data in the column will be lost.
  - You are about to drop the column `isActive` on the `TutorSubjectAssignment` table. All the data in the column will be lost.
  - You are about to drop the `GradeSubject` table. If the table is not empty, all the data it contains will be lost.
  - A unique constraint covering the columns `[sectionId,schoolSubjectId]` on the table `SectionSubject` will be added. If there are existing duplicate values, this will fail.
  - Added the required column `schoolSubjectId` to the `SectionSubject` table without a default value. This is not possible if the table is not empty.

*/
-- DropForeignKey
ALTER TABLE "GradeSubject" DROP CONSTRAINT "GradeSubject_gradeId_fkey";

-- DropForeignKey
ALTER TABLE "SectionSubject" DROP CONSTRAINT "SectionSubject_gradeSubjectId_fkey";

-- DropIndex
DROP INDEX "SectionSubject_sectionId_gradeSubjectId_key";

-- AlterTable
ALTER TABLE "ClassTutorAssignment" DROP COLUMN "isActive";

-- AlterTable
ALTER TABLE "Grade" DROP COLUMN "isActive";

-- AlterTable
ALTER TABLE "Section" DROP COLUMN "isActive";

-- AlterTable
ALTER TABLE "SectionSubject" DROP COLUMN "gradeSubjectId",
DROP COLUMN "isActive",
ADD COLUMN     "schoolSubjectId" TEXT NOT NULL;

-- AlterTable
ALTER TABLE "Tutor" DROP COLUMN "isActive";

-- AlterTable
ALTER TABLE "TutorSubjectAssignment" DROP COLUMN "isActive";

-- DropTable
DROP TABLE "GradeSubject";

-- CreateTable
CREATE TABLE "SchoolSubject" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "schoolId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "SchoolSubject_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "SchoolSubject_schoolId_name_key" ON "SchoolSubject"("schoolId", "name");

-- CreateIndex
CREATE UNIQUE INDEX "SectionSubject_sectionId_schoolSubjectId_key" ON "SectionSubject"("sectionId", "schoolSubjectId");

-- AddForeignKey
ALTER TABLE "SchoolSubject" ADD CONSTRAINT "SchoolSubject_schoolId_fkey" FOREIGN KEY ("schoolId") REFERENCES "School"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SectionSubject" ADD CONSTRAINT "SectionSubject_schoolSubjectId_fkey" FOREIGN KEY ("schoolSubjectId") REFERENCES "SchoolSubject"("id") ON DELETE CASCADE ON UPDATE CASCADE;
