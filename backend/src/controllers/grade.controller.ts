import { RequestHandler } from "express";
import { prisma } from "../config/database";
import { logAudit } from "../services/audit.service";
import { Role } from "@prisma/client";

/* ================= CREATE GRADE ================= */
/**
 * Creates a grade with MASTER subjects at grade level
 * Sections are created WITHOUT subjects initially
 * Subjects must be assigned to sections separately
 * 
 * Body: {
 *   gradeName: string,
 *   order?: number,
 *   subjects: string[],     // Master subjects for the grade
 *   sections: [{ name: string, subjects?: string[] }]  // Optional: assign subjects to sections
 * }
 */
export const createGrade: RequestHandler = async (req, res) => {
  try {
    const { schoolId } = req.params;
    const { gradeName, order, subjects, sections } = req.body;

    if (!gradeName || !sections || sections.length === 0) {
      return res.status(400).json({ 
        message: "gradeName and at least one section are required" 
      });
    }

    if (!subjects || subjects.length === 0) {
      return res.status(400).json({ 
        message: "At least one subject is required" 
      });
    }

    const existingGrade = await prisma.grade.findFirst({
      where: { schoolId, name: gradeName },
    });

    if (existingGrade) {
      return res.status(409).json({ message: "Grade already exists in this school" });
    }

    const gradeOrder = order ?? (await prisma.grade.count({ where: { schoolId } })) + 1;

    const result = await prisma.$transaction(async (tx) => {
      // 1. Create grade
      const grade = await tx.grade.create({
        data: {
          name: gradeName,
          schoolId,
          order: gradeOrder,
          isActive: true,
        },
      });

      // 2. Create grade-level MASTER subjects
      const createdSubjects: any[] = [];
      for (const subjectName of subjects) {
        const gradeSubject = await tx.gradeSubject.create({
          data: {
            name: subjectName.trim(),
            gradeId: grade.id,
            isActive: true,
          },
        });
        createdSubjects.push(gradeSubject);
      }

      // 3. Create sections
      const createdSections: any[] = [];
      for (const sectionData of sections) {
        const section = await tx.section.create({
          data: {
            name: sectionData.name,
            gradeId: grade.id,
            isActive: true,
          },
        });

        // 4. If section has subjects specified, assign them; otherwise assign ALL grade subjects
        const sectionSubjectNames = sectionData.subjects && sectionData.subjects.length > 0
          ? sectionData.subjects
          : subjects; // Default: all grade subjects

        const sectionSubjects: any[] = [];
        for (const subjectName of sectionSubjectNames) {
          const gradeSubject = createdSubjects.find(
            s => s.name.toLowerCase() === subjectName.trim().toLowerCase()
          );
          if (gradeSubject) {
            const sectionSubject = await tx.sectionSubject.create({
              data: {
                sectionId: section.id,
                gradeSubjectId: gradeSubject.id,
                isActive: true,
              },
            });
            sectionSubjects.push({ ...sectionSubject, name: gradeSubject.name });
          }
        }

        createdSections.push({ ...section, subjects: sectionSubjects });
      }

      return { grade, subjects: createdSubjects, sections: createdSections };
    });

    await logAudit({
      action: "CREATE_GRADE",
      actorId: req.user!.userId,
      actorRole: req.user!.role as Role,
      actorEmail: req.user!.email,
      entity: "Grade",
      entityId: result.grade.id,
      metadata: {
        gradeName: result.grade.name,
        subjectsCount: result.subjects.length,
        sectionsCount: result.sections.length,
        schoolId,
      },
    });

    res.status(201).json({
      id: result.grade.id,
      name: result.grade.name,
      order: result.grade.order,
      subjects: result.subjects.map(s => ({ id: s.id, name: s.name })),
      sections: result.sections.map(s => ({ 
        id: s.id, 
        name: s.name,
        subjects: s.subjects.map((sub: any) => ({ id: sub.id, name: sub.name }))
      })),
      message: "Grade created successfully",
    });
  } catch (error) {
    console.error("Create grade error:", error);
    res.status(500).json({ message: "Failed to create grade" });
  }
};

