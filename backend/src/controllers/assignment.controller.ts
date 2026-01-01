import { RequestHandler } from "express";
import { prisma } from "../config/database";
import { logAudit } from "../services/audit.service";
import { Role } from "@prisma/client";

/* ================= SMART ASSIGN TUTOR (Frontend-Compatible) ================= */
/**
 * Accepts the frontend format and creates/updates assignments
 * Works with SectionSubject model (subjects per section)
 * 
 * UPDATED: Now supports multiple class tutor assignments via classSections array
 * 
 * Request body:
 * {
 *   tutorId: string,
 *   assignments: {
 *     "Grade 1-A": ["English", "Maths"],
 *     "Grade 1-B": ["Science"],
 *     ...
 *   },
 *   // OLD (single class tutor - deprecated but still supported):
 *   classGrade?: string,    // e.g., "Grade 1"
 *   classSection?: string,  // e.g., "A"
 *   // NEW (multiple class tutor sections):
 *   classSections?: [{ gradeName: string, sectionName: string }]
 * }
 */
export const smartAssignTutor: RequestHandler = async (req, res) => {
  try {
    const { schoolId } = req.params;
    const { tutorId, assignments, classGrade, classSection, classSections } = req.body;

    if (!tutorId) {
      return res.status(400).json({ message: "tutorId is required" });
    }

    // Verify tutor exists and belongs to school
    const tutor = await prisma.tutor.findFirst({
      where: { id: tutorId, schoolId },
    });

    if (!tutor) {
      return res.status(404).json({ message: "Tutor not found in this school" });
    }

    const result = await prisma.$transaction(async (tx) => {
      const createdAssignments: any[] = [];
      const skippedAssignments: any[] = [];
      const createdClassTutorAssignments: any[] = [];
      const errors: string[] = [];

      // 1. Process subject assignments
      if (assignments && Object.keys(assignments).length > 0) {
        for (const [key, subjectNames] of Object.entries(assignments)) {
          // Parse key like "Grade 1-A" into grade name and section name
          const match = key.match(/^(.+)-([A-Z])$/);
          if (!match) {
            errors.push(`Invalid key format: ${key}. Expected format: "Grade X-A"`);
            continue;
          }

          const [, gradeName, sectionName] = match;

          // Find grade
          const grade = await tx.grade.findFirst({
            where: { schoolId, name: gradeName, isActive: true },
          });

          if (!grade) {
            errors.push(`Grade not found: ${gradeName}`);
            continue;
          }

          // Find section
          const section = await tx.section.findFirst({
            where: { gradeId: grade.id, name: sectionName, isActive: true },
          });

          if (!section) {
            errors.push(`Section ${sectionName} not found in ${gradeName}`);
            continue;
          }

          // Process each subject
          const subjects = subjectNames as string[];
          for (const subjectName of subjects) {
            // Find SectionSubject (subject within this section)
            let sectionSubject = await tx.sectionSubject.findFirst({
              where: { sectionId: section.id, name: subjectName, isActive: true },
            });

            // If subject doesn't exist in this section, create it
            if (!sectionSubject) {
              sectionSubject = await tx.sectionSubject.create({
                data: {
                  name: subjectName,
                  sectionId: section.id,
                  isActive: true,
                },
              });
            }

            // Check if assignment already exists (active or inactive)
            const existingAssignment = await tx.tutorSubjectAssignment.findFirst({
              where: {
                tutorId,
                sectionSubjectId: sectionSubject.id,
              },
            });

            if (existingAssignment) {
              if (existingAssignment.isActive) {
                skippedAssignments.push({
                  grade: gradeName,
                  section: sectionName,
                  subject: subjectName,
                  reason: "Already assigned",
                });
                continue;
              } else {
                // Exists but inactive - reactivate it
                await tx.tutorSubjectAssignment.update({
                  where: { id: existingAssignment.id },
                  data: { isActive: true },
                });
                createdAssignments.push({
                  id: existingAssignment.id,
                  grade: gradeName,
                  section: sectionName,
                  subject: subjectName,
                  reactivated: true,
                });
                continue;
              }
            }

            // Create new assignment
            const assignment = await tx.tutorSubjectAssignment.create({
              data: {
                tutorId,
                sectionSubjectId: sectionSubject.id,
                isActive: true,
              },
            });

            createdAssignments.push({
              id: assignment.id,
              grade: gradeName,
              section: sectionName,
              subject: subjectName,
            });
          }
        }
      }

      // 2. Process class tutor assignments (NEW: supports multiple sections)
      const sectionsToAssign: Array<{ gradeName: string; sectionName: string }> = [];
      
      // Support both old format (classGrade/classSection) and new format (classSections)
      if (classSections && Array.isArray(classSections)) {
        sectionsToAssign.push(...classSections);
      } else if (classGrade && classSection) {
        // Backward compatibility with old single class tutor format
        sectionsToAssign.push({ gradeName: classGrade, sectionName: classSection });
      }

      for (const { gradeName, sectionName } of sectionsToAssign) {
        const grade = await tx.grade.findFirst({
          where: { schoolId, name: gradeName, isActive: true },
        });

        if (!grade) {
          errors.push(`Grade ${gradeName} not found for class tutor assignment`);
          continue;
        }

        const section = await tx.section.findFirst({
          where: { gradeId: grade.id, name: sectionName, isActive: true },
        });

        if (!section) {
          errors.push(`Section ${sectionName} not found in ${gradeName} for class tutor assignment`);
          continue;
        }

        // Check if this tutor is already assigned as class tutor for this section
        const existingClassTutor = await tx.classTutorAssignment.findUnique({
          where: {
            tutorId_sectionId: {
              tutorId,
              sectionId: section.id,
            },
          },
        });

        if (existingClassTutor) {
          if (existingClassTutor.isActive) {
            skippedAssignments.push({
              type: "classTutor",
              grade: gradeName,
              section: sectionName,
              reason: "Already assigned as class tutor",
            });
          } else {
            // Reactivate
            await tx.classTutorAssignment.update({
              where: { id: existingClassTutor.id },
              data: { isActive: true },
            });
            createdClassTutorAssignments.push({
              grade: gradeName,
              section: sectionName,
              reactivated: true,
            });
          }
          continue;
        }

        // Create new class tutor assignment
        await tx.classTutorAssignment.create({
          data: {
            tutorId,
            sectionId: section.id,
            isActive: true,
          },
        });

        createdClassTutorAssignments.push({
          grade: gradeName,
          section: sectionName,
        });
      }

      return { createdAssignments, skippedAssignments, createdClassTutorAssignments, errors };
    });

    // Audit log
    await logAudit({
      action: "ASSIGN_TUTOR",
      actorId: req.user!.userId,
      actorRole: req.user!.role as Role,
      actorEmail: req.user!.email,
      entity: "TutorAssignment",
      entityId: tutorId,
      metadata: {
        tutorName: tutor.name,
        subjectAssignmentsCount: result.createdAssignments.length,
        classTutorAssignmentsCount: result.createdClassTutorAssignments.length,
        skippedCount: result.skippedAssignments.length,
      },
    });

    res.status(201).json({
      message: "Tutor assigned successfully",
      tutorId,
      tutorName: tutor.name,
      subjectAssignments: result.createdAssignments,
      classTutorAssignments: result.createdClassTutorAssignments,
      skippedAssignments: result.skippedAssignments.length > 0 ? result.skippedAssignments : undefined,
      errors: result.errors.length > 0 ? result.errors : undefined,
    });
  } catch (error) {
    console.error("Smart assign tutor error:", error);
    
    if ((error as any).code === 'P2002') {
      return res.status(409).json({ 
        message: "This tutor is already assigned to one or more of these subjects" 
      });
    }
    
    res.status(500).json({ message: "Failed to assign tutor" });
  }
};

