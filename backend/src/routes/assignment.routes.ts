import { Router } from "express";
import { authenticate } from "../middleware/auth.middleware";
import { requireRole } from "../middleware/role.middleware";
import {
  // Subject assignments
  smartAssignTutor,
  listAssignmentsGrouped,
  deleteAllTutorAssignments,
  updateTutorAssignments,
  assignSubjectToTutor,
  listSectionAssignments,
  removeAssignment,
  checkDuplicateAssignment,

  // Class tutor assignments
  assignClassTutors,
  listClassTutors,
  removeClassTutor,
  removeAllClassTutors,
  listAllClassTutorAssignments,
  bulkAssignClassTutor,
} from "../controllers/assignment.controller";

const router = Router({ mergeParams: true });

router.use(authenticate);

/* =========================================================
   SUBJECT + CLASS TUTOR ASSIGNMENTS (CREATE / UPDATE)
   ========================================================= */

/**
 * CREATE tutor assignments (subjects + class tutor)
 * POST /api/v1/schools/:schoolId/assignments
 * 
 * Body: {
 *   tutorId: string,
 *   assignments: {
 *     "Grade 1:::A": ["Math", "English"],  // Per section
 *     "Grade 1:::B": ["Math", "Science"],
 *   },
 *   classSections?: [{ gradeName: string, sectionName: string }]
 * }
 */
router.post(
  "/",
  requireRole("SUPERADMIN", "SCHOOL_ADMIN"),
  smartAssignTutor
);

/**
 * UPDATE tutor assignments
 * PUT /api/v1/schools/:schoolId/assignments
 */
router.put(
  "/",
  requireRole("SUPERADMIN", "SCHOOL_ADMIN"),
  smartAssignTutor
);

/**
 * LIST ALL ASSIGNMENTS FOR SCHOOL
 * GET /api/v1/schools/:schoolId/assignments
 */
router.get(
  "/",
  requireRole("SUPERADMIN", "SCHOOL_ADMIN", "TEACHER"),
  listAssignmentsGrouped
);

/**
 * CHECK DUPLICATE SUBJECT ASSIGNMENT
 * GET /api/v1/schools/:schoolId/assignments/check-duplicate
 *
 * Query: tutorId, sectionSubjectId
 */
router.get(
  "/check-duplicate",
  requireRole("SUPERADMIN", "SCHOOL_ADMIN"),
  checkDuplicateAssignment
);


router.put(
  "/:tutorId",
  requireRole("SUPERADMIN", "SCHOOL_ADMIN"),
  updateTutorAssignments  // ← Import this from controller
);



/**
 * ASSIGN SINGLE SUBJECT TO TUTOR (per section)
 * POST /api/v1/schools/:schoolId/assignments/subject
 * 
 * Body: { tutorId: string, sectionSubjectId: string }
 */
router.post(
  "/subject",
  requireRole("SUPERADMIN", "SCHOOL_ADMIN"),
  assignSubjectToTutor
);

/**
 * DELETE ALL ASSIGNMENTS FOR A TUTOR
 * DELETE /api/v1/schools/:schoolId/assignments/tutor/:tutorId
 */
router.delete(
  "/tutor/:tutorId",
  requireRole("SUPERADMIN", "SCHOOL_ADMIN"),
  deleteAllTutorAssignments
);

/**
 * REMOVE SINGLE SUBJECT ASSIGNMENT
 * DELETE /api/v1/schools/:schoolId/assignments/:assignmentId
 */
router.delete(
  "/:assignmentId",
  requireRole("SUPERADMIN", "SCHOOL_ADMIN"),
  removeAssignment
);

/* =========================================================
   CLASS TUTOR ASSIGNMENTS
   ========================================================= */

/**
 * LIST ALL CLASS TUTOR ASSIGNMENTS (SCHOOL)
 * GET /api/v1/schools/:schoolId/assignments/class-tutors
 */
router.get(
  "/class-tutors",
  requireRole("SUPERADMIN", "SCHOOL_ADMIN", "TEACHER"),
  listAllClassTutorAssignments
);

/**
 * BULK ASSIGN CLASS TUTOR TO MULTIPLE SECTIONS
 * POST /api/v1/schools/:schoolId/assignments/class-tutors/bulk
 * 
 * Body: { tutorId: string, sectionIds: string[] }
 */
router.post(
  "/class-tutors/bulk",
  requireRole("SUPERADMIN", "SCHOOL_ADMIN"),
  bulkAssignClassTutor
);

/**
 * ASSIGN CLASS TUTOR(S) TO A SECTION
 * POST /api/v1/schools/:schoolId/assignments/sections/:sectionId/class-tutors
 * 
 * Body: { tutorId: string } OR { tutorIds: string[] }
 */
router.post(
  "/sections/:sectionId/class-tutors",
  requireRole("SUPERADMIN", "SCHOOL_ADMIN"),
  assignClassTutors
);

/**
 * LIST CLASS TUTORS FOR A SECTION
 * GET /api/v1/schools/:schoolId/assignments/sections/:sectionId/class-tutors
 */
router.get(
  "/sections/:sectionId/class-tutors",
  requireRole("SUPERADMIN", "SCHOOL_ADMIN", "TEACHER"),
  listClassTutors
);

/**
 * REMOVE ALL CLASS TUTORS FROM A SECTION
 * DELETE /api/v1/schools/:schoolId/assignments/sections/:sectionId/class-tutors
 */
router.delete(
  "/sections/:sectionId/class-tutors",
  requireRole("SUPERADMIN", "SCHOOL_ADMIN"),
  removeAllClassTutors
);

/**
 * REMOVE SPECIFIC CLASS TUTOR FROM A SECTION
 * DELETE /api/v1/schools/:schoolId/assignments/sections/:sectionId/class-tutors/:tutorId
 */
router.delete(
  "/sections/:sectionId/class-tutors/:tutorId",
  requireRole("SUPERADMIN", "SCHOOL_ADMIN"),
  removeClassTutor
);

/**
 * LIST SECTION ASSIGNMENTS (Subject tutors + class tutors)
 * GET /api/v1/schools/:schoolId/assignments/sections/:sectionId
 */
router.get(
  "/sections/:sectionId",
  requireRole("SUPERADMIN", "SCHOOL_ADMIN", "TEACHER"),
  listSectionAssignments
);

/* =========================================================
   BACKWARD COMPATIBILITY (LEGACY)
   ========================================================= */

router.post(
  "/sections/:sectionId/class-tutor",
  requireRole("SUPERADMIN", "SCHOOL_ADMIN"),
  assignClassTutors
);

router.delete(
  "/sections/:sectionId/class-tutor",
  requireRole("SUPERADMIN", "SCHOOL_ADMIN"),
  removeAllClassTutors
);

export default router;