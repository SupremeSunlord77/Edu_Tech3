import { RequestHandler } from "express";
import { prisma } from "../config/database";
import { logAudit } from "../services/audit.service";
import { Role } from "@prisma/client";

/**
 * SMART ASSIGN TUTOR
 * Assigns tutors to subjects at SECTION level (subjects are defined at grade level)
 * 
 * Request body:
 * {
 *   tutorId: string,
 *   assignments: {
 *     "Grade 1:::A": ["Math", "English"],   // Grade:::Section format
 *     "Grade 1:::B": ["Math", "Science"],
 *   },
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

      // 1. Process subject assignments (per section)
      if (assignments && Object.keys(assignments).length > 0) {
        for (const [key, subjectNames] of Object.entries(assignments)) {
          // Parse key - "Grade 1:::A" or "Grade 1-A"
          let gradeName: string;
          let sectionName: string;

          if (key.includes(":::")) {
            const parts = key.split(":::");
            if (parts.length !== 2) {
              errors.push(`Invalid key format: ${key}`);
              continue;
            }
            gradeName = parts[0].trim();
            sectionName = parts[1].trim();
          } else {
            const lastDashIndex = key.lastIndexOf("-");
            if (lastDashIndex === -1) {
              errors.push(`Invalid key format: ${key}`);
              continue;
            }
            gradeName = key.substring(0, lastDashIndex).trim();
            sectionName = key.substring(lastDashIndex + 1).trim();
          }

          // Find grade
          const grade = await tx.grade.findFirst({
            where: {
              schoolId,
              isActive: true,
              name: { equals: gradeName, mode: 'insensitive' }
            },
          });

          if (!grade) {
            errors.push(`Grade not found: ${gradeName}`);
            continue;
          }

          // Find section
          const section = await tx.section.findFirst({
            where: {
              gradeId: grade.id,
              isActive: true,
              name: { equals: sectionName, mode: 'insensitive' }
            },
          });

          if (!section) {
            errors.push(`Section ${sectionName} not found in ${gradeName}`);
            continue;
          }

          // Process each subject
          const subjects = subjectNames as string[];
          for (const subjectName of subjects) {
            const trimmedSubjectName = subjectName.trim();

            // Find GradeSubject
            const gradeSubject = await tx.gradeSubject.findFirst({
              where: {
                gradeId: grade.id,
                isActive: true,
                name: { equals: trimmedSubjectName, mode: 'insensitive' }
              },
            });

            if (!gradeSubject) {
              errors.push(`Subject "${trimmedSubjectName}" not found in ${gradeName}`);
              continue;
            }

            // Find or create SectionSubject
            let sectionSubject = await tx.sectionSubject.findFirst({
              where: {
                sectionId: section.id,
                gradeSubjectId: gradeSubject.id,
              },
            });

            if (!sectionSubject) {
              sectionSubject = await tx.sectionSubject.create({
                data: {
                  sectionId: section.id,
                  gradeSubjectId: gradeSubject.id,
                  isActive: true,
                },
              });
            } else if (!sectionSubject.isActive) {
              await tx.sectionSubject.update({
                where: { id: sectionSubject.id },
                data: { isActive: true },
              });
            }

            // Check if THIS tutor already has this assignment
            const existingAssignment = await tx.tutorSubjectAssignment.findFirst({
              where: {
                tutorId,
                sectionSubjectId: sectionSubject.id,
              },
            });

            if (existingAssignment) {
              if (existingAssignment.isActive) {
                skippedAssignments.push({
                  grade: grade.name,
                  section: section.name,
                  subject: gradeSubject.name,
                  reason: "Already assigned to this tutor",
                });
                continue;
              } else {
                // Check if another tutor is now assigned before reactivating
                const otherTutorAssignment = await tx.tutorSubjectAssignment.findFirst({
                  where: {
                    sectionSubjectId: sectionSubject.id,
                    isActive: true,
                    tutorId: { not: tutorId },
                  },
                  include: {
                    tutor: { select: { name: true } },
                  },
                });

                if (otherTutorAssignment) {
                  errors.push(
                    `${gradeSubject.name} in ${grade.name} - ${section.name} is already assigned to ${otherTutorAssignment.tutor.name}`
                  );
                  continue;
                }

                // Reactivate
                await tx.tutorSubjectAssignment.update({
                  where: { id: existingAssignment.id },
                  data: { isActive: true },
                });
                createdAssignments.push({
                  id: existingAssignment.id,
                  grade: grade.name,
                  section: section.name,
                  subject: gradeSubject.name,
                  reactivated: true,
                });
                continue;
              }
            }

            // Check if ANOTHER tutor is already assigned to this subject in this section
            const anotherTutorAssignment = await tx.tutorSubjectAssignment.findFirst({
              where: {
                sectionSubjectId: sectionSubject.id,
                isActive: true,
              },
              include: {
                tutor: { select: { id: true, name: true } },
              },
            });

            if (anotherTutorAssignment) {
              errors.push(
                `${gradeSubject.name} in ${grade.name} - ${section.name} is already assigned to ${anotherTutorAssignment.tutor.name}`
              );
              continue;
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
              grade: grade.name,
              section: section.name,
              subject: gradeSubject.name,
            });
          }
        }
      }

      // 2. Process class tutor assignments
      const sectionsToAssign: Array<{ gradeName: string; sectionName: string }> = [];

      if (classSections && Array.isArray(classSections)) {
        sectionsToAssign.push(...classSections.map((cs: any) => ({
          gradeName: cs.gradeName.trim(),
          sectionName: cs.sectionName.trim(),
        })));
      } else if (classGrade && classSection) {
        sectionsToAssign.push({ gradeName: classGrade.trim(), sectionName: classSection.trim() });
      }

      for (const { gradeName, sectionName } of sectionsToAssign) {
        const grade = await tx.grade.findFirst({
          where: {
            schoolId,
            isActive: true,
            name: { equals: gradeName, mode: 'insensitive' }
          },
        });

        if (!grade) {
          errors.push(`Grade ${gradeName} not found for class tutor assignment`);
          continue;
        }

        const section = await tx.section.findFirst({
          where: {
            gradeId: grade.id,
            isActive: true,
            name: { equals: sectionName, mode: 'insensitive' }
          },
        });

        if (!section) {
          errors.push(`Section ${sectionName} not found in ${gradeName}`);
          continue;
        }

        const existingClassTutor = await tx.classTutorAssignment.findUnique({
          where: {
            tutorId_sectionId: { tutorId, sectionId: section.id },
          },
        });

        if (existingClassTutor) {
          if (!existingClassTutor.isActive) {
            await tx.classTutorAssignment.update({
              where: { id: existingClassTutor.id },
              data: { isActive: true },
            });
            createdClassTutorAssignments.push({
              id: existingClassTutor.id,
              grade: grade.name,
              section: section.name,
              reactivated: true,
            });
          } else {
            skippedAssignments.push({
              type: "classTutor",
              grade: grade.name,
              section: section.name,
              reason: "Already assigned",
            });
          }
          continue;
        }

        const classTutorAssignment = await tx.classTutorAssignment.create({
          data: {
            tutorId,
            sectionId: section.id,
            isActive: true,
          },
        });

        createdClassTutorAssignments.push({
          id: classTutorAssignment.id,
          grade: grade.name,
          section: section.name,
        });
      }

      return { createdAssignments, skippedAssignments, createdClassTutorAssignments, errors };
    });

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
      },
    });

    // If there are errors (subjects assigned to other tutors), return error response
    if (result.errors.length > 0 && result.createdAssignments.length === 0) {
      return res.status(409).json({
        message: "Cannot assign tutor - subjects already assigned to other tutors",
        errors: result.errors,
      });
    }

    // If some succeeded but some failed
    if (result.errors.length > 0) {
      return res.status(207).json({
        message: "Partial assignment - some subjects already assigned to other tutors",
        tutorId,
        tutorName: tutor.name,
        subjectAssignments: result.createdAssignments,
        classTutorAssignments: result.createdClassTutorAssignments,
        skippedAssignments: result.skippedAssignments.length > 0 ? result.skippedAssignments : undefined,
        errors: result.errors,
      });
    }

    res.status(201).json({
      message: "Tutor assigned successfully",
      tutorId,
      tutorName: tutor.name,
      subjectAssignments: result.createdAssignments,
      classTutorAssignments: result.createdClassTutorAssignments,
      skippedAssignments: result.skippedAssignments.length > 0 ? result.skippedAssignments : undefined,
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

/**
 * LIST ALL ASSIGNMENTS GROUPED BY TUTOR
 */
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
                gradeSubject: true,
                section: {
                  include: { grade: true },
                },
              },
            },
          },
        },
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

    const assignments = tutors
      .filter(tutor => 
        tutor.subjectAssignments.length > 0 || 
        tutor.classTutorSections.length > 0
      )
      .map(tutor => {
        // Group by "Grade:::Section"
        const assignmentsMap: Record<string, string[]> = {};
        
        tutor.subjectAssignments.forEach(sa => {
          const key = `${sa.sectionSubject.section.grade.name}:::${sa.sectionSubject.section.name}`;
          if (!assignmentsMap[key]) {
            assignmentsMap[key] = [];
          }
          assignmentsMap[key].push(sa.sectionSubject.gradeSubject.name);
        });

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
          classTutorSections,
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

/**
 * DELETE ALL TUTOR ASSIGNMENTS
 */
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
      const subjectResult = await tx.tutorSubjectAssignment.deleteMany({
        where: { tutorId },
      });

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
        deleted: result,
      },
    });

    res.json({ message: "All assignments removed", deleted: result });
  } catch (error) {
    console.error("Delete all tutor assignments error:", error);
    res.status(500).json({ message: "Failed to delete assignments" });
  }
};