/* ================= LIST ALL ASSIGNMENTS GROUPED BY TUTOR ================= */
export const listAssignmentsGrouped: RequestHandler = async (req, res) => {
  try {
    const { schoolId } = req.params;

    const tutors = await prisma.tutor.findMany({
      where: { schoolId, isActive: true },
      include: {
        subjectAssignments: {
          where: { isActive: true },
          include: {
            sectionSubject: {
              include: {
                section: {
                  include: { grade: true },
                },
              },
            },
          },
        },
        // NEW: Include class tutor assignments from junction table
        classTutorSections: {
          where: { isActive: true },
          include: {
            section: {
              include: { grade: true },
            },
          },
        },
      },
      orderBy: { name: "asc" },
    });

    // Transform to frontend format
    const assignments = tutors
      .filter(tutor => 
        tutor.subjectAssignments.length > 0 || 
        tutor.classTutorSections.length > 0
      )
      .map(tutor => {
        // Group subject assignments by "Grade-Section"
        const assignmentsMap: Record<string, string[]> = {};
        
        tutor.subjectAssignments.forEach(sa => {
          const key = `${sa.sectionSubject.section.grade.name}-${sa.sectionSubject.section.name}`;
          if (!assignmentsMap[key]) {
            assignmentsMap[key] = [];
          }
          assignmentsMap[key].push(sa.sectionSubject.name);
        });

        // NEW: Get class tutor sections
        const classTutorSections = tutor.classTutorSections.map(ct => ({
          assignmentId: ct.id,
          sectionId: ct.section.id,
          gradeName: ct.section.grade.name,
          sectionName: ct.section.name,
        }));

        return {
          id: tutor.id,
          tutorId: tutor.id,
          tutorName: tutor.name,
          tutorEmail: tutor.email,
          assignments: assignmentsMap,
          // NEW: Array of class tutor sections instead of single classGrade/classSection
          classTutorSections,
          // BACKWARD COMPAT: Keep old format for first class tutor section
          classGrade: classTutorSections[0]?.gradeName || null,
          classSection: classTutorSections[0]?.sectionName || null,
        };
      });

    res.json(assignments);
  } catch (error) {
    console.error("List assignments error:", error);
    res.status(500).json({ message: "Failed to fetch assignments" });
  }
};