/* ================= LIST GRADES ================= */
export const listGrades: RequestHandler = async (req, res) => {
  try {
    const { schoolId } = req.params;

    const grades = await prisma.grade.findMany({
      where: { schoolId, isActive: true },
      include: {
        // Grade-level MASTER subjects
        subjects: {
          where: { isActive: true },
          orderBy: { name: 'asc' },
        },
        sections: {
          where: { isActive: true },
          include: {
            classTutors: {
              where: { isActive: true },
              include: {
                tutor: { select: { id: true, name: true, email: true } },
              },
              orderBy: { createdAt: "asc" },
            },
            // Section-specific subjects with tutor assignments
            sectionSubjects: {
              where: { isActive: true },
              include: {
                gradeSubject: true,
                tutorAssignments: {
                  where: { isActive: true },
                  include: {
                    tutor: { select: { id: true, name: true, email: true } },
                  },
                },
              },
            },
          },
          orderBy: { name: 'asc' },
        },
      },
      orderBy: { order: 'asc' },
    });

    // Transform response
    const gradesFormatted = grades.map(grade => ({
      id: grade.id,
      name: grade.name,
      order: grade.order,
      isActive: grade.isActive,
      // MASTER subjects at grade level
      subjects: grade.subjects.map(s => ({ id: s.id, name: s.name })),
      sections: grade.sections.map(section => ({
        id: section.id,
        name: section.name,
        isActive: section.isActive,
        gradeId: section.gradeId,
        classTutors: section.classTutors.map(ct => ({
          assignmentId: ct.id,
          ...ct.tutor,
        })),
        classTutor: section.classTutors[0]?.tutor || null,
        // Subjects assigned to THIS section (may be subset of grade subjects)
        subjects: section.sectionSubjects.map(ss => ({
          id: ss.id,
          gradeSubjectId: ss.gradeSubjectId,
          name: ss.gradeSubject.name,
          tutor: ss.tutorAssignments[0]?.tutor || null,
          tutors: ss.tutorAssignments.map(ta => ta.tutor),
        })),
      })),
    }));

    res.json(gradesFormatted);
  } catch (error) {
    console.error("List grades error:", error);
    res.status(500).json({ message: "Failed to fetch grades" });
  }
};

/* ================= GET GRADE BY ID ================= */
export const getGrade: RequestHandler = async (req, res) => {
  try {
    const { gradeId } = req.params;

    const grade = await prisma.grade.findUnique({
      where: { id: gradeId },
      include: {
        school: { select: { id: true, name: true, code: true } },
        subjects: {
          where: { isActive: true },
          orderBy: { name: 'asc' },
        },
        sections: {
          where: { isActive: true },
          include: {
            classTutors: {
              where: { isActive: true },
              include: {
                tutor: { select: { id: true, name: true, email: true } },
              },
            },
            sectionSubjects: {
              where: { isActive: true },
              include: {
                gradeSubject: true,
                tutorAssignments: {
                  where: { isActive: true },
                  include: {
                    tutor: { select: { id: true, name: true, email: true } },
                  },
                },
              },
            },
          },
          orderBy: { name: 'asc' },
        },
      },
    });

    if (!grade) {
      return res.status(404).json({ message: "Grade not found" });
    }

    res.json({
      ...grade,
      subjects: grade.subjects.map(s => ({ id: s.id, name: s.name })),
      sections: grade.sections.map(section => ({
        id: section.id,
        name: section.name,
        classTutors: section.classTutors.map(ct => ct.tutor),
        classTutor: section.classTutors[0]?.tutor || null,
        subjects: section.sectionSubjects.map(ss => ({
          id: ss.id,
          gradeSubjectId: ss.gradeSubjectId,
          name: ss.gradeSubject.name,
          tutor: ss.tutorAssignments[0]?.tutor || null,
          tutors: ss.tutorAssignments.map(ta => ta.tutor),
        })),
      })),
    });
  } catch (error) {
    console.error("Get grade error:", error);
    res.status(500).json({ message: "Failed to fetch grade" });
  }
};

