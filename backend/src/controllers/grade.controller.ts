import { RequestHandler } from "express";
import { prisma } from "../config/database";
import { logAudit } from "../services/audit.service";
import { Role } from "@prisma/client";

/* ================= CREATE GRADE ================= */
/**
 * Creates a grade with subjects from school-level master list
 * Sections are created WITHOUT subjects initially
 * Subjects must be assigned to sections separately
 * 
 * Body: {
 *   gradeName: string,
 *   order?: number,
 *   subjects: string[],     // Subjects to create at SCHOOL level (if they don't exist)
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
        },
      });

      // 2. Get or create school-level subjects
      const schoolSubjects: any[] = [];
      for (const subjectName of subjects) {
        const trimmedName = subjectName.trim();
        
        // Check if subject already exists at school level
        let schoolSubject = await tx.schoolSubject.findFirst({
          where: {
            schoolId,
            name: { equals: trimmedName, mode: 'insensitive' },
          },
        });

        // Create if doesn't exist
        if (!schoolSubject) {
          schoolSubject = await tx.schoolSubject.create({
            data: {
              name: trimmedName,
              schoolId,
            },
          });
        }
        
        schoolSubjects.push(schoolSubject);
      }

      // 3. Create sections
      const createdSections: any[] = [];
      for (const sectionData of sections) {
        const section = await tx.section.create({
          data: {
            name: sectionData.name,
            gradeId: grade.id,
          },
        });

        // 4. If section has subjects specified, assign them; otherwise assign ALL specified subjects
        const sectionSubjectNames = sectionData.subjects && sectionData.subjects.length > 0
          ? sectionData.subjects
          : subjects; // Default: all specified subjects

        const sectionSubjects: any[] = [];
        for (const subjectName of sectionSubjectNames) {
          const schoolSubject = schoolSubjects.find(
            s => s.name.toLowerCase() === subjectName.trim().toLowerCase()
          );
          if (schoolSubject) {
            const sectionSubject = await tx.sectionSubject.create({
              data: {
                sectionId: section.id,
                schoolSubjectId: schoolSubject.id,
              },
            });
            sectionSubjects.push({ ...sectionSubject, name: schoolSubject.name });
          }
        }

        createdSections.push({ ...section, subjects: sectionSubjects });
      }

      return { grade, subjects: schoolSubjects, sections: createdSections };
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
      where: { schoolId },
      include: {
        sections: {
          include: {
            classTutors: {
              include: {
                tutor: { select: { id: true, name: true, email: true } },
              },
              orderBy: { createdAt: "asc" },
            },
            // Section-specific subjects with tutor assignments
            sectionSubjects: {
              include: {
                schoolSubject: true,
                tutorAssignments: {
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

    // Get all school subjects for reference
    const schoolSubjects = await prisma.schoolSubject.findMany({
      where: { schoolId },
      select: { id: true, name: true },
      orderBy: { name: 'asc' },
    });

    // Transform response
    const gradesFormatted = grades.map(grade => ({
      id: grade.id,
      name: grade.name,
      order: grade.order,
      // Available subjects at school level
      availableSubjects: schoolSubjects,
      sections: grade.sections.map(section => ({
        id: section.id,
        name: section.name,
        gradeId: section.gradeId,
        classTutors: section.classTutors.map(ct => ({
          assignmentId: ct.id,
          ...ct.tutor,
        })),
        classTutor: section.classTutors[0]?.tutor || null,
        // Subjects assigned to THIS section
        subjects: section.sectionSubjects.map(ss => ({
          id: ss.id,
          schoolSubjectId: ss.schoolSubjectId,
          name: ss.schoolSubject.name,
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
        sections: {
          include: {
            classTutors: {
              include: {
                tutor: { select: { id: true, name: true, email: true } },
              },
            },
            sectionSubjects: {
              include: {
                schoolSubject: true,
                tutorAssignments: {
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

    // Get school subjects
    const schoolSubjects = await prisma.schoolSubject.findMany({
      where: { schoolId: grade.schoolId },
      select: { id: true, name: true },
      orderBy: { name: 'asc' },
    });

    res.json({
      id: grade.id,
      name: grade.name,
      order: grade.order,
      school: grade.school,
      availableSubjects: schoolSubjects,
      sections: grade.sections.map(section => ({
        id: section.id,
        name: section.name,
        classTutors: section.classTutors.map(ct => ({
          assignmentId: ct.id,
          ...ct.tutor,
        })),
        classTutor: section.classTutors[0]?.tutor || null,
        subjects: section.sectionSubjects.map(ss => ({
          id: ss.id,
          schoolSubjectId: ss.schoolSubjectId,
          name: ss.schoolSubject.name,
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
export const updateGrade: RequestHandler = async (req, res) => {
  try {
    console.log('=== UPDATE GRADE CALLED ===');
    console.log('Params:', req.params);
    console.log('Body:', JSON.stringify(req.body, null, 2));
    
    const { gradeId } = req.params;
    const { name, order, gradeName, subjects, sections } = req.body;

    console.log('Extracted values:');
    console.log('- gradeId:', gradeId);
    console.log('- name:', name);
    console.log('- order:', order);
    console.log('- gradeName:', gradeName);
    console.log('- subjects:', subjects);
    console.log('- sections:', sections);

    const existingGrade = await prisma.grade.findUnique({
      where: { id: gradeId },
      include: {
        sections: {
          include: {
            sectionSubjects: true,
          },
        },
      },
    });

    if (!existingGrade) {
      console.error('Grade not found:', gradeId);
      return res.status(404).json({ message: "Grade not found" });
    }

    console.log('Existing grade found:', existingGrade.name);
    console.log('Existing sections:', existingGrade.sections.length);

    // Determine if this is a simple update (name/order only) or full update (with sections)
    const isFullUpdate = sections && sections.length > 0;
    const gradeNameToUse = gradeName || name;

    console.log('Update type:', isFullUpdate ? 'FULL UPDATE' : 'SIMPLE UPDATE');
    console.log('Grade name to use:', gradeNameToUse);

    // Check name uniqueness if changing
    if (gradeNameToUse && gradeNameToUse !== existingGrade.name) {
      const nameExists = await prisma.grade.findFirst({
        where: {
          schoolId: existingGrade.schoolId,
          name: gradeNameToUse,
          id: { not: gradeId },
        },
      });
      if (nameExists) {
        console.error('Grade name conflict:', gradeNameToUse);
        return res.status(409).json({ message: "Grade name already exists in this school" });
      }
    }

    if (!isFullUpdate) {
      // Simple update - just name and/or order
      console.log('Performing simple update...');
      const updatedGrade = await prisma.grade.update({
        where: { id: gradeId },
        data: {
          ...(gradeNameToUse !== undefined && { name: gradeNameToUse }),
          ...(order !== undefined && { order }),
        },
      });

      await logAudit({
        action: "UPDATE_GRADE",
        actorId: req.user!.userId,
        actorRole: req.user!.role as Role,
        actorEmail: req.user!.email,
        entity: "Grade",
        entityId: gradeId,
        metadata: { changes: { name: gradeNameToUse, order } },
      });

      console.log('Simple update complete');
      return res.json(updatedGrade);
    }

    // Full update with sections and subjects
    console.log('Starting full update transaction...');
    const result = await prisma.$transaction(async (tx) => {
      // 1. Update grade name/order
      const updatedGrade = await tx.grade.update({
        where: { id: gradeId },
        data: {
          ...(gradeNameToUse !== undefined && { name: gradeNameToUse }),
          ...(order !== undefined && { order }),
        },
      });

      // 2. Get or create school-level subjects
      const schoolSubjects: any[] = [];
      if (subjects && subjects.length > 0) {
        for (const subjectName of subjects) {
          const trimmedName = subjectName.trim();
          
          let schoolSubject = await tx.schoolSubject.findFirst({
            where: {
              schoolId: existingGrade.schoolId,
              name: { equals: trimmedName, mode: 'insensitive' },
            },
          });

          if (!schoolSubject) {
            schoolSubject = await tx.schoolSubject.create({
              data: {
                name: trimmedName,
                schoolId: existingGrade.schoolId,
              },
            });
          }
          
          schoolSubjects.push(schoolSubject);
        }
      }

      // 3. Handle sections
      const existingSectionIds = existingGrade.sections.map(s => s.id);
      const updatedSectionIds: string[] = [];
      const updatedSections: any[] = [];

      console.log('Processing sections...');
      console.log('Existing section IDs:', existingSectionIds);

      for (const sectionData of sections) {
        console.log('\n--- Processing section:', sectionData.name);
        console.log('Section data:', sectionData);
        
        let section;

        if (sectionData.id && existingSectionIds.includes(sectionData.id)) {
          // Update existing section
          console.log('Updating existing section:', sectionData.id);
          section = await tx.section.update({
            where: { id: sectionData.id },
            data: { name: sectionData.name },
          });
          updatedSectionIds.push(section.id);
        } else {
          // Create new section
          console.log('Creating new section:', sectionData.name);
          section = await tx.section.create({
            data: {
              name: sectionData.name,
              gradeId: updatedGrade.id,
            },
          });
          updatedSectionIds.push(section.id); // FIX: Add new section to tracked IDs
        }

        console.log('Section ID:', section.id);

        // 4. Update section subjects
        // Get current subjects for this section
        const currentSectionSubjects = await tx.sectionSubject.findMany({
          where: { sectionId: section.id },
          include: { schoolSubject: true },
        });

        const currentSubjectNames = currentSectionSubjects.map(ss => ss.schoolSubject.name.toLowerCase());
        const newSubjectNames = (sectionData.subjects || []).map((s: string) => s.toLowerCase());

        console.log('Current subjects:', currentSubjectNames);
        console.log('New subjects:', newSubjectNames);

        // Remove subjects not in new list
        for (const ss of currentSectionSubjects) {
          if (!newSubjectNames.includes(ss.schoolSubject.name.toLowerCase())) {
            console.log('Deleting subject:', ss.schoolSubject.name);
            await tx.sectionSubject.delete({ where: { id: ss.id } });
          }
        }

        // Add new subjects
        const sectionSubjects: any[] = [];
        for (const subjectName of (sectionData.subjects || [])) {
          if (!currentSubjectNames.includes(subjectName.toLowerCase())) {
            console.log('Adding subject:', subjectName);
            const schoolSubject = schoolSubjects.find(
              s => s.name.toLowerCase() === subjectName.toLowerCase()
            );
            if (schoolSubject) {
              const sectionSubject = await tx.sectionSubject.create({
                data: {
                  sectionId: section.id,
                  schoolSubjectId: schoolSubject.id,
                },
              });
              sectionSubjects.push({ ...sectionSubject, name: schoolSubject.name });
              console.log('Subject added:', schoolSubject.name);
            } else {
              console.warn('School subject not found:', subjectName);
            }
          } else {
            console.log('Subject already exists, keeping:', subjectName);
          }
        }

        console.log('Section subjects updated:', sectionSubjects.length, 'added');
        updatedSections.push({ ...section, subjects: sectionSubjects });
      }

      // 5. Delete sections that are no longer in the update
      const sectionsToDelete = existingSectionIds.filter(id => !updatedSectionIds.includes(id));
      console.log('\nSections to delete:', sectionsToDelete);
      if (sectionsToDelete.length > 0) {
        console.log('Deleting sections:', sectionsToDelete);
        await tx.section.deleteMany({
          where: { id: { in: sectionsToDelete } },
        });
      }

      console.log('\nTransaction complete!');
      console.log('Updated sections count:', updatedSections.length);
      return { grade: updatedGrade, subjects: schoolSubjects, sections: updatedSections };
    });

    console.log('\n=== UPDATE COMPLETE ===');
    console.log('Grade:', result.grade.name);
    console.log('Subjects:', result.subjects.map(s => s.name).join(', '));
    console.log('Sections:', result.sections.length);

    await logAudit({
      action: "UPDATE_GRADE",
      actorId: req.user!.userId,
      actorRole: req.user!.role as Role,
      actorEmail: req.user!.email,
      entity: "Grade",
      entityId: gradeId,
      metadata: {
        gradeName: result.grade.name,
        subjectsCount: result.subjects.length,
        sectionsCount: result.sections.length,
      },
    });

    const response = {
      id: result.grade.id,
      name: result.grade.name,
      order: result.grade.order,
      subjects: result.subjects.map(s => ({ id: s.id, name: s.name })),
      sections: result.sections.map(s => ({ 
        id: s.id, 
        name: s.name,
        subjects: s.subjects.map((sub: any) => ({ id: sub.id, name: sub.name }))
      })),
      message: "Grade updated successfully",
    };

    console.log('Response:', JSON.stringify(response, null, 2));
    res.json(response);
  } catch (error) {
    console.error("Update grade error:", error);
    res.status(500).json({ message: "Failed to update grade" });
  }
};

/* ================= DELETE GRADE ================= */
export const deleteGrade: RequestHandler = async (req, res) => {
  try {
    const { gradeId } = req.params;

    const grade = await prisma.grade.findUnique({
      where: { id: gradeId },
      include: {
        _count: {
          select: { sections: true },
        },
      },
    });

    if (!grade) {
      return res.status(404).json({ message: "Grade not found" });
    }

    if (grade._count.sections > 0) {
      const { force } = req.query;
      if (force !== "true") {
        return res.status(400).json({
          message: `Grade has ${grade._count.sections} sections. Use ?force=true to delete anyway.`,
          hasSections: true,
        });
      }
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

/* ================= SECTIONS ================= */

/**
 * Create a section in a grade
 */
export const createSection: RequestHandler = async (req, res) => {
  try {
    const { gradeId } = req.params;
    const { name, subjects } = req.body;

    if (!name) {
      return res.status(400).json({ message: "Section name is required" });
    }

    const grade = await prisma.grade.findUnique({
      where: { id: gradeId },
    });

    if (!grade) {
      return res.status(404).json({ message: "Grade not found" });
    }

    const existingSection = await prisma.section.findFirst({
      where: { gradeId, name },
    });

    if (existingSection) {
      return res.status(409).json({ message: "Section already exists in this grade" });
    }

    const result = await prisma.$transaction(async (tx) => {
      const section = await tx.section.create({
        data: {
          name,
          gradeId,
        },
      });

      // If subjects provided, assign them
      const sectionSubjects: any[] = [];
      if (subjects && Array.isArray(subjects) && subjects.length > 0) {
        for (const subjectName of subjects) {
          const schoolSubject = await tx.schoolSubject.findFirst({
            where: {
              schoolId: grade.schoolId,
              name: { equals: subjectName.trim(), mode: 'insensitive' },
            },
          });

          if (schoolSubject) {
            const sectionSubject = await tx.sectionSubject.create({
              data: {
                sectionId: section.id,
                schoolSubjectId: schoolSubject.id,
              },
            });
            sectionSubjects.push({ ...sectionSubject, name: schoolSubject.name });
          }
        }
      }

      return { section, subjects: sectionSubjects };
    });

    await logAudit({
      action: "CREATE_SECTION",
      actorId: req.user!.userId,
      actorRole: req.user!.role as Role,
      actorEmail: req.user!.email,
      entity: "Section",
      entityId: result.section.id,
      metadata: {
        sectionName: result.section.name,
        gradeId,
        subjectsCount: result.subjects.length,
      },
    });

    res.status(201).json({
      ...result.section,
      subjects: result.subjects.map(s => ({ id: s.id, name: s.name })),
    });
  } catch (error) {
    console.error("Create section error:", error);
    res.status(500).json({ message: "Failed to create section" });
  }
};

/**
 * Update a section
 */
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
      const nameExists = await prisma.section.findFirst({
        where: {
          gradeId: existingSection.gradeId,
          name,
          id: { not: sectionId },
        },
      });
      if (nameExists) {
        return res.status(409).json({ message: "Section name already exists in this grade" });
      }
    }

    const updatedSection = await prisma.section.update({
      where: { id: sectionId },
      data: {
        ...(name !== undefined && { name }),
      },
    });

    await logAudit({
      action: "UPDATE_SECTION",
      actorId: req.user!.userId,
      actorRole: req.user!.role as Role,
      actorEmail: req.user!.email,
      entity: "Section",
      entityId: sectionId,
      metadata: { changes: { name } },
    });

    res.json(updatedSection);
  } catch (error) {
    console.error("Update section error:", error);
    res.status(500).json({ message: "Failed to update section" });
  }
};