/* ================= DELETE ALL TUTOR ASSIGNMENTS ================= */
export const deleteAllTutorAssignments: RequestHandler = async (req, res) => {
  try {
    const { schoolId, tutorId } = req.params;

    const tutor = await prisma.tutor.findFirst({
      where: { id: tutorId, schoolId },
    });

    if (!tutor) {
      return res.status(404).json({ message: "Tutor not found in this school" });
    }

    const result = await prisma.$transaction(async (tx) => {
      // Delete subject assignments
      const subjectResult = await tx.tutorSubjectAssignment.deleteMany({
        where: { tutorId },
      });

      // NEW: Delete class tutor assignments from junction table
      const classTutorResult = await tx.classTutorAssignment.deleteMany({
        where: { tutorId },
      });

      return {
        subjectAssignments: subjectResult.count,
        classTutorAssignments: classTutorResult.count,
      };
    });

    await logAudit({
      action: "DELETE_ALL_TUTOR_ASSIGNMENTS",
      actorId: req.user!.userId,
      actorRole: req.user!.role as Role,
      actorEmail: req.user!.email,
      entity: "TutorAssignment",
      entityId: tutorId,
      metadata: { 
        tutorName: tutor.name,
        deletedSubjectAssignments: result.subjectAssignments,
        deletedClassTutorAssignments: result.classTutorAssignments,
      },
    });

    res.json({ 
      message: "All assignments removed",
      deleted: result,
    });
  } catch (error) {
    console.error("Delete all tutor assignments error:", error);
    res.status(500).json({ message: "Failed to delete assignments" });
  }
};

/* ================= CLASS TUTOR ASSIGNMENTS ================= */

/**
 * ASSIGN CLASS TUTOR(S) TO SECTION
 * POST /api/v1/schools/:schoolId/assignments/sections/:sectionId/class-tutors
 * 
 * Body: { tutorId: string } OR { tutorIds: string[] }
 */
