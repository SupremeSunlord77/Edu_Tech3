import { RequestHandler } from "express";
import { prisma } from "../config/database";
import { logAudit } from "../services/audit.service";
import { Role } from "@prisma/client";
import bcrypt from "bcrypt";

/* ================= CREATE REVIEWER ================= */
export const createReviewer: RequestHandler = async (req, res) => {
  try {
    const {
      name,
      email,
      phone,
      password,
      specializations,
      assignments,
    } = req.body;

    // Validation
    if (!name || !email || !phone || !password || !specializations || !assignments) {
      return res.status(400).json({
        message: "Missing required fields: name, email, phone, password, specializations, assignments",
      });
    }

    if (!Array.isArray(specializations) || specializations.length === 0) {
      return res.status(400).json({
        message: "At least one specialization is required",
      });
    }

    if (!Array.isArray(assignments) || assignments.length === 0) {
      return res.status(400).json({
        message: "At least one school assignment is required",
      });
    }

    // Check if email already exists
    const existingReviewer = await prisma.reviewer.findUnique({
      where: { email },
    });

    if (existingReviewer) {
      return res.status(409).json({ message: "Email already exists" });
    }

    // Hash password
    const hashedPassword = await bcrypt.hash(password, 10);

    // Create reviewer with assignments in a transaction
    const result = await prisma.$transaction(async (tx) => {
      // Create reviewer
      const reviewer = await tx.reviewer.create({
        data: {
          name,
          email,
          phone,
          password: hashedPassword,
          specializations: JSON.stringify(specializations),
          status: "active",
        },
      });

      // Create assignments
      const reviewerAssignments = [];
      for (const schoolAssignment of assignments) {
        for (const grade of schoolAssignment.grades) {
          for (const section of grade.sections) {
            if (section.subjects && section.subjects.length > 0) {
              const assignment = await tx.reviewerAssignment.create({
                data: {
                  reviewerId: reviewer.id,
                  schoolId: schoolAssignment.schoolId,
                  gradeId: grade.gradeId,
                  sectionId: section.sectionId,
                  subjects: JSON.stringify(section.subjects),
                  isActive: true,
                },
              });
              reviewerAssignments.push(assignment);
            }
          }
        }
      }

      return { reviewer, assignments: reviewerAssignments };
    });

    // Audit log
    await logAudit({
      action: "CREATE_REVIEWER",
      actorId: req.user!.userId,
      actorRole: req.user!.role as Role,
      actorEmail: req.user!.email,
      entity: "Reviewer",
      entityId: result.reviewer.id,
      metadata: {
        reviewerName: result.reviewer.name,
        reviewerEmail: result.reviewer.email,
        assignmentsCount: result.assignments.length,
      },
    });

    res.status(201).json({
      id: result.reviewer.id,
      name: result.reviewer.name,
      email: result.reviewer.email,
      phone: result.reviewer.phone,
      specializations: JSON.parse(result.reviewer.specializations as string),
      status: result.reviewer.status,
      assignmentsCount: result.assignments.length,
      message: "Reviewer created successfully",
    });
  } catch (error) {
    console.error("Create reviewer error:", error);
    res.status(500).json({ message: "Failed to create reviewer" });
  }
};