/**
 * ASSIGN SUBJECT TO TUTOR (per section)
 */
export const assignSubjectToTutor: RequestHandler = async (req, res) => {
  try {
    const { schoolId } = req.params;
    const { tutorId, sectionSubjectId } = req.body;

    if (!tutorId || !sectionSubjectId) {
      return res.status(400).json({ message: "tutorId and sectionSubjectId are required" });
    }

    const tutor = await prisma.tutor.findFirst({
      where: { id: tutorId, schoolId, isActive: true },
    });

    if (!tutor) {
      return res.status(404).json({ message: "Tutor not found" });
    }

    const sectionSubject = await prisma.sectionSubject.findUnique({
      where: { id: sectionSubjectId },
      include: {
        gradeSubject: true,
        section: {
          include: { grade: true },
        },
      },
    });

    if (!sectionSubject) {
      return res.status(404).json({ message: "Section subject not found" });
    }

    // Check existing
    const existing = await prisma.tutorSubjectAssignment.findFirst({
      where: { tutorId, sectionSubjectId },
    });

    if (existing) {
      if (existing.isActive) {
        return res.status(409).json({ message: "Tutor already assigned to this subject in this section" });
      }
      const reactivated = await prisma.tutorSubjectAssignment.update({
        where: { id: existing.id },
        data: { isActive: true },
      });
      return res.json({ message: "Assignment reactivated", assignment: reactivated });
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
        subject: sectionSubject.gradeSubject.name,
        section: sectionSubject.section.name,
        grade: sectionSubject.section.grade.name,
      },
    });

    res.status(201).json({
      message: "Tutor assigned to subject",
      assignment: {
        id: assignment.id,
        tutor: { id: tutor.id, name: tutor.name },
        subject: sectionSubject.gradeSubject.name,
        section: sectionSubject.section.name,
        grade: sectionSubject.section.grade.name,
      },
    });
  } catch (error) {
    console.error("Assign subject to tutor error:", error);
    res.status(500).json({ message: "Failed to assign tutor" });
  }
};

