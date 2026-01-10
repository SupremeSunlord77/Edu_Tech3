import { RequestHandler } from "express";
import { prisma } from "../config/database";

/**
 * GET DASHBOARD SUMMARY
 * Returns grades with subjects at school level, sections with tutor assignments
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

    const [grades, tutors, sectionCount, allSubjects] = await Promise.all([
      prisma.grade.findMany({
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
              // Section subjects with tutor assignments
              sectionSubjects: {
                include: {
                  schoolSubject: true,
                  tutorAssignments: {
                    include: {
                      tutor: { select: { id: true, name: true } },
                    },
                  },
                },
              },
            },
            orderBy: { name: "asc" },
          },
        },
        orderBy: { order: "asc" },
      }),

      prisma.tutor.findMany({
        where: { schoolId },
        select: { id: true, name: true, email: true },
        orderBy: { name: "asc" },
      }),

      prisma.section.count({
        where: { grade: { schoolId } },
      }),

      prisma.schoolSubject.findMany({
        where: {
          schoolId,
        },
        select: { id: true, name: true },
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
        // Subjects with tutors for this section
        subjects: section.sectionSubjects.map((ss) => ({
          id: ss.id,
          schoolSubjectId: ss.schoolSubjectId,
          name: ss.schoolSubject.name,
          tutor: ss.tutorAssignments[0]?.tutor || null,
          tutors: ss.tutorAssignments.map((ta) => ta.tutor),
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
      subjects: allSubjects,
    });
  } catch (error) {
    console.error("Get dashboard summary error:", error);
    res.status(500).json({ message: "Failed to fetch dashboard data" });
  }
};

/**
 * GET SCHOOL HEADER INFO
 */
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
      prisma.grade.count({ where: { schoolId } }),
      prisma.section.count({ where: { grade: { schoolId } } }),
      prisma.tutor.count({ where: { schoolId } }),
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

/**
 * GET SCHOOL STATS
 */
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
      gradeCount,
      sectionCount,
      subjectCount,
      subjectAssignmentCount,
      classTutorAssignmentCount,
      sectionsWithClassTutor,
    ] = await Promise.all([
      prisma.tutor.count({ where: { schoolId } }),
      prisma.grade.count({ where: { schoolId } }),
      prisma.section.count({ where: { grade: { schoolId } } }),
      prisma.schoolSubject.count({
        where: { schoolId },
      }),
      prisma.tutorSubjectAssignment.count({
        where: { tutor: { schoolId } },
      }),
      prisma.classTutorAssignment.count({
        where: { tutor: { schoolId } },
      }),
      prisma.section.count({
        where: {
          grade: { schoolId },
          classTutors: { some: {} },
        },
      }),
    ]);

    res.json({
      totalStudents: school.studentCount || 0,
      totalTutors: tutorCount,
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