/* ================= LIST REVIEWERS ================= */
export const listReviewers: RequestHandler = async (req, res) => {
  try {
    const { search, status } = req.query;

    const where: any = {};

    if (status && (status === "active" || status === "inactive")) {
      where.status = status;
    }

    if (search) {
      where.OR = [
        { name: { contains: search as string } },
        { email: { contains: search as string } },
      ];
    }

    const reviewers = await prisma.reviewer.findMany({
      where,
      include: {
        assignments: {
          where: { isActive: true },
          include: {
            school: { select: { id: true, name: true } },
            grade: { select: { id: true, name: true } },
            section: { select: { id: true, name: true } },
          },
        },
      },
      orderBy: { createdAt: "desc" },
    });

    // Transform to match frontend format
    const transformedReviewers = reviewers.map((reviewer) => {
      // Group assignments by school
      const assignmentsBySchool: Record<string, any> = {};

      reviewer.assignments.forEach((assignment) => {
        const schoolId = assignment.schoolId;
        if (!assignmentsBySchool[schoolId]) {
          assignmentsBySchool[schoolId] = {
            schoolId: assignment.school.id,
            schoolName: assignment.school.name,
            grades: [],
          };
        }

        // Find or create grade
        let gradeEntry = assignmentsBySchool[schoolId].grades.find(
          (g: any) => g.gradeId === assignment.gradeId
        );

        if (!gradeEntry) {
          gradeEntry = {
            gradeId: assignment.grade.id,
            gradeName: assignment.grade.name,
            sections: [],
          };
          assignmentsBySchool[schoolId].grades.push(gradeEntry);
        }

        // Add section
        gradeEntry.sections.push({
          sectionId: assignment.section.id,
          sectionName: assignment.section.name,
          subjects: JSON.parse(assignment.subjects as string),
        });
      });

      return {
        id: reviewer.id,
        name: reviewer.name,
        email: reviewer.email,
        phone: reviewer.phone,
        password: reviewer.password, // Don't send in production, just for demo
        specializations: JSON.parse(reviewer.specializations as string),
        assignments: Object.values(assignmentsBySchool),
        status: reviewer.status,
      };
    });

    res.json(transformedReviewers);
  } catch (error) {
    console.error("List reviewers error:", error);
    res.status(500).json({ message: "Failed to fetch reviewers" });
  }
};

/* ================= GET REVIEWER BY ID ================= */
export const getReviewer: RequestHandler = async (req, res) => {
  try {
    const { reviewerId } = req.params;

    const reviewer = await prisma.reviewer.findUnique({
      where: { id: reviewerId },
      include: {
        assignments: {
          where: { isActive: true },
          include: {
            school: { select: { id: true, name: true } },
            grade: { select: { id: true, name: true } },
            section: { select: { id: true, name: true } },
          },
        },
      },
    });

    if (!reviewer) {
      return res.status(404).json({ message: "Reviewer not found" });
    }

    // Transform assignments
    const assignmentsBySchool: Record<string, any> = {};

    reviewer.assignments.forEach((assignment) => {
      const schoolId = assignment.schoolId;
      if (!assignmentsBySchool[schoolId]) {
        assignmentsBySchool[schoolId] = {
          schoolId: assignment.school.id,
          schoolName: assignment.school.name,
          grades: [],
        };
      }

      let gradeEntry = assignmentsBySchool[schoolId].grades.find(
        (g: any) => g.gradeId === assignment.gradeId
      );

      if (!gradeEntry) {
        gradeEntry = {
          gradeId: assignment.grade.id,
          gradeName: assignment.grade.name,
          sections: [],
        };
        assignmentsBySchool[schoolId].grades.push(gradeEntry);
      }

      gradeEntry.sections.push({
        sectionId: assignment.section.id,
        sectionName: assignment.section.name,
        subjects: JSON.parse(assignment.subjects as string),
      });
    });

    res.json({
      id: reviewer.id,
      name: reviewer.name,
      email: reviewer.email,
      phone: reviewer.phone,
      password: reviewer.password,
      specializations: JSON.parse(reviewer.specializations as string),
      assignments: Object.values(assignmentsBySchool),
      status: reviewer.status,
    });
  } catch (error) {
    console.error("Get reviewer error:", error);
    res.status(500).json({ message: "Failed to fetch reviewer" });
  }
};