/**
 * LIST SECTION ASSIGNMENTS
 */
export const listSectionAssignments: RequestHandler = async (req, res) => {
  try {
    const { sectionId } = req.params;

    const section = await prisma.section.findUnique({
      where: { id: sectionId },
      include: {
        grade: { select: { id: true, name: true } },
        classTutors: {
          where: { isActive: true },
          include: {
            tutor: { select: { id: true, name: true, email: true } },
          },
          orderBy: { createdAt: "asc" },
        },
        sectionSubjects: {
          where: { isActive: true },
          include: {
            gradeSubject: true,
            tutorAssignments: {
              where: { isActive: true },
              include: {
                tutor: { select: { id: true, name: true, email: true, phone: true } },
              },
            },
          },
        },
      },
    });

    if (!section) {
      return res.status(404).json({ message: "Section not found" });
    }

    res.json({
      id: section.id,
      name: section.name,
      grade: section.grade,
      classTutors: section.classTutors.map(ct => ct.tutor),
      classTutor: section.classTutors[0]?.tutor || null,
      subjects: section.sectionSubjects.map(ss => ({
        id: ss.id,
        gradeSubjectId: ss.gradeSubjectId,
        name: ss.gradeSubject.name,
        tutor: ss.tutorAssignments[0]?.tutor || null,
        tutors: ss.tutorAssignments.map(ta => ta.tutor),
      })),
    });
  } catch (error) {
    console.error("List section assignments error:", error);
    res.status(500).json({ message: "Failed to fetch assignments" });
  }
};