export const assignClassTutors: RequestHandler = async (req, res) => {
  try {
    const { schoolId, sectionId } = req.params;
    const { tutorId, tutorIds } = req.body;

    // Accept either single tutorId or array of tutorIds
    const tutorIdsToAssign: string[] = tutorIds 
      ? (Array.isArray(tutorIds) ? tutorIds : [tutorIds])
      : (tutorId ? [tutorId] : []);

    if (tutorIdsToAssign.length === 0) {
      return res.status(400).json({ message: "tutorId or tutorIds is required" });
    }

    // Verify section exists and belongs to school
    const section = await prisma.section.findFirst({
      where: { 
        id: sectionId,
        grade: { schoolId },
        isActive: true,
      },
      include: { grade: true },
    });

    if (!section) {
      return res.status(404).json({ message: "Section not found in this school" });
    }

    // Verify all tutors exist and belong to school
    const tutors = await prisma.tutor.findMany({
      where: {
        id: { in: tutorIdsToAssign },
        schoolId,
        isActive: true,
      },
    });

    if (tutors.length !== tutorIdsToAssign.length) {
      const foundIds = tutors.map(t => t.id);
      const notFound = tutorIdsToAssign.filter(id => !foundIds.includes(id));
      return res.status(404).json({ 
        message: "Some tutors not found in this school",
        notFoundIds: notFound,
      });
    }

    // Create assignments
    const results = await prisma.$transaction(async (tx) => {
      const created: any[] = [];
      const skipped: any[] = [];

      for (const tid of tutorIdsToAssign) {
        const existing = await tx.classTutorAssignment.findUnique({
          where: {
            tutorId_sectionId: {
              tutorId: tid,
              sectionId,
            },
          },
        });

        if (existing) {
          if (!existing.isActive) {
            const reactivated = await tx.classTutorAssignment.update({
              where: { id: existing.id },
              data: { isActive: true },
              include: { tutor: { select: { id: true, name: true } } },
            });
            created.push(reactivated);
          } else {
            const tutorName = tutors.find(t => t.id === tid)?.name;
            skipped.push({ tutorId: tid, tutorName, reason: "Already assigned" });
          }
        } else {
          const assignment = await tx.classTutorAssignment.create({
            data: {
              tutorId: tid,
              sectionId,
            },
            include: {
              tutor: { select: { id: true, name: true } },
            },
          });
          created.push(assignment);
        }
      }

      return { created, skipped };
    });

    await logAudit({
      action: "ASSIGN_CLASS_TUTORS",
      actorId: req.user!.userId,
      actorRole: req.user!.role as Role,
      actorEmail: req.user!.email,
      entity: "ClassTutorAssignment",
      entityId: sectionId,
      metadata: {
        sectionId,
        gradeName: section.grade.name,
        sectionName: section.name,
        tutorIds: tutorIdsToAssign,
        created: results.created.length,
        skipped: results.skipped.length,
      },
    });

    res.status(201).json({
      message: `${results.created.length} class tutor(s) assigned successfully`,
      created: results.created,
      skipped: results.skipped,
    });
  } catch (error) {
    console.error("Assign class tutors error:", error);
    res.status(500).json({ message: "Failed to assign class tutors" });
  }
};

/**
 * LIST CLASS TUTORS FOR SECTION
 * GET /api/v1/schools/:schoolId/assignments/sections/:sectionId/class-tutors
 */
export const listClassTutors: RequestHandler = async (req, res) => {
  try {
    const { schoolId, sectionId } = req.params;

    const section = await prisma.section.findFirst({
      where: { 
        id: sectionId,
        grade: { schoolId },
      },
      include: {
        grade: true,
        classTutors: {
          where: { isActive: true },
          include: {
            tutor: {
              select: { id: true, name: true, email: true, phone: true },
            },
          },
          orderBy: { createdAt: "asc" },
        },
      },
    });

    if (!section) {
      return res.status(404).json({ message: "Section not found in this school" });
    }

    res.json({
      sectionId: section.id,
      sectionName: section.name,
      gradeName: section.grade.name,
      classTutors: section.classTutors.map(ct => ({
        assignmentId: ct.id,
        ...ct.tutor,
        assignedAt: ct.createdAt,
      })),
    });
  } catch (error) {
    console.error("List class tutors error:", error);
    res.status(500).json({ message: "Failed to list class tutors" });
  }
};

/**
 * REMOVE SPECIFIC CLASS TUTOR FROM SECTION
 * DELETE /api/v1/schools/:schoolId/assignments/sections/:sectionId/class-tutors/:tutorId
 */
export const removeClassTutor: RequestHandler = async (req, res) => {
  try {
    const { schoolId, sectionId, tutorId } = req.params;

    const section = await prisma.section.findFirst({
      where: { 
        id: sectionId,
        grade: { schoolId },
      },
      include: { grade: true },
    });

    if (!section) {
      return res.status(404).json({ message: "Section not found in this school" });
    }

    const assignment = await prisma.classTutorAssignment.findUnique({
      where: {
        tutorId_sectionId: {
          tutorId,
          sectionId,
        },
      },
      include: {
        tutor: { select: { name: true } },
      },
    });

    if (!assignment) {
      return res.status(404).json({ message: "Class tutor assignment not found" });
    }

    await prisma.classTutorAssignment.delete({
      where: { id: assignment.id },
    });

    await logAudit({
      action: "REMOVE_CLASS_TUTOR",
      actorId: req.user!.userId,
      actorRole: req.user!.role as Role,
      actorEmail: req.user!.email,
      entity: "ClassTutorAssignment",
      entityId: assignment.id,
      metadata: {
        sectionId,
        tutorId,
        tutorName: assignment.tutor.name,
        gradeName: section.grade.name,
        sectionName: section.name,
      },
    });

    res.json({ 
      message: "Class tutor removed successfully",
      removed: {
        tutorId,
        tutorName: assignment.tutor.name,
        sectionId,
      },
    });
  } catch (error) {
    console.error("Remove class tutor error:", error);
    res.status(500).json({ message: "Failed to remove class tutor" });
  }
};