/* ================= UPDATE GRADE ================= */
/**
 * Update grade with master subjects
 * Updating subjects does NOT automatically update section subjects
 */
export const updateGrade: RequestHandler = async (req, res) => {
  try {
    const { gradeId } = req.params;
    const { gradeName, name, order, isActive, subjects, sections } = req.body;

    const newGradeName = gradeName || name;

    const existingGrade = await prisma.grade.findUnique({
      where: { id: gradeId },
      include: {
        subjects: { where: { isActive: true } },
        sections: {
          where: { isActive: true },
          include: {
            sectionSubjects: { where: { isActive: true } },
          },
        },
      },
    });

    if (!existingGrade) {
      return res.status(404).json({ message: "Grade not found" });
    }

    if (newGradeName && newGradeName !== existingGrade.name) {
      const nameConflict = await prisma.grade.findFirst({
        where: {
          schoolId: existingGrade.schoolId,
          name: newGradeName,
          id: { not: gradeId },
        },
      });
      if (nameConflict) {
        return res.status(409).json({ message: "A grade with this name already exists" });
      }
    }

    const result = await prisma.$transaction(async (tx) => {
      const changes = {
        subjectsAdded: 0,
        subjectsRemoved: 0,
        sectionsAdded: 0,
        sectionsUpdated: 0,
        sectionsDeleted: 0,
      };

      // 1. Update grade basic info
      const updatedGrade = await tx.grade.update({
        where: { id: gradeId },
        data: {
          ...(newGradeName && { name: newGradeName }),
          ...(order !== undefined && { order }),
          ...(isActive !== undefined && { isActive }),
        },
      });

      // 2. Update grade-level MASTER subjects
      if (subjects && Array.isArray(subjects)) {
        const currentSubjectNames = existingGrade.subjects.map(s => s.name.toLowerCase());
        const newSubjectNames = (subjects as string[]).map(s => s.toLowerCase());

        // Add new subjects to grade master list
        for (const subjectName of subjects as string[]) {
          if (!currentSubjectNames.includes(subjectName.toLowerCase())) {
            // Check for inactive subject to reactivate
            const inactiveSubject = await tx.gradeSubject.findFirst({
              where: { gradeId, name: { equals: subjectName, mode: 'insensitive' }, isActive: false },
            });

            if (inactiveSubject) {
              await tx.gradeSubject.update({
                where: { id: inactiveSubject.id },
                data: { isActive: true },
              });
            } else {
              await tx.gradeSubject.create({
                data: {
                  name: subjectName.trim(),
                  gradeId,
                  isActive: true,
                },
              });
            }
            changes.subjectsAdded++;
          }
        }

        // Remove subjects not in new list from grade master (soft delete)
        for (const subject of existingGrade.subjects) {
          if (!newSubjectNames.includes(subject.name.toLowerCase())) {
            await tx.gradeSubject.update({
              where: { id: subject.id },
              data: { isActive: false },
            });
            // Also deactivate from all sections
            await tx.sectionSubject.updateMany({
              where: { gradeSubjectId: subject.id },
              data: { isActive: false },
            });
            changes.subjectsRemoved++;
          }
        }
      }

      // 3. Update sections
      if (sections && Array.isArray(sections)) {
        // Get all current grade subjects for reference
        const allGradeSubjects = await tx.gradeSubject.findMany({
          where: { gradeId, isActive: true },
        });

        const incomingSectionIds = sections.filter((s: any) => s.id).map((s: any) => s.id);

        // Delete sections not in incoming list
        const sectionsToDelete = existingGrade.sections.filter(
          s => !incomingSectionIds.includes(s.id)
        );
        for (const section of sectionsToDelete) {
          await tx.section.update({
            where: { id: section.id },
            data: { isActive: false },
          });
          await tx.sectionSubject.updateMany({
            where: { sectionId: section.id },
            data: { isActive: false },
          });
          changes.sectionsDeleted++;
        }

        // Process incoming sections
        for (const sectionData of sections) {
          if (sectionData.id) {
            // UPDATE EXISTING SECTION
            const existingSection = existingGrade.sections.find(s => s.id === sectionData.id);
            
            // Update section name if changed
            if (existingSection && sectionData.name !== existingSection.name) {
              await tx.section.update({
                where: { id: sectionData.id },
                data: { name: sectionData.name },
              });
            }

            // UPDATE SECTION SUBJECTS if provided
            if (sectionData.subjects && Array.isArray(sectionData.subjects)) {
              const sectionSubjectNames = sectionData.subjects.map((s: any) => 
                typeof s === 'string' ? s.toLowerCase() : s.name?.toLowerCase()
              ).filter(Boolean);

              // Get current section subjects
              const currentSectionSubjects = await tx.sectionSubject.findMany({
                where: { sectionId: sectionData.id },
                include: { gradeSubject: true },
              });

              const currentSubjectNames = currentSectionSubjects
                .filter(ss => ss.isActive)
                .map(ss => ss.gradeSubject.name.toLowerCase());

              // Add new subjects to section
              for (const subjectName of sectionData.subjects) {
                const normalizedName = (typeof subjectName === 'string' ? subjectName : subjectName.name).toLowerCase();
                
                if (!currentSubjectNames.includes(normalizedName)) {
                  const gradeSubject = allGradeSubjects.find(
                    gs => gs.name.toLowerCase() === normalizedName
                  );
                  
                  if (gradeSubject) {
                    // Check if exists but inactive
                    const existingSS = currentSectionSubjects.find(
                      ss => ss.gradeSubjectId === gradeSubject.id
                    );
                    
                    if (existingSS) {
                      await tx.sectionSubject.update({
                        where: { id: existingSS.id },
                        data: { isActive: true },
                      });
                    } else {
                      await tx.sectionSubject.create({
                        data: {
                          sectionId: sectionData.id,
                          gradeSubjectId: gradeSubject.id,
                          isActive: true,
                        },
                      });
                    }
                  }
                }
              }

              // Remove subjects not in new list
              for (const ss of currentSectionSubjects) {
                if (ss.isActive && !sectionSubjectNames.includes(ss.gradeSubject.name.toLowerCase())) {
                  await tx.sectionSubject.update({
                    where: { id: ss.id },
                    data: { isActive: false },
                  });
                }
              }
            }

            changes.sectionsUpdated++;
          } else {
            // CREATE NEW SECTION
            const newSection = await tx.section.create({
              data: {
                name: sectionData.name,
                gradeId,
                isActive: true,
              },
            });

            // Assign subjects to new section
            if (sectionData.subjects && Array.isArray(sectionData.subjects)) {
              for (const subjectName of sectionData.subjects) {
                const normalizedName = (typeof subjectName === 'string' ? subjectName : subjectName.name).toLowerCase();
                const gradeSubject = allGradeSubjects.find(
                  gs => gs.name.toLowerCase() === normalizedName
                );
                if (gradeSubject) {
                  await tx.sectionSubject.create({
                    data: {
                      sectionId: newSection.id,
                      gradeSubjectId: gradeSubject.id,
                      isActive: true,
                    },
                  });
                }
              }
            }
            changes.sectionsAdded++;
          }
        }
      }

      return { grade: updatedGrade, changes };
    });

    // Fetch final state
    const finalGrade = await prisma.grade.findUnique({
      where: { id: gradeId },
      include: {
        subjects: { where: { isActive: true }, orderBy: { name: 'asc' } },
        sections: { 
          where: { isActive: true }, 
          orderBy: { name: 'asc' },
          include: {
            sectionSubjects: {
              where: { isActive: true },
              include: { gradeSubject: true },
            },
          },
        },
      },
    });

    await logAudit({
      action: "UPDATE_GRADE",
      actorId: req.user!.userId,
      actorRole: req.user!.role as Role,
      actorEmail: req.user!.email,
      entity: "Grade",
      entityId: gradeId,
      metadata: {
        gradeName: finalGrade!.name,
        changes: result.changes,
      },
    });

    res.json({
      id: finalGrade!.id,
      name: finalGrade!.name,
      order: finalGrade!.order,
      subjects: finalGrade!.subjects.map(s => ({ id: s.id, name: s.name })),
      sections: finalGrade!.sections.map(s => ({ 
        id: s.id, 
        name: s.name,
        subjects: s.sectionSubjects.map(ss => ({ 
          id: ss.id, 
          gradeSubjectId: ss.gradeSubjectId,
          name: ss.gradeSubject.name 
        })),
      })),
      changes: result.changes,
      message: "Grade updated successfully",
    });
  } catch (error) {
    console.error("Update grade error:", error);
    res.status(500).json({ message: "Failed to update grade" });
  }
};