/**
 * REMOVE SINGLE ASSIGNMENT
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

    await prisma.tutorSubjectAssignment.update({
      where: { id: assignmentId },
      data: { isActive: false },
    });

    res.json({ message: "Assignment removed successfully" });
  } catch (error) {
    console.error("Remove assignment error:", error);
    res.status(500).json({ message: "Failed to remove assignment" });
  }
};

/**
 * CHECK DUPLICATE ASSIGNMENT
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
          include: {
            gradeSubject: true,
            section: {
              include: { grade: { select: { name: true } } },
            },
          },
        },
      },
    });

    if (existingAssignment) {
      return res.json({
        isDuplicate: true,
        message: `${existingAssignment.tutor.name} is already assigned to ${existingAssignment.sectionSubject.gradeSubject.name} in ${existingAssignment.sectionSubject.section.grade.name}:::${existingAssignment.sectionSubject.section.name}`,
        existingAssignment: {
          id: existingAssignment.id,
          tutorName: existingAssignment.tutor.name,
          subject: existingAssignment.sectionSubject.gradeSubject.name,
          section: `${existingAssignment.sectionSubject.section.grade.name}:::${existingAssignment.sectionSubject.section.name}`,
        },
      });
    }

    res.json({ isDuplicate: false });
  } catch (error) {
    console.error("Check duplicate assignment error:", error);
    res.status(500).json({ message: "Failed to check assignment" });
  }
};

/* ================= CLASS TUTOR ASSIGNMENTS ================= */

export const assignClassTutors: RequestHandler = async (req, res) => {
  try {
    const { schoolId, sectionId } = req.params;
    const { tutorId, tutorIds } = req.body;

    const tutorIdsToAssign: string[] = tutorIds 
      ? (Array.isArray(tutorIds) ? tutorIds : [tutorIds])
      : (tutorId ? [tutorId] : []);

    if (tutorIdsToAssign.length === 0) {
      return res.status(400).json({ message: "tutorId or tutorIds is required" });
    }

    const section = await prisma.section.findFirst({
      where: { id: sectionId, grade: { schoolId }, isActive: true },
      include: { grade: true },
    });

    if (!section) {
      return res.status(404).json({ message: "Section not found" });
    }

    const tutors = await prisma.tutor.findMany({
      where: { id: { in: tutorIdsToAssign }, schoolId, isActive: true },
    });

    if (tutors.length !== tutorIdsToAssign.length) {
      const foundIds = tutors.map(t => t.id);
      const notFound = tutorIdsToAssign.filter(id => !foundIds.includes(id));
      return res.status(404).json({ message: "Some tutors not found", notFoundIds: notFound });
    }

    const results = await prisma.$transaction(async (tx) => {
      const created: any[] = [];
      const skipped: any[] = [];

      for (const tid of tutorIdsToAssign) {
        const existing = await tx.classTutorAssignment.findUnique({
          where: { tutorId_sectionId: { tutorId: tid, sectionId } },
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
            data: { tutorId: tid, sectionId },
            include: { tutor: { select: { id: true, name: true } } },
          });
          created.push(assignment);
        }
      }

      return { created, skipped };
    });

    res.status(201).json({
      message: `${results.created.length} class tutor(s) assigned`,
      created: results.created,
      skipped: results.skipped,
    });
  } catch (error) {
    console.error("Assign class tutors error:", error);
    res.status(500).json({ message: "Failed to assign class tutors" });
  }
};

