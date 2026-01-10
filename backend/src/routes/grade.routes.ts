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
  createSection,
  updateSection,
  deleteSection,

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
 * CREATE GRADE (with school-level subjects and sections)
 * POST /api/v1/schools/:schoolId/grades
 * 
 * Body: {
 *   gradeName: string,
 *   order?: number,
 *   subjects: string[],     // Subjects to create at SCHOOL level (if they don't exist)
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
 * GET ALL SUBJECTS IN SCHOOL (school-wide subject list)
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
 * UPDATE GRADE
 * PUT /api/v1/schools/:schoolId/grades/:gradeId
 * 
 * Body: { name?: string, order?: number }
 */
router.put(
  "/:gradeId",
  requireRole("SUPERADMIN", "SCHOOL_ADMIN"),
  updateGrade
);

/**
 * DELETE GRADE
 * DELETE /api/v1/schools/:schoolId/grades/:gradeId
 * 
 * Query: ?force=true to delete even if it has sections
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
 * CREATE SECTION IN GRADE
 * POST /api/v1/schools/:schoolId/grades/:gradeId/sections
 * 
 * Body: { name: string, subjects?: string[] }
 */
router.post(
  "/:gradeId/sections",
  requireRole("SUPERADMIN", "SCHOOL_ADMIN"),
  createSection
);

/**
 * UPDATE SECTION
 * PUT /api/v1/schools/:schoolId/grades/:gradeId/sections/:sectionId
 * 
 * Body: { name?: string }
 */
router.put(
  "/:gradeId/sections/:sectionId",
  requireRole("SUPERADMIN", "SCHOOL_ADMIN"),
  updateSection
);

/**
 * DELETE SECTION
 * DELETE /api/v1/schools/:schoolId/grades/:gradeId/sections/:sectionId
 * 
 * Query: ?force=true to delete even if it has assignments
 */
router.delete(
  "/:gradeId/sections/:sectionId",
  requireRole("SUPERADMIN", "SCHOOL_ADMIN"),
  deleteSection
);

/* =========================================================
   SECTION-LEVEL SUBJECT MANAGEMENT
   (Assign school-wide subjects to specific sections)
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
 * ADD SUBJECT TO SECTION (from school-wide subject list)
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