/**
 * REMOVE ALL CLASS TUTORS FROM SECTION
 * DELETE /api/v1/schools/:schoolId/assignments/sections/:sectionId/class-tutors
 */
export const removeAllClassTutors: RequestHandler = async (req, res) => {
  try {
    const { schoolId, sectionId } = req.params;

    const section = await prisma.section.findFirst({
      where: { 
        id: sectionId,
        grade: { schoolId },
      },
      include: { grade: true },
    });

    if (!section) {
      return res.status(404).json({ message: "Section not found in this school" });
    }

    const result = await prisma.classTutorAssignment.deleteMany({
      where: { sectionId },
    });

    await logAudit({
      action: "REMOVE_ALL_CLASS_TUTORS",
      actorId: req.user!.userId,
      actorRole: req.user!.role as Role,
      actorEmail: req.user!.email,
      entity: "ClassTutorAssignment",
      entityId: sectionId,
      metadata: {
        sectionId,
        gradeName: section.grade.name,
        sectionName: section.name,
        removedCount: result.count,
      },
    });

    res.json({ 
      message: `${result.count} class tutor(s) removed from section`,
      removedCount: result.count,
    });
  } catch (error) {
    console.error("Remove all class tutors error:", error);
    res.status(500).json({ message: "Failed to remove class tutors" });
  }
};

/**
 * GET ALL CLASS TUTOR ASSIGNMENTS FOR SCHOOL
 * GET /api/v1/schools/:schoolId/assignments/class-tutors
 */
export const listAllClassTutorAssignments: RequestHandler = async (req, res) => {
  try {
    const { schoolId } = req.params;

    const tutorsWithAssignments = await prisma.tutor.findMany({
      where: {
        schoolId,
        isActive: true,
        classTutorSections: {
          some: { isActive: true },
        },
      },
      include: {
        classTutorSections: {
          where: { isActive: true },
          include: {
            section: {
              include: {
                grade: { select: { id: true, name: true } },
              },
            },
          },
          orderBy: { createdAt: "asc" },
        },
      },
      orderBy: { name: "asc" },
    });

    const assignments = tutorsWithAssignments.map(tutor => ({
      tutorId: tutor.id,
      tutorName: tutor.name,
      tutorEmail: tutor.email,
      sections: tutor.classTutorSections.map(cta => ({
        assignmentId: cta.id,
        sectionId: cta.section.id,
        sectionName: cta.section.name,
        gradeId: cta.section.grade.id,
        gradeName: cta.section.grade.name,
        assignedAt: cta.createdAt,
      })),
    }));

    res.json(assignments);
  } catch (error) {
    console.error("List all class tutor assignments error:", error);
    res.status(500).json({ message: "Failed to list class tutor assignments" });
  }
};

/**
 * BULK ASSIGN CLASS TUTOR TO MULTIPLE SECTIONS
 * POST /api/v1/schools/:schoolId/assignments/class-tutors/bulk
 * 
 * Body: { tutorId: string, sectionIds: string[] }
 */