/* ================= DELETE GRADE ================= */
export const deleteGrade: RequestHandler = async (req, res) => {
  try {
    const { gradeId } = req.params;

    const grade = await prisma.grade.findUnique({ where: { id: gradeId } });

    if (!grade) {
      return res.status(404).json({ message: "Grade not found" });
    }

    await prisma.grade.delete({ where: { id: gradeId } });

    await logAudit({
      action: "DELETE_GRADE",
      actorId: req.user!.userId,
      actorRole: req.user!.role as Role,
      actorEmail: req.user!.email,
      entity: "Grade",
      entityId: gradeId,
      metadata: { gradeName: grade.name },
    });

    res.json({ message: "Grade deleted successfully" });
  } catch (error) {
    console.error("Delete grade error:", error);
    res.status(500).json({ message: "Failed to delete grade" });
  }
};

/* ================= SECTION MANAGEMENT ================= */

export const addSection: RequestHandler = async (req, res) => {
  try {
    const { gradeId } = req.params;
    const { name, subjects: subjectNames } = req.body;

    if (!name) {
      return res.status(400).json({ message: "Section name is required" });
    }

    const grade = await prisma.grade.findUnique({
      where: { id: gradeId },
      include: { subjects: { where: { isActive: true } } },
    });

    if (!grade) {
      return res.status(404).json({ message: "Grade not found" });
    }

    const existingSection = await prisma.section.findFirst({
      where: { gradeId, name, isActive: true },
    });

    if (existingSection) {
      return res.status(409).json({ message: "Section already exists in this grade" });
    }

    const result = await prisma.$transaction(async (tx) => {
      const section = await tx.section.create({
        data: { name, gradeId, isActive: true },
      });

      // Assign specified subjects or all grade subjects
      const subjectsToAssign = subjectNames && subjectNames.length > 0
        ? grade.subjects.filter(gs => 
            subjectNames.some((sn: string) => sn.toLowerCase() === gs.name.toLowerCase())
          )
        : grade.subjects; // Default: all grade subjects

      const sectionSubjects = [];
      for (const gradeSubject of subjectsToAssign) {
        const ss = await tx.sectionSubject.create({
          data: {
            sectionId: section.id,
            gradeSubjectId: gradeSubject.id,
            isActive: true,
          },
        });
        sectionSubjects.push({ ...ss, name: gradeSubject.name });
      }

      return { section, subjects: sectionSubjects };
    });

    res.status(201).json({
      id: result.section.id,
      name: result.section.name,
      subjects: result.subjects.map(s => ({ id: s.id, name: s.name })),
    });
  } catch (error) {
    console.error("Add section error:", error);
    res.status(500).json({ message: "Failed to add section" });
  }
};

