import { api } from "./api";

export interface ReviewerFormData {
  name: string;
  email: string;
  phone: string;
  password: string;
  specializations: string[];
  assignments: {
    schoolId: string;
    schoolName: string;
    grades: {
      gradeId: string;
      gradeName: string;
      sections: {
        sectionId: string;
        sectionName: string;
        subjects: string[];
      }[];
    }[];
  }[];
}

/**
 * CREATE REVIEWER
 */
export const createReviewer = async (data: ReviewerFormData) => {
  const res = await api.post("/reviewers", data);
  return res.data;
};

/**
 * LIST REVIEWERS
 */
export const listReviewers = async (search?: string, status?: string) => {
  const params = new URLSearchParams();
  if (search) params.append("search", search);
  if (status) params.append("status", status);
  
  const res = await api.get(`/reviewers?${params.toString()}`);
  return res.data;
};

/**
 * GET REVIEWER BY ID
 */
export const getReviewer = async (reviewerId: string) => {
  const res = await api.get(`/reviewers/${reviewerId}`);
  return res.data;
};

/**
 * UPDATE REVIEWER
 */
export const updateReviewer = async (reviewerId: string, data: Partial<ReviewerFormData>) => {
  const res = await api.put(`/reviewers/${reviewerId}`, data);
  return res.data;
};

/**
 * DELETE REVIEWER
 */
export const deleteReviewer = async (reviewerId: string) => {
  const res = await api.delete(`/reviewers/${reviewerId}`);
  return res.data;
};

/**
 * GET REVIEWER ASSIGNMENTS
 */
export const getReviewerAssignments = async (reviewerId: string) => {
  const res = await api.get(`/reviewers/${reviewerId}/assignments`);
  return res.data;
};