export const listClassTutors: RequestHandler = async (req, res) => {
  try {
    const { schoolId, sectionId } = req.params;

    const section = await prisma.section.findFirst({
      where: { id: sectionId, grade: { schoolId } },
      include: {
        grade: true,
        classTutors: {
          where: { isActive: true },
          include: {
            tutor: { select: { id: true, name: true, email: true, phone: true } },
          },
          orderBy: { createdAt: "asc" },
        },
      },
    });

    if (!section) {
      return res.status(404).json({ message: "Section not found" });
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

export const removeClassTutor: RequestHandler = async (req, res) => {
  try {
    const { schoolId, sectionId, tutorId } = req.params;

    const section = await prisma.section.findFirst({
      where: { id: sectionId, grade: { schoolId } },
      include: { grade: true },
    });

    if (!section) {
      return res.status(404).json({ message: "Section not found" });
    }

    const assignment = await prisma.classTutorAssignment.findUnique({
      where: { tutorId_sectionId: { tutorId, sectionId } },
      include: { tutor: { select: { name: true } } },
    });

    if (!assignment) {
      return res.status(404).json({ message: "Class tutor assignment not found" });
    }

    await prisma.classTutorAssignment.delete({ where: { id: assignment.id } });

    res.json({ 
      message: "Class tutor removed",
      removed: { tutorId, tutorName: assignment.tutor.name, sectionId },
    });
  } catch (error) {
    console.error("Remove class tutor error:", error);
    res.status(500).json({ message: "Failed to remove class tutor" });
  }
};

export const removeAllClassTutors: RequestHandler = async (req, res) => {
  try {
    const { schoolId, sectionId } = req.params;

    const section = await prisma.section.findFirst({
      where: { id: sectionId, grade: { schoolId } },
    });

    if (!section) {
      return res.status(404).json({ message: "Section not found" });
    }

    const result = await prisma.classTutorAssignment.deleteMany({
      where: { sectionId },
    });

    res.json({ message: `${result.count} class tutor(s) removed`, removedCount: result.count });
  } catch (error) {
    console.error("Remove all class tutors error:", error);
    res.status(500).json({ message: "Failed to remove class tutors" });
  }
};

export const listAllClassTutorAssignments: RequestHandler = async (req, res) => {
  try {
    const { schoolId } = req.params;

    const tutorsWithAssignments = await prisma.tutor.findMany({
      where: {
        schoolId,
        isActive: true,
        classTutorSections: { some: { isActive: true } },
      },
      include: {
        classTutorSections: {
          where: { isActive: true },
          include: {
            section: {
              include: { grade: { select: { id: true, name: true } } },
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
    res.status(500).json({ message: "Failed to list assignments" });
  }
};

export const bulkAssignClassTutor: RequestHandler = async (req, res) => {
  try {
    const { schoolId } = req.params;
    const { tutorId, sectionIds } = req.body;

    if (!tutorId || !sectionIds || !Array.isArray(sectionIds) || sectionIds.length === 0) {
      return res.status(400).json({ message: "tutorId and sectionIds array are required" });
    }

    const tutor = await prisma.tutor.findFirst({
      where: { id: tutorId, schoolId, isActive: true },
    });

    if (!tutor) {
      return res.status(404).json({ message: "Tutor not found" });
    }

    const sections = await prisma.section.findMany({
      where: { id: { in: sectionIds }, grade: { schoolId }, isActive: true },
      include: { grade: true },
    });

    if (sections.length !== sectionIds.length) {
      const foundIds = sections.map(s => s.id);
      const notFound = sectionIds.filter((id: string) => !foundIds.includes(id));
      return res.status(404).json({ message: "Some sections not found", notFoundIds: notFound });
    }

    const results = await prisma.$transaction(async (tx) => {
      const created: any[] = [];
      const skipped: any[] = [];

      for (const section of sections) {
        const existing = await tx.classTutorAssignment.findUnique({
          where: { tutorId_sectionId: { tutorId, sectionId: section.id } },
        });

        if (existing) {
          if (!existing.isActive) {
            await tx.classTutorAssignment.update({
              where: { id: existing.id },
              data: { isActive: true },
            });
            created.push({ sectionId: section.id, gradeName: section.grade.name, sectionName: section.name, reactivated: true });
          } else {
            skipped.push({ sectionId: section.id, gradeName: section.grade.name, sectionName: section.name, reason: "Already assigned" });
          }
        } else {
          await tx.classTutorAssignment.create({ data: { tutorId, sectionId: section.id } });
          created.push({ sectionId: section.id, gradeName: section.grade.name, sectionName: section.name });
        }
      }

      return { created, skipped };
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
    res.status(500).json({ message: "Failed to bulk assign" });
  }
};