export const updateSection: RequestHandler = async (req, res) => {
  try {
    const { sectionId } = req.params;
    const { name } = req.body;

    const existingSection = await prisma.section.findUnique({
      where: { id: sectionId },
    });

    if (!existingSection) {
      return res.status(404).json({ message: "Section not found" });
    }

    if (name && name !== existingSection.name) {
      const nameConflict = await prisma.section.findFirst({
        where: {
          gradeId: existingSection.gradeId,
          name,
          id: { not: sectionId },
          isActive: true,
        },
      });
      if (nameConflict) {
        return res.status(409).json({ message: "A section with this name already exists" });
      }
    }

    const updatedSection = await prisma.section.update({
      where: { id: sectionId },
      data: { name },
    });

    res.json(updatedSection);
  } catch (error) {
    console.error("Update section error:", error);
    res.status(500).json({ message: "Failed to update section" });
  }
};

export const deleteSection: RequestHandler = async (req, res) => {
  try {
    const { sectionId } = req.params;

    const section = await prisma.section.findUnique({ where: { id: sectionId } });

    if (!section) {
      return res.status(404).json({ message: "Section not found" });
    }

    await prisma.section.delete({ where: { id: sectionId } });

    await logAudit({
      action: "DELETE_SECTION",
      actorId: req.user!.userId,
      actorRole: req.user!.role as Role,
      actorEmail: req.user!.email,
      entity: "Section",
      entityId: sectionId,
      metadata: { sectionName: section.name },
    });

    res.json({ message: "Section deleted successfully" });
  } catch (error) {
    console.error("Delete section error:", error);
    res.status(500).json({ message: "Failed to delete section" });
  }
};

