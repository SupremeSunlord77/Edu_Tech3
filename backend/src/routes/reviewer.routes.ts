import { Router } from "express";
import { authenticate } from "../middleware/auth.middleware";
import { requireRole } from "../middleware/role.middleware";
import {
  createReviewer,
  listReviewers,
  getReviewer,
  updateReviewer,
  deleteReviewer,
  getReviewerAssignments,
} from "../controllers/reviewer.controller";

const router = Router();

router.use(authenticate);

/**
 * CREATE REVIEWER
 * POST /api/v1/reviewers
 * 
 * Body: {
 *   name: string,
 *   email: string,
 *   phone: string,
 *   password: string,
 *   specializations: string[],
 *   assignments: [{
 *     schoolId: string,
 *     schoolName: string,
 *     grades: [{
 *       gradeId: string,
 *       gradeName: string,
 *       sections: [{
 *         sectionId: string,
 *         sectionName: string,
 *         subjects: string[]
 *       }]
 *     }]
 *   }]
 * }
 */
router.post(
  "/",
  requireRole("SUPERADMIN"),
  createReviewer
);

/**
 * LIST REVIEWERS
 * GET /api/v1/reviewers?search=&status=active
 */
router.get(
  "/",
  requireRole("SUPERADMIN"),
  listReviewers
);

/**
 * GET REVIEWER BY ID
 * GET /api/v1/reviewers/:reviewerId
 */
router.get(
  "/:reviewerId",
  requireRole("SUPERADMIN"),
  getReviewer
);

/**
 * UPDATE REVIEWER
 * PUT /api/v1/reviewers/:reviewerId
 */
router.put(
  "/:reviewerId",
  requireRole("SUPERADMIN"),
  updateReviewer
);

/**
 * DELETE REVIEWER
 * DELETE /api/v1/reviewers/:reviewerId
 */
router.delete(
  "/:reviewerId",
  requireRole("SUPERADMIN"),
  deleteReviewer
);

/**
 * GET REVIEWER ASSIGNMENTS
 * GET /api/v1/reviewers/:reviewerId/assignments
 */
router.get(
  "/:reviewerId/assignments",
  requireRole("SUPERADMIN"),
  getReviewerAssignments
);

export default router;