import { Router } from "express";
import { authenticate } from "../middleware/auth.middleware";
import { requireRole } from "../middleware/role.middleware";
import {
  listSchoolSubjects,
  createSchoolSubject,
  updateSchoolSubject,
  deleteSchoolSubject,
  getSubjectUsage,
} from "../controllers/subject.controller";

// mergeParams: true is CRITICAL - inherits :schoolId from parent router
const router = Router({ mergeParams: true });

router.use(authenticate);

/**
 * GET ALL SCHOOL SUBJECTS
 * GET /api/v1/schools/:schoolId/subjects
 */
router.get(
  "/",
  requireRole("SUPERADMIN", "SCHOOL_ADMIN", "TEACHER"),
  listSchoolSubjects
);

/**
 * CREATE SCHOOL SUBJECT
 * POST /api/v1/schools/:schoolId/subjects
 * 
 * Body: { name: string }
 */
router.post(
  "/",
  requireRole("SUPERADMIN", "SCHOOL_ADMIN"),
  createSchoolSubject
);

/**
 * GET SUBJECT USAGE STATS
 * GET /api/v1/schools/:schoolId/subjects/:subjectId/usage
 * Note: This must come BEFORE /:subjectId routes to avoid conflicts
 */
router.get(
  "/:subjectId/usage",
  requireRole("SUPERADMIN", "SCHOOL_ADMIN"),
  getSubjectUsage
);

/**
 * UPDATE SCHOOL SUBJECT
 * PUT /api/v1/schools/:schoolId/subjects/:subjectId
 * 
 * Body: { name: string }
 */
router.put(
  "/:subjectId",
  requireRole("SUPERADMIN", "SCHOOL_ADMIN"),
  updateSchoolSubject
);

/**
 * DELETE SCHOOL SUBJECT
 * DELETE /api/v1/schools/:schoolId/subjects/:subjectId
 * 
 * Query: ?force=true to delete even if it's assigned to sections
 */
router.delete(
  "/:subjectId",
  requireRole("SUPERADMIN", "SCHOOL_ADMIN"),
  deleteSchoolSubject
);

export default router;