export const bulkAssignClassTutor: RequestHandler = async (req, res) => {
  try {
    const { schoolId } = req.params;
    const { tutorId, sectionIds } = req.body;

    if (!tutorId) {
      return res.status(400).json({ message: "tutorId is required" });
    }

    if (!sectionIds || !Array.isArray(sectionIds) || sectionIds.length === 0) {
      return res.status(400).json({ message: "sectionIds array is required" });
    }

    const tutor = await prisma.tutor.findFirst({
      where: { id: tutorId, schoolId, isActive: true },
    });

    if (!tutor) {
      return res.status(404).json({ message: "Tutor not found in this school" });
    }

    const sections = await prisma.section.findMany({
      where: {
        id: { in: sectionIds },
        grade: { schoolId },
        isActive: true,
      },
      include: { grade: true },
    });

    if (sections.length !== sectionIds.length) {
      const foundIds = sections.map(s => s.id);
      const notFound = sectionIds.filter(id => !foundIds.includes(id));
      return res.status(404).json({
        message: "Some sections not found in this school",
        notFoundIds: notFound,
      });
    }

    const results = await prisma.$transaction(async (tx) => {
      const created: any[] = [];
      const skipped: any[] = [];

      for (const section of sections) {
        const existing = await tx.classTutorAssignment.findUnique({
          where: {
            tutorId_sectionId: {
              tutorId,
              sectionId: section.id,
            },
          },
        });

        if (existing) {
          if (!existing.isActive) {
            await tx.classTutorAssignment.update({
              where: { id: existing.id },
              data: { isActive: true },
            });
            created.push({
              sectionId: section.id,
              gradeName: section.grade.name,
              sectionName: section.name,
              reactivated: true,
            });
          } else {
            skipped.push({
              sectionId: section.id,
              gradeName: section.grade.name,
              sectionName: section.name,
              reason: "Already assigned",
            });
          }
        } else {
          await tx.classTutorAssignment.create({
            data: {
              tutorId,
              sectionId: section.id,
            },
          });
          created.push({
            sectionId: section.id,
            gradeName: section.grade.name,
            sectionName: section.name,
          });
        }
      }

      return { created, skipped };
    });

    await logAudit({
      action: "BULK_ASSIGN_CLASS_TUTOR",
      actorId: req.user!.userId,
      actorRole: req.user!.role as Role,
      actorEmail: req.user!.email,
      entity: "ClassTutorAssignment",
      entityId: tutorId,
      metadata: {
        tutorId,
        tutorName: tutor.name,
        sectionIds,
        created: results.created.length,
        skipped: results.skipped.length,
      },
    });

    res.status(201).json({
      message: `Tutor assigned to ${results.created.length} section(s)`,
      tutorId,
      tutorName: tutor.name,
      created: results.created,
      skipped: results.skipped,
    });
  } catch (error) {
    console.error("Bulk assign class tutor error:", error);
    res.status(500).json({ message: "Failed to bulk assign class tutor" });
  }
};

/* ================= SUBJECT TUTOR ASSIGNMENTS ================= */

/**
 * ASSIGN SUBJECT TO TUTOR
 * POST /api/v1/schools/:schoolId/assignments/subject
 */
export const assignSubjectToTutor: RequestHandler = async (req, res) => {
  try {
    const { schoolId } = req.params;
    const { tutorId, sectionSubjectId } = req.body;

    if (!tutorId || !sectionSubjectId) {
      return res.status(400).json({ message: "tutorId and sectionSubjectId are required" });
    }

    const tutor = await prisma.tutor.findFirst({
      where: { id: tutorId, schoolId },
    });

    if (!tutor) {
      return res.status(404).json({ message: "Tutor not found in this school" });
    }

    const sectionSubject = await prisma.sectionSubject.findUnique({
      where: { id: sectionSubjectId },
      include: {
        section: {
          include: { grade: true },
        },
      },
    });

    if (!sectionSubject) {
      return res.status(404).json({ message: "Subject not found" });
    }

    const existingAssignment = await prisma.tutorSubjectAssignment.findFirst({
      where: {
        tutorId,
        sectionSubjectId,
      },
    });

    if (existingAssignment) {
      if (existingAssignment.isActive) {
        return res.status(409).json({ 
          message: `${tutor.name} is already assigned to teach ${sectionSubject.name} in ${sectionSubject.section.grade.name}-${sectionSubject.section.name}` 
        });
      } else {
        const reactivated = await prisma.tutorSubjectAssignment.update({
          where: { id: existingAssignment.id },
          data: { isActive: true },
        });
        return res.status(200).json({
          message: "Assignment reactivated",
          assignment: reactivated,
        });
      }
    }

    const assignment = await prisma.tutorSubjectAssignment.create({
      data: {
        tutorId,
        sectionSubjectId,
        isActive: true,
      },
    });

    await logAudit({
      action: "ASSIGN_SUBJECT_TO_TUTOR",
      actorId: req.user!.userId,
      actorRole: req.user!.role as Role,
      actorEmail: req.user!.email,
      entity: "TutorSubjectAssignment",
      entityId: assignment.id,
      metadata: {
        tutorName: tutor.name,
        subject: sectionSubject.name,
        section: `${sectionSubject.section.grade.name}-${sectionSubject.section.name}`,
      },
    });

    res.status(201).json({
      message: "Subject assigned to tutor successfully",
      assignment: {
        id: assignment.id,
        tutorId,
        tutorName: tutor.name,
        subject: sectionSubject.name,
        grade: sectionSubject.section.grade.name,
        section: sectionSubject.section.name,
      },
    });
  } catch (error) {
    console.error("Assign subject to tutor error:", error);
    
    if ((error as any).code === 'P2002') {
      return res.status(409).json({ 
        message: "This tutor is already assigned to this subject" 
      });
    }
    
    res.status(500).json({ message: "Failed to assign subject" });
  }
};