/**
 * Delete a section
 */
export const deleteSection: RequestHandler = async (req, res) => {
  try {
    const { sectionId } = req.params;

    const section = await prisma.section.findUnique({
      where: { id: sectionId },
      include: {
        _count: {
          select: {
            sectionSubjects: true,
            classTutors: true,
          },
        },
      },
    });

    if (!section) {
      return res.status(404).json({ message: "Section not found" });
    }

    const totalAssignments = section._count.sectionSubjects + section._count.classTutors;
    if (totalAssignments > 0) {
      const { force } = req.query;
      if (force !== "true") {
        return res.status(400).json({
          message: `Section has ${section._count.sectionSubjects} subject assignments and ${section._count.classTutors} class tutors. Use ?force=true to delete anyway.`,
          hasAssignments: true,
        });
      }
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

/* ================= SUBJECT MANAGEMENT ================= */

/**
 * Add subject to a section
 * POST /grades/:gradeId/sections/:sectionId/subjects
 * Body: { subjectName?: string, subjectId?: string }
 */
export const addSubjectToSection: RequestHandler = async (req, res) => {
  try {
    const { gradeId, sectionId } = req.params;
    const { subjectName, subjectId } = req.body;

    if (!subjectName && !subjectId) {
      return res.status(400).json({ message: "Either subjectName or subjectId is required" });
    }

    const section = await prisma.section.findFirst({
      where: { id: sectionId, gradeId },
      include: { grade: true },
    });

    if (!section) {
      return res.status(404).json({ message: "Section not found in this grade" });
    }

    // Find the school subject
    let schoolSubject;
    if (subjectId) {
      schoolSubject = await prisma.schoolSubject.findFirst({
        where: { id: subjectId, schoolId: section.grade.schoolId },
      });
    } else {
      schoolSubject = await prisma.schoolSubject.findFirst({
        where: { 
          schoolId: section.grade.schoolId, 
          name: { equals: subjectName, mode: 'insensitive' }, 
        },
      });
    }

    if (!schoolSubject) {
      return res.status(404).json({ message: "Subject not found in school's master list" });
    }

    // Check if already assigned
    const existing = await prisma.sectionSubject.findFirst({
      where: { sectionId, schoolSubjectId: schoolSubject.id },
    });

    if (existing) {
      return res.status(409).json({ message: "Subject already assigned to this section" });
    }

    const sectionSubject = await prisma.sectionSubject.create({
      data: {
        sectionId,
        schoolSubjectId: schoolSubject.id,
      },
    });

    res.status(201).json({
      id: sectionSubject.id,
      schoolSubjectId: schoolSubject.id,
      name: schoolSubject.name,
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
      include: { schoolSubject: true },
    });

    if (!sectionSubject) {
      return res.status(404).json({ message: "Section subject not found" });
    }

    await prisma.sectionSubject.delete({
      where: { id: sectionSubjectId },
    });

    res.json({ 
      message: "Subject removed from section",
      removedSubject: sectionSubject.schoolSubject.name,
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
      where: { sectionId },
      include: {
        schoolSubject: true,
        tutorAssignments: {
          include: {
            tutor: { select: { id: true, name: true, email: true } },
          },
        },
      },
      orderBy: { schoolSubject: { name: 'asc' } },
    });

    res.json(sectionSubjects.map(ss => ({
      id: ss.id,
      schoolSubjectId: ss.schoolSubjectId,
      name: ss.schoolSubject.name,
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
      include: { grade: true },
    });

    if (!section) {
      return res.status(404).json({ message: "Section not found in this grade" });
    }

    const schoolSubjects = await prisma.schoolSubject.findMany({
      where: { schoolId: section.grade.schoolId },
    });

    const currentSectionSubjects = await prisma.sectionSubject.findMany({
      where: { sectionId },
      include: { schoolSubject: true },
    });

    const result = await prisma.$transaction(async (tx) => {
      const added: string[] = [];
      const removed: string[] = [];

      const newSubjectNamesLower = subjectNames.map((n: string) => n.toLowerCase());
      const currentSubjectNamesLower = currentSectionSubjects.map(ss => ss.schoolSubject.name.toLowerCase());

      // Add new subjects
      for (const subjectName of subjectNames) {
        if (!currentSubjectNamesLower.includes(subjectName.toLowerCase())) {
          const schoolSubject = schoolSubjects.find(
            gs => gs.name.toLowerCase() === subjectName.toLowerCase()
          );
          if (schoolSubject) {
            await tx.sectionSubject.create({
              data: {
                sectionId,
                schoolSubjectId: schoolSubject.id,
              },
            });
            added.push(schoolSubject.name);
          }
        }
      }

      // Remove subjects not in new list
      for (const ss of currentSectionSubjects) {
        if (!newSubjectNamesLower.includes(ss.schoolSubject.name.toLowerCase())) {
          await tx.sectionSubject.delete({
            where: { id: ss.id },
          });
          removed.push(ss.schoolSubject.name);
        }
      }

      return { added, removed };
    });

    // Fetch updated subjects
    const updatedSubjects = await prisma.sectionSubject.findMany({
      where: { sectionId },
      include: { schoolSubject: true },
      orderBy: { schoolSubject: { name: 'asc' } },
    });

    res.json({
      subjects: updatedSubjects.map(ss => ({
        id: ss.id,
        schoolSubjectId: ss.schoolSubjectId,
        name: ss.schoolSubject.name,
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

    const subjects = await prisma.schoolSubject.findMany({
      where: {
        schoolId,
      },
      select: { id: true, name: true },
      orderBy: { name: 'asc' },
    });

    res.json(subjects);
  } catch (error) {
    console.error("Get school subjects error:", error);
    res.status(500).json({ message: "Failed to fetch subjects" });
  }
};