/* ================= GRADE SUBJECT MANAGEMENT (Master List) ================= */

export const addSubjectToGrade: RequestHandler = async (req, res) => {
  try {
    const { gradeId } = req.params;
    const { name } = req.body;

    if (!name) {
      return res.status(400).json({ message: "Subject name is required" });
    }

    const grade = await prisma.grade.findUnique({ where: { id: gradeId } });

    if (!grade) {
      return res.status(404).json({ message: "Grade not found" });
    }

    const existingSubject = await prisma.gradeSubject.findFirst({
      where: { gradeId, name: { equals: name, mode: 'insensitive' } },
    });

    if (existingSubject) {
      if (existingSubject.isActive) {
        return res.status(409).json({ message: "Subject already exists in this grade" });
      } else {
        // Reactivate
        const reactivated = await prisma.gradeSubject.update({
          where: { id: existingSubject.id },
          data: { isActive: true },
        });
        return res.json({ id: reactivated.id, name: reactivated.name, reactivated: true });
      }
    }

    const subject = await prisma.gradeSubject.create({
      data: { name: name.trim(), gradeId, isActive: true },
    });

    res.status(201).json({ id: subject.id, name: subject.name });
  } catch (error) {
    console.error("Add subject to grade error:", error);
    res.status(500).json({ message: "Failed to add subject" });
  }
};

export const deleteSubjectFromGrade: RequestHandler = async (req, res) => {
  try {
    const { subjectId } = req.params;

    const subject = await prisma.gradeSubject.findUnique({
      where: { id: subjectId },
    });

    if (!subject) {
      return res.status(404).json({ message: "Subject not found" });
    }

    await prisma.$transaction(async (tx) => {
      await tx.gradeSubject.update({
        where: { id: subjectId },
        data: { isActive: false },
      });
      // Also remove from all sections
      await tx.sectionSubject.updateMany({
        where: { gradeSubjectId: subjectId },
        data: { isActive: false },
      });
    });

    res.json({ message: "Subject deleted from grade and all sections" });
  } catch (error) {
    console.error("Delete subject from grade error:", error);
    res.status(500).json({ message: "Failed to delete subject" });
  }
};

export const getGradeSubjects: RequestHandler = async (req, res) => {
  try {
    const { gradeId } = req.params;

    const subjects = await prisma.gradeSubject.findMany({
      where: { gradeId, isActive: true },
      orderBy: { name: 'asc' },
    });

    res.json(subjects.map(s => ({ id: s.id, name: s.name })));
  } catch (error) {
    console.error("Get grade subjects error:", error);
    res.status(500).json({ message: "Failed to fetch subjects" });
  }
};