/**
 * LIST SECTION ASSIGNMENTS
 * GET /api/v1/schools/:schoolId/assignments/sections/:sectionId
 */
export const listSectionAssignments: RequestHandler = async (req, res) => {
  try {
    const { sectionId } = req.params;

    const section = await prisma.section.findUnique({
      where: { id: sectionId },
      include: {
        grade: { select: { id: true, name: true } },
        // NEW: Include multiple class tutors
        classTutors: {
          where: { isActive: true },
          include: {
            tutor: { select: { id: true, name: true, email: true } },
          },
          orderBy: { createdAt: "asc" },
        },
        subjects: {
          where: { isActive: true },
          include: {
            tutorAssignments: {
              where: { isActive: true },
              include: {
                tutor: { select: { id: true, name: true, email: true, phone: true } },
              },
            },
          },
          orderBy: { name: 'asc' },
        },
      },
    });

    if (!section) {
      return res.status(404).json({ message: "Section not found" });
    }

    // Transform response
    res.json({
      ...section,
      // NEW: Array of class tutors
      classTutors: section.classTutors.map(ct => ct.tutor),
      // BACKWARD COMPAT: Single classTutor (first one)
      classTutor: section.classTutors[0]?.tutor || null,
    });
  } catch (error) {
    console.error("List section assignments error:", error);
    res.status(500).json({ message: "Failed to fetch assignments" });
  }
};

/**
 * REMOVE SINGLE ASSIGNMENT
 * DELETE /api/v1/schools/:schoolId/assignments/:assignmentId
 */
export const removeAssignment: RequestHandler = async (req, res) => {
  try {
    const { assignmentId } = req.params;

    const assignment = await prisma.tutorSubjectAssignment.findUnique({
      where: { id: assignmentId },
    });

    if (!assignment) {
      return res.status(404).json({ message: "Assignment not found" });
    }

    await prisma.tutorSubjectAssignment.delete({
      where: { id: assignmentId },
    });

    res.json({ message: "Assignment removed successfully" });
  } catch (error) {
    console.error("Remove assignment error:", error);
    res.status(500).json({ message: "Failed to remove assignment" });
  }
};

/**
 * CHECK DUPLICATE ASSIGNMENT
 * GET /api/v1/schools/:schoolId/assignments/check-duplicate
 */
export const checkDuplicateAssignment: RequestHandler = async (req, res) => {
  try {
    const { tutorId, sectionSubjectId } = req.query;

    if (!tutorId || !sectionSubjectId) {
      return res.status(400).json({ message: "tutorId and sectionSubjectId are required" });
    }

    const existingAssignment = await prisma.tutorSubjectAssignment.findFirst({
      where: {
        tutorId: tutorId as string,
        sectionSubjectId: sectionSubjectId as string,
        isActive: true,
      },
      include: {
        tutor: { select: { name: true } },
        sectionSubject: {
          select: { 
            name: true,
            section: {
              select: {
                name: true,
                grade: { select: { name: true } },
              },
            },
          },
        },
      },
    });

    if (existingAssignment) {
      return res.json({
        isDuplicate: true,
        message: `${existingAssignment.tutor.name} is already assigned to ${existingAssignment.sectionSubject.name} in ${existingAssignment.sectionSubject.section.grade.name}-${existingAssignment.sectionSubject.section.name}`,
        existingAssignment: {
          id: existingAssignment.id,
          tutorName: existingAssignment.tutor.name,
          subject: existingAssignment.sectionSubject.name,
          section: `${existingAssignment.sectionSubject.section.grade.name}-${existingAssignment.sectionSubject.section.name}`,
        },
      });
    }

    res.json({ isDuplicate: false });
  } catch (error) {
    console.error("Check duplicate assignment error:", error);
    res.status(500).json({ message: "Failed to check assignment" });
  }
};