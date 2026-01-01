import { RequestHandler } from "express";
import { prisma } from "../config/database";

/* ================= GET DASHBOARD SUMMARY (Single API Call) ================= */
/**
 * Returns everything needed for the dashboard in one call
 * FIX 1 IMPLEMENTED:
 * Auto-sync SectionSubject for all sections in the school
 */
export const getDashboardSummary: RequestHandler = async (req, res) => {
  try {
    const { schoolId } = req.params;

    const school = await prisma.school.findUnique({
      where: { id: schoolId },
    });

    if (!school) {
      return res.status(404).json({ message: "School not found" });
    }

    /* ======================================================
       FIX 1 — AUTO-SYNC SECTION SUBJECTS
       ====================================================== */

    const sections = await prisma.section.findMany({
      where: { grade: { schoolId }, isActive: true },
      select: { id: true },
    });

    const subjectNames = await prisma.sectionSubject.findMany({
      where: {
        section: { grade: { schoolId } },
        isActive: true,
      },
      select: { name: true },
      distinct: ["name"],
    });

    // 🔒 Guard added
    if (subjectNames.length > 0) {
      for (const section of sections) {
        for (const subject of subjectNames) {
          await prisma.sectionSubject.upsert({
            where: {
              sectionId_name: {
                sectionId: section.id,
                name: subject.name,
              },
            },
            update: {},
            create: {
              sectionId: section.id,
              name: subject.name,
              isActive: true,
            },
          });
        }
      }
    }

    /* ================= FETCH DASHBOARD DATA ================= */

    const [grades, tutors, sectionCount, allSubjects] = await Promise.all([
      prisma.grade.findMany({
        where: { schoolId, isActive: true },
        include: {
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
              subjects: {
                where: { isActive: true },
                include: {
                  tutorAssignments: {
                    where: { isActive: true },
                    include: {
                      tutor: { select: { id: true, name: true } },
                    },
                  },
                },
                orderBy: { name: "asc" },
              },
            },
            orderBy: { name: "asc" },
          },
        },
        orderBy: { order: "asc" },
      }),

      prisma.tutor.findMany({
        where: { schoolId, isActive: true },
        select: { id: true, name: true, email: true },
        orderBy: { name: "asc" },
      }),

      prisma.section.count({
        where: { grade: { schoolId }, isActive: true },
      }),

      prisma.sectionSubject.findMany({
        where: {
          section: { grade: { schoolId } },
          isActive: true,
        },
        select: { name: true },
        distinct: ["name"],
        orderBy: { name: "asc" },
      }),
    ]);

    const gradesFormatted = grades.map((grade) => ({
      id: grade.id,
      name: grade.name,
      order: grade.order,
      sectionsCount: grade.sections.length,
      sections: grade.sections.map((section) => ({
        id: section.id,
        name: section.name,
        classTutors: section.classTutors.map((ct) => ({
          assignmentId: ct.id,
          id: ct.tutor.id,
          name: ct.tutor.name,
          email: ct.tutor.email,
        })),
        classTutor: section.classTutors[0]?.tutor || null,
        subjects: section.subjects.map((subject) => ({
          id: subject.id,
          name: subject.name,
          tutor: subject.tutorAssignments[0]?.tutor || null,
          tutors: subject.tutorAssignments.map((ta) => ta.tutor),
        })),
      })),
    }));

    res.json({
      school: {
        id: school.id,
        name: school.name,
        code: school.code,
        district: school.district,
        isChainedSchool: school.isChainedSchool,
        studentCount: school.studentCount,
        educationBoard: school.educationBoard,
      },
      stats: {
        totalClasses: grades.length,
        totalSections: sectionCount,
        totalTutors: tutors.length,
      },
      grades: gradesFormatted,
      tutors,
      subjects: allSubjects.map((s) => s.name),
    });
  } catch (error) {
    console.error("Get dashboard summary error:", error);
    res.status(500).json({ message: "Failed to fetch dashboard data" });
  }
};

/* ================= GET SCHOOL HEADER INFO ================= */

export const getSchoolHeader: RequestHandler = async (req, res) => {
  try {
    const { schoolId } = req.params;

    const school = await prisma.school.findUnique({
      where: { id: schoolId },
    });

    if (!school) {
      return res.status(404).json({ message: "School not found" });
    }

    const [gradeCount, sectionCount, tutorCount] = await Promise.all([
      prisma.grade.count({ where: { schoolId, isActive: true } }),
      prisma.section.count({ where: { grade: { schoolId }, isActive: true } }),
      prisma.tutor.count({ where: { schoolId, isActive: true } }),
    ]);

    res.json({
      id: school.id,
      name: school.name,
      code: school.code,
      district: school.district,
      isChainedSchool: school.isChainedSchool,
      isActive: school.isActive,
      educationBoard: school.educationBoard,
      totalClasses: gradeCount,
      totalSections: sectionCount,
      totalTutors: tutorCount,
      studentCount: school.studentCount || 0,
    });
  } catch (error) {
    console.error("Get school header error:", error);
    res.status(500).json({ message: "Failed to fetch school info" });
  }
};

/* ================= GET SCHOOL STATS ================= */

export const getSchoolStats: RequestHandler = async (req, res) => {
  try {
    const { schoolId } = req.params;

    const school = await prisma.school.findUnique({
      where: { id: schoolId },
    });

    if (!school) {
      return res.status(404).json({ message: "School not found" });
    }

    const [
      tutorCount,
      activeTutorCount,
      gradeCount,
      sectionCount,
      subjectCount,
      subjectAssignmentCount,
      classTutorAssignmentCount,
      sectionsWithClassTutor,
    ] = await Promise.all([
      prisma.tutor.count({ where: { schoolId } }),
      prisma.tutor.count({ where: { schoolId, isActive: true } }),
      prisma.grade.count({ where: { schoolId, isActive: true } }),
      prisma.section.count({ where: { grade: { schoolId }, isActive: true } }),
      prisma.sectionSubject.count({
        where: { section: { grade: { schoolId } }, isActive: true },
      }),
      prisma.tutorSubjectAssignment.count({
        where: { tutor: { schoolId }, isActive: true },
      }),
      prisma.classTutorAssignment.count({
        where: { tutor: { schoolId }, isActive: true },
      }),
      prisma.section.count({
        where: {
          grade: { schoolId },
          isActive: true,
          classTutors: { some: { isActive: true } },
        },
      }),
    ]);

    res.json({
      totalStudents: school.studentCount || 0,
      totalTutors: tutorCount,
      activeTutors: activeTutorCount,
      totalGrades: gradeCount,
      totalSections: sectionCount,
      totalSubjects: subjectCount,
      totalSubjectAssignments: subjectAssignmentCount,
      totalClassTutorAssignments: classTutorAssignmentCount,
      sectionsWithClassTutor,
      sectionsWithoutClassTutor: sectionCount - sectionsWithClassTutor,
      educationBoard: school.educationBoard,
    });
  } catch (error) {
    console.error("Get school stats error:", error);
    res.status(500).json({ message: "Failed to fetch school stats" });
  }
};