/* ================= UPDATE REVIEWER ================= */
export const updateReviewer: RequestHandler = async (req, res) => {
  try {
    const { reviewerId } = req.params;
    const {
      name,
      email,
      phone,
      password,
      specializations,
      assignments,
      status,
    } = req.body;

    const existingReviewer = await prisma.reviewer.findUnique({
      where: { id: reviewerId },
    });

    if (!existingReviewer) {
      return res.status(404).json({ message: "Reviewer not found" });
    }

    // Check email uniqueness if changing
    if (email && email !== existingReviewer.email) {
      const emailExists = await prisma.reviewer.findUnique({
        where: { email },
      });
      if (emailExists) {
        return res.status(409).json({ message: "Email already exists" });
      }
    }

    const result = await prisma.$transaction(async (tx) => {
      // Update reviewer basic info
      const updateData: any = {};
      if (name) updateData.name = name;
      if (email) updateData.email = email;
      if (phone) updateData.phone = phone;
      if (password) updateData.password = await bcrypt.hash(password, 10);
      if (specializations) updateData.specializations = JSON.stringify(specializations);
      if (status) updateData.status = status;

      const reviewer = await tx.reviewer.update({
        where: { id: reviewerId },
        data: updateData,
      });

      // If assignments are provided, replace all assignments
      if (assignments) {
        // Delete old assignments
        await tx.reviewerAssignment.deleteMany({
          where: { reviewerId },
        });

        // Create new assignments
        const reviewerAssignments = [];
        for (const schoolAssignment of assignments) {
          for (const grade of schoolAssignment.grades) {
            for (const section of grade.sections) {
              if (section.subjects && section.subjects.length > 0) {
                const assignment = await tx.reviewerAssignment.create({
                  data: {
                    reviewerId: reviewer.id,
                    schoolId: schoolAssignment.schoolId,
                    gradeId: grade.gradeId,
                    sectionId: section.sectionId,
                    subjects: JSON.stringify(section.subjects),
                    isActive: true,
                  },
                });
                reviewerAssignments.push(assignment);
              }
            }
          }
        }
        return { reviewer, assignments: reviewerAssignments };
      }

      return { reviewer, assignments: [] };
    });

    await logAudit({
      action: "UPDATE_REVIEWER",
      actorId: req.user!.userId,
      actorRole: req.user!.role as Role,
      actorEmail: req.user!.email,
      entity: "Reviewer",
      entityId: reviewerId,
      metadata: {
        reviewerName: result.reviewer.name,
        changes: { name, email, phone, status, assignmentsUpdated: !!assignments },
      },
    });

    res.json({
      id: result.reviewer.id,
      name: result.reviewer.name,
      email: result.reviewer.email,
      message: "Reviewer updated successfully",
    });
  } catch (error) {
    console.error("Update reviewer error:", error);
    res.status(500).json({ message: "Failed to update reviewer" });
  }
};

/* ================= DELETE REVIEWER ================= */
export const deleteReviewer: RequestHandler = async (req, res) => {
  try {
    const { reviewerId } = req.params;

    const reviewer = await prisma.reviewer.findUnique({
      where: { id: reviewerId },
    });

    if (!reviewer) {
      return res.status(404).json({ message: "Reviewer not found" });
    }

    // Delete reviewer (cascade will delete assignments)
    await prisma.reviewer.delete({
      where: { id: reviewerId },
    });

    await logAudit({
      action: "DELETE_REVIEWER",
      actorId: req.user!.userId,
      actorRole: req.user!.role as Role,
      actorEmail: req.user!.email,
      entity: "Reviewer",
      entityId: reviewerId,
      metadata: {
        reviewerName: reviewer.name,
        reviewerEmail: reviewer.email,
      },
    });

    res.json({ message: "Reviewer deleted successfully" });
  } catch (error) {
    console.error("Delete reviewer error:", error);
    res.status(500).json({ message: "Failed to delete reviewer" });
  }
};

/* ================= GET REVIEWER ASSIGNMENTS ================= */
export const getReviewerAssignments: RequestHandler = async (req, res) => {
  try {
    const { reviewerId } = req.params;

    const assignments = await prisma.reviewerAssignment.findMany({
      where: { reviewerId, isActive: true },
      include: {
        school: { select: { id: true, name: true } },
        grade: { select: { id: true, name: true } },
        section: { select: { id: true, name: true } },
      },
    });

    res.json(assignments.map(a => ({
      id: a.id,
      schoolId: a.school.id,
      schoolName: a.school.name,
      gradeId: a.grade.id,
      gradeName: a.grade.name,
      sectionId: a.section.id,
      sectionName: a.section.name,
      subjects: JSON.parse(a.subjects as string),
    })));
  } catch (error) {
    console.error("Get reviewer assignments error:", error);
    res.status(500).json({ message: "Failed to fetch assignments" });
  }
};