/* ================= SECTION SUBJECT MANAGEMENT ================= */

/**
 * Assign a grade subject to a section
 * POST /grades/:gradeId/sections/:sectionId/subjects
 * Body: { subjectId: string } OR { subjectName: string }
 */
export const addSubjectToSection: RequestHandler = async (req, res) => {
  try {
    const { gradeId, sectionId } = req.params;
    const { subjectId, subjectName } = req.body;

    if (!subjectId && !subjectName) {
      return res.status(400).json({ message: "subjectId or subjectName is required" });
    }

    const section = await prisma.section.findFirst({
      where: { id: sectionId, gradeId },
    });

    if (!section) {
      return res.status(404).json({ message: "Section not found in this grade" });
    }

    // Find the grade subject
    let gradeSubject;
    if (subjectId) {
      gradeSubject = await prisma.gradeSubject.findFirst({
        where: { id: subjectId, gradeId, isActive: true },
      });
    } else {
      gradeSubject = await prisma.gradeSubject.findFirst({
        where: { gradeId, name: { equals: subjectName, mode: 'insensitive' }, isActive: true },
      });
    }

    if (!gradeSubject) {
      return res.status(404).json({ message: "Subject not found in this grade's master list" });
    }

    // Check if already assigned
    const existing = await prisma.sectionSubject.findFirst({
      where: { sectionId, gradeSubjectId: gradeSubject.id },
    });

    if (existing) {
      if (existing.isActive) {
        return res.status(409).json({ message: "Subject already assigned to this section" });
      }
      // Reactivate
      const reactivated = await prisma.sectionSubject.update({
        where: { id: existing.id },
        data: { isActive: true },
      });
      return res.json({ 
        id: reactivated.id, 
        gradeSubjectId: gradeSubject.id,
        name: gradeSubject.name, 
        reactivated: true 
      });
    }

    const sectionSubject = await prisma.sectionSubject.create({
      data: {
        sectionId,
        gradeSubjectId: gradeSubject.id,
        isActive: true,
      },
    });

    res.status(201).json({
      id: sectionSubject.id,
      gradeSubjectId: gradeSubject.id,
      name: gradeSubject.name,
    });
  } catch (error) {
    console.error("Add subject to section error:", error);
    res.status(500).json({ message: "Failed to add subject to section" });
  }
};

/**
 * Remove a subject from a section
 * DELETE /grades/:gradeId/sections/:sectionId/subjects/:sectionSubjectId
 */
export const removeSubjectFromSection: RequestHandler = async (req, res) => {
  try {
    const { sectionSubjectId } = req.params;

    const sectionSubject = await prisma.sectionSubject.findUnique({
      where: { id: sectionSubjectId },
      include: { gradeSubject: true },
    });

    if (!sectionSubject) {
      return res.status(404).json({ message: "Section subject not found" });
    }

    await prisma.sectionSubject.update({
      where: { id: sectionSubjectId },
      data: { isActive: false },
    });

    res.json({ 
      message: "Subject removed from section",
      removedSubject: sectionSubject.gradeSubject.name,
    });
  } catch (error) {
    console.error("Remove subject from section error:", error);
    res.status(500).json({ message: "Failed to remove subject from section" });
  }
};

/**
 * Get subjects for a section
 * GET /grades/:gradeId/sections/:sectionId/subjects
 */
export const getSectionSubjects: RequestHandler = async (req, res) => {
  try {
    const { sectionId } = req.params;

    const sectionSubjects = await prisma.sectionSubject.findMany({
      where: { sectionId, isActive: true },
      include: {
        gradeSubject: true,
        tutorAssignments: {
          where: { isActive: true },
          include: {
            tutor: { select: { id: true, name: true, email: true } },
          },
        },
      },
      orderBy: { gradeSubject: { name: 'asc' } },
    });

    res.json(sectionSubjects.map(ss => ({
      id: ss.id,
      gradeSubjectId: ss.gradeSubjectId,
      name: ss.gradeSubject.name,
      tutor: ss.tutorAssignments[0]?.tutor || null,
      tutors: ss.tutorAssignments.map(ta => ta.tutor),
    })));
  } catch (error) {
    console.error("Get section subjects error:", error);
    res.status(500).json({ message: "Failed to fetch section subjects" });
  }
};

