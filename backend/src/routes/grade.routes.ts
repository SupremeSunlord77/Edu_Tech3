import { Router } from "express";
import { authenticate } from "../middleware/auth.middleware";
import { requireRole } from "../middleware/role.middleware";
import {
  // Grade CRUD
  createGrade,
  listGrades,
  getGrade,
  updateGrade,
  deleteGrade,

  // Section management
  addSection,
  updateSection,
  deleteSection,

  // Grade-level subject management (Master List)
  addSubjectToGrade,
  deleteSubjectFromGrade,
  getGradeSubjects,

  // Section-level subject management
  addSubjectToSection,
  removeSubjectFromSection,
  getSectionSubjects,
  updateSectionSubjects,

  // School-wide subjects
  getSchoolSubjects,
} from "../controllers/grade.controller";

const router = Router({ mergeParams: true });

router.use(authenticate);

/* =========================================================
   GRADE CRUD
   ========================================================= */

/**
 * CREATE GRADE (with master subjects and sections)
 * POST /api/v1/schools/:schoolId/grades
 * 
 * Body: {
 *   gradeName: string,
 *   order?: number,
 *   subjects: string[],     // Master subjects for the grade
 *   sections: [{ name: string, subjects?: string[] }]  // Optional subjects per section
 * }
 */
router.post(
  "/",
  requireRole("SUPERADMIN", "SCHOOL_ADMIN"),
  createGrade
);

/**
 * LIST ALL GRADES (with sections and subjects)
 * GET /api/v1/schools/:schoolId/grades
 */
router.get(
  "/",
  requireRole("SUPERADMIN", "SCHOOL_ADMIN", "TEACHER"),
  listGrades
);

/**
 * GET ALL UNIQUE SUBJECTS IN SCHOOL
 * GET /api/v1/schools/:schoolId/grades/subjects
 */
router.get(
  "/subjects",
  requireRole("SUPERADMIN", "SCHOOL_ADMIN", "TEACHER"),
  getSchoolSubjects
);

/**
 * GET SINGLE GRADE
 * GET /api/v1/schools/:schoolId/grades/:gradeId
 */
router.get(
  "/:gradeId",
  requireRole("SUPERADMIN", "SCHOOL_ADMIN", "TEACHER"),
  getGrade
);

/**
 * UPDATE GRADE (with master subjects and sections)
 * PUT /api/v1/schools/:schoolId/grades/:gradeId
 */
router.put(
  "/:gradeId",
  requireRole("SUPERADMIN", "SCHOOL_ADMIN"),
  updateGrade
);

/**
 * DELETE GRADE
 * DELETE /api/v1/schools/:schoolId/grades/:gradeId
 */
router.delete(
  "/:gradeId",
  requireRole("SUPERADMIN", "SCHOOL_ADMIN"),
  deleteGrade
);

/* =========================================================
   SECTION MANAGEMENT
   ========================================================= */

/**
 * ADD SECTION TO GRADE
 * POST /api/v1/schools/:schoolId/grades/:gradeId/sections
 * 
 * Body: { name: string, subjects?: string[] }
 */
router.post(
  "/:gradeId/sections",
  requireRole("SUPERADMIN", "SCHOOL_ADMIN"),
  addSection
);

/**
 * UPDATE SECTION
 * PUT /api/v1/schools/:schoolId/grades/:gradeId/sections/:sectionId
 * 
 * Body: { name: string }
 */
router.put(
  "/:gradeId/sections/:sectionId",
  requireRole("SUPERADMIN", "SCHOOL_ADMIN"),
  updateSection
);

/**
 * DELETE SECTION
 * DELETE /api/v1/schools/:schoolId/grades/:gradeId/sections/:sectionId
 */
router.delete(
  "/:gradeId/sections/:sectionId",
  requireRole("SUPERADMIN", "SCHOOL_ADMIN"),
  deleteSection
);

/* =========================================================
   GRADE-LEVEL SUBJECT MANAGEMENT (Master List)
   ========================================================= */

/**
 * GET MASTER SUBJECTS FOR A GRADE
 * GET /api/v1/schools/:schoolId/grades/:gradeId/subjects
 */
router.get(
  "/:gradeId/subjects",
  requireRole("SUPERADMIN", "SCHOOL_ADMIN", "TEACHER"),
  getGradeSubjects
);

/**
 * ADD SUBJECT TO GRADE MASTER LIST
 * POST /api/v1/schools/:schoolId/grades/:gradeId/subjects
 * 
 * Body: { name: string }
 */
router.post(
  "/:gradeId/subjects",
  requireRole("SUPERADMIN", "SCHOOL_ADMIN"),
  addSubjectToGrade
);

/**
 * DELETE SUBJECT FROM GRADE MASTER LIST (also removes from all sections)
 * DELETE /api/v1/schools/:schoolId/grades/:gradeId/subjects/:subjectId
 */
router.delete(
  "/:gradeId/subjects/:subjectId",
  requireRole("SUPERADMIN", "SCHOOL_ADMIN"),
  deleteSubjectFromGrade
);

/* =========================================================
   SECTION-LEVEL SUBJECT MANAGEMENT
   ========================================================= */

/**
 * GET SUBJECTS FOR A SECTION
 * GET /api/v1/schools/:schoolId/grades/:gradeId/sections/:sectionId/subjects
 */
router.get(
  "/:gradeId/sections/:sectionId/subjects",
  requireRole("SUPERADMIN", "SCHOOL_ADMIN", "TEACHER"),
  getSectionSubjects
);

/**
 * ADD SUBJECT TO SECTION (from grade master list)
 * POST /api/v1/schools/:schoolId/grades/:gradeId/sections/:sectionId/subjects
 * 
 * Body: { subjectId: string } OR { subjectName: string }
 */
router.post(
  "/:gradeId/sections/:sectionId/subjects",
  requireRole("SUPERADMIN", "SCHOOL_ADMIN"),
  addSubjectToSection
);

/**
 * UPDATE SECTION SUBJECTS (bulk assign/remove)
 * PUT /api/v1/schools/:schoolId/grades/:gradeId/sections/:sectionId/subjects
 * 
 * Body: { subjects: string[] } - array of subject names to assign
 */
router.put(
  "/:gradeId/sections/:sectionId/subjects",
  requireRole("SUPERADMIN", "SCHOOL_ADMIN"),
  updateSectionSubjects
);

/**
 * REMOVE SUBJECT FROM SECTION
 * DELETE /api/v1/schools/:schoolId/grades/:gradeId/sections/:sectionId/subjects/:sectionSubjectId
 */
router.delete(
  "/:gradeId/sections/:sectionId/subjects/:sectionSubjectId",
  requireRole("SUPERADMIN", "SCHOOL_ADMIN"),
  removeSubjectFromSection
);

export default router;