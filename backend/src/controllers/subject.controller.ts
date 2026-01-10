import { RequestHandler } from "express";
import { prisma } from "../config/database";
import { logAudit } from "../services/audit.service";
import { Role } from "@prisma/client";

/**
 * GET ALL SCHOOL SUBJECTS
 * GET /api/v1/schools/:schoolId/subjects
 */
export const listSchoolSubjects: RequestHandler = async (req, res) => {
  try {
    const { schoolId } = req.params;

    // Validate schoolId
    if (!schoolId) {
      return res.status(400).json({ message: "School ID is required" });
    }

    const subjects = await prisma.schoolSubject.findMany({
      where: { schoolId },
      select: { 
        id: true, 
        name: true,
        createdAt: true,
        updatedAt: true,
      },
      orderBy: { name: 'asc' },
    });

    res.json(subjects);
  } catch (error) {
    console.error("List school subjects error:", error);
    res.status(500).json({ message: "Failed to fetch subjects" });
  }
};

/**
 * CREATE SCHOOL SUBJECT
 * POST /api/v1/schools/:schoolId/subjects
 * Body: { name: string }
 */
export const createSchoolSubject: RequestHandler = async (req, res) => {
  try {
    const { schoolId } = req.params;
    const { name } = req.body;

    if (!name || !name.trim()) {
      return res.status(400).json({ message: "Subject name is required" });
    }

    const trimmedName = name.trim();

    // Check if subject already exists
    const existing = await prisma.schoolSubject.findFirst({
      where: {
        schoolId,
        name: { equals: trimmedName, mode: 'insensitive' },
      },
    });

    if (existing) {
      return res.status(409).json({ message: "Subject already exists in this school" });
    }

    const subject = await prisma.schoolSubject.create({
      data: {
        name: trimmedName,
        schoolId,
      },
    });

    await logAudit({
      action: "CREATE_SCHOOL_SUBJECT",
      actorId: req.user!.userId,
      actorRole: req.user!.role as Role,
      actorEmail: req.user!.email,
      entity: "SchoolSubject",
      entityId: subject.id,
      metadata: {
        subjectName: subject.name,
        schoolId,
      },
    });

    res.status(201).json(subject);
  } catch (error) {
    console.error("Create school subject error:", error);
    res.status(500).json({ message: "Failed to create subject" });
  }
};

/**
 * UPDATE SCHOOL SUBJECT
 * PUT /api/v1/schools/:schoolId/subjects/:subjectId
 * Body: { name: string }
 */
export const updateSchoolSubject: RequestHandler = async (req, res) => {
  try {
    const { schoolId, subjectId } = req.params;
    const { name } = req.body;

    if (!name || !name.trim()) {
      return res.status(400).json({ message: "Subject name is required" });
    }

    const trimmedName = name.trim();

    const existing = await prisma.schoolSubject.findFirst({
      where: { id: subjectId, schoolId },
    });

    if (!existing) {
      return res.status(404).json({ message: "Subject not found" });
    }

    // Check if new name already exists
    const duplicate = await prisma.schoolSubject.findFirst({
      where: {
        schoolId,
        name: { equals: trimmedName, mode: 'insensitive' },
        id: { not: subjectId },
      },
    });

    if (duplicate) {
      return res.status(409).json({ message: "Subject name already exists" });
    }

    const subject = await prisma.schoolSubject.update({
      where: { id: subjectId },
      data: { name: trimmedName },
    });

    await logAudit({
      action: "UPDATE_SCHOOL_SUBJECT",
      actorId: req.user!.userId,
      actorRole: req.user!.role as Role,
      actorEmail: req.user!.email,
      entity: "SchoolSubject",
      entityId: subject.id,
      metadata: {
        oldName: existing.name,
        newName: subject.name,
        schoolId,
      },
    });

    res.json(subject);
  } catch (error) {
    console.error("Update school subject error:", error);
    res.status(500).json({ message: "Failed to update subject" });
  }
};

/**
 * DELETE SCHOOL SUBJECT
 * DELETE /api/v1/schools/:schoolId/subjects/:subjectId
 * 
 * Query: ?force=true to delete even if it's assigned to sections
 */
export const deleteSchoolSubject: RequestHandler = async (req, res) => {
  try {
    const { schoolId, subjectId } = req.params;

    const subject = await prisma.schoolSubject.findFirst({
      where: { id: subjectId, schoolId },
      include: {
        _count: {
          select: { sectionSubjects: true },
        },
      },
    });

    if (!subject) {
      return res.status(404).json({ message: "Subject not found" });
    }

    if (subject._count.sectionSubjects > 0) {
      const { force } = req.query;
      if (force !== "true") {
        return res.status(400).json({
          message: `Subject is assigned to ${subject._count.sectionSubjects} section(s). Use ?force=true to delete anyway.`,
          hasAssignments: true,
          assignmentCount: subject._count.sectionSubjects,
        });
      }
    }

    await prisma.schoolSubject.delete({ where: { id: subjectId } });

    await logAudit({
      action: "DELETE_SCHOOL_SUBJECT",
      actorId: req.user!.userId,
      actorRole: req.user!.role as Role,
      actorEmail: req.user!.email,
      entity: "SchoolSubject",
      entityId: subjectId,
      metadata: {
        subjectName: subject.name,
        schoolId,
      },
    });

    res.json({ message: "Subject deleted successfully" });
  } catch (error) {
    console.error("Delete school subject error:", error);
    res.status(500).json({ message: "Failed to delete subject" });
  }
};

/**
 * GET SUBJECT USAGE STATS
 * GET /api/v1/schools/:schoolId/subjects/:subjectId/usage
 * 
 * Returns how many sections are using this subject
 */
export const getSubjectUsage: RequestHandler = async (req, res) => {
  try {
    const { schoolId, subjectId } = req.params;

    const subject = await prisma.schoolSubject.findFirst({
      where: { id: subjectId, schoolId },
      include: {
        sectionSubjects: {
          include: {
            section: {
              include: {
                grade: { select: { id: true, name: true } },
              },
            },
          },
        },
      },
    });

    if (!subject) {
      return res.status(404).json({ message: "Subject not found" });
    }

    const sections = subject.sectionSubjects.map(ss => ({
      sectionId: ss.section.id,
      sectionName: ss.section.name,
      gradeId: ss.section.grade.id,
      gradeName: ss.section.grade.name,
    }));

    res.json({
      subject: {
        id: subject.id,
        name: subject.name,
      },
      usageCount: sections.length,
      sections,
    });
  } catch (error) {
    console.error("Get subject usage error:", error);
    res.status(500).json({ message: "Failed to fetch subject usage" });
  }
};