/**
 * Update section subjects (bulk assign/remove)
 * PUT /grades/:gradeId/sections/:sectionId/subjects
 * Body: { subjects: string[] } - array of subject names to assign
 */
export const updateSectionSubjects: RequestHandler = async (req, res) => {
  try {
    const { gradeId, sectionId } = req.params;
    const { subjects: subjectNames } = req.body;

    if (!subjectNames || !Array.isArray(subjectNames)) {
      return res.status(400).json({ message: "subjects array is required" });
    }

    const section = await prisma.section.findFirst({
      where: { id: sectionId, gradeId },
    });

    if (!section) {
      return res.status(404).json({ message: "Section not found in this grade" });
    }

    const gradeSubjects = await prisma.gradeSubject.findMany({
      where: { gradeId, isActive: true },
    });

    const currentSectionSubjects = await prisma.sectionSubject.findMany({
      where: { sectionId, isActive: true },
      include: { gradeSubject: true },
    });

    const result = await prisma.$transaction(async (tx) => {
      const added: string[] = [];
      const removed: string[] = [];

      const newSubjectNamesLower = subjectNames.map((n: string) => n.toLowerCase());
      const currentSubjectNamesLower = currentSectionSubjects.map(ss => ss.gradeSubject.name.toLowerCase());

      // Add new subjects
      for (const subjectName of subjectNames) {
        if (!currentSubjectNamesLower.includes(subjectName.toLowerCase())) {
          const gradeSubject = gradeSubjects.find(
            gs => gs.name.toLowerCase() === subjectName.toLowerCase()
          );
          if (gradeSubject) {
            // Check if exists but inactive
            const existing = await tx.sectionSubject.findFirst({
              where: { sectionId, gradeSubjectId: gradeSubject.id },
            });
            if (existing) {
              await tx.sectionSubject.update({
                where: { id: existing.id },
                data: { isActive: true },
              });
            } else {
              await tx.sectionSubject.create({
                data: {
                  sectionId,
                  gradeSubjectId: gradeSubject.id,
                  isActive: true,
                },
              });
            }
            added.push(gradeSubject.name);
          }
        }
      }

      // Remove subjects not in new list
      for (const ss of currentSectionSubjects) {
        if (!newSubjectNamesLower.includes(ss.gradeSubject.name.toLowerCase())) {
          await tx.sectionSubject.update({
            where: { id: ss.id },
            data: { isActive: false },
          });
          removed.push(ss.gradeSubject.name);
        }
      }

      return { added, removed };
    });

    // Fetch updated subjects
    const updatedSubjects = await prisma.sectionSubject.findMany({
      where: { sectionId, isActive: true },
      include: { gradeSubject: true },
      orderBy: { gradeSubject: { name: 'asc' } },
    });

    res.json({
      subjects: updatedSubjects.map(ss => ({
        id: ss.id,
        gradeSubjectId: ss.gradeSubjectId,
        name: ss.gradeSubject.name,
      })),
      changes: result,
    });
  } catch (error) {
    console.error("Update section subjects error:", error);
    res.status(500).json({ message: "Failed to update section subjects" });
  }
};

export const getSchoolSubjects: RequestHandler = async (req, res) => {
  try {
    const { schoolId } = req.params;

    const subjects = await prisma.gradeSubject.findMany({
      where: {
        grade: { schoolId },
        isActive: true,
      },
      select: { name: true },
      distinct: ['name'],
      orderBy: { name: 'asc' },
    });

    res.json(subjects.map(s => s.name));
  } catch (error) {
    console.error("Get school subjects error:", error);
    res.status(500).json({ message: "Failed to fetch subjects" });
  }
};