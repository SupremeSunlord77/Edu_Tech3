"use client";

import { useState, useEffect } from "react";
import { useParams, useRouter } from "next/navigation";
import { Plus, Edit, Trash2, X, ChevronDown, ChevronUp, ArrowLeft } from "lucide-react";
import { api } from "@/lib/api";

// --- Interfaces ---
interface Tutor {
  id: string;
  name: string;
  email: string;
}

interface Subject {
  id: string;
  name: string;
  gradeSubjectId?: string;
  tutor?: { id: string; name: string } | null;
}

interface Section {
  id: string;
  name: string;
  subjects: Subject[];
}

interface GradeSubject {
  id: string;
  name: string;
}

interface Grade {
  id: string;
  name: string;
  order: number;
  subjects: GradeSubject[];
  sections: Section[];
}

interface Assignment {
  id: string;
  tutorId: string;
  tutorName: string;
  tutorEmail?: string;
  assignments: Record<string, string[]>;
}

interface Toast {
  id: number;
  message: string;
  type: "success" | "error" | "info";
}

// --- Component ---
export default function SubjectTutorsPage() {
  const params = useParams();
  const router = useRouter();
  const schoolId = params.schoolId as string;

  // --- State ---
  const [loading, setLoading] = useState(true);
  const [tutors, setTutors] = useState<Tutor[]>([]);
  const [grades, setGrades] = useState<Grade[]>([]);
  const [savedAssignments, setSavedAssignments] = useState<Assignment[]>([]);

  // Modal & Form State
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [actionLoading, setActionLoading] = useState(false);
  const [tutorId, setTutorId] = useState("");
  const [currentAssignments, setCurrentAssignments] = useState<Record<string, string[]>>({});
  const [editingAssignmentId, setEditingAssignmentId] = useState<string | null>(null);

  // UI State (Accordions)
  const [expandedGrade, setExpandedGrade] = useState<string | null>(null);
  const [expandedSection, setExpandedSection] = useState<string | null>(null);
  const [expandedCardId, setExpandedCardId] = useState<string | null>(null);

  // Validation
  const [validationErrors, setValidationErrors] = useState<Record<string, string>>({});

  // Toast State
  const [toasts, setToasts] = useState<Toast[]>([]);
  const [toastCounter, setToastCounter] = useState(0);

  // Delete confirmation
  const [deleteConfirm, setDeleteConfirm] = useState<{
    isOpen: boolean;
    id: string | null;
    name: string;
  }>({ isOpen: false, id: null, name: "" });

  // --- Toast Helper ---
  const showToast = (message: string, type: "success" | "error" | "info" = "success") => {
    const id = toastCounter;
    setToastCounter((prev) => prev + 1);
    setToasts((prev) => [...prev, { id, message, type }]);
    setTimeout(() => setToasts((prev) => prev.filter((t) => t.id !== id)), 5000);
  };

  // --- Data Loading ---
  const loadData = async () => {
    try {
      setLoading(true);
      const [gradesRes, tutorsRes, assignmentsRes] = await Promise.all([
        api.get(`/schools/${schoolId}/grades`),
        api.get(`/schools/${schoolId}/tutors`),
        api.get(`/schools/${schoolId}/assignments`).catch(() => ({ data: [] })),
      ]);

      setGrades(gradesRes.data || []);
      setTutors(tutorsRes.data || []);
      setSavedAssignments(assignmentsRes.data || []);
    } catch (err) {
      showToast("Failed to load data", "error");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (schoolId) {
      loadData();
    }
  }, [schoolId]);

  // --- Logic Helpers ---
  const getAssignmentKey = (gradeName: string, sectionName: string) => `${gradeName}:::${sectionName}`;

  const toggleSubject = (gradeName: string, sectionName: string, subjectName: string) => {
    const key = getAssignmentKey(gradeName, sectionName);
    const currentSubjects = currentAssignments[key] || [];

    if (currentSubjects.includes(subjectName)) {
      setCurrentAssignments({
        ...currentAssignments,
        [key]: currentSubjects.filter((s) => s !== subjectName),
      });
    } else {
      setCurrentAssignments({
        ...currentAssignments,
        [key]: [...currentSubjects, subjectName],
      });
    }
  };

  const getSubjectsForSection = (gradeName: string, sectionName: string) => {
    const key = getAssignmentKey(gradeName, sectionName);
    return currentAssignments[key] || [];
  };

  const hasSubjectsSelected = (gradeName: string, sectionName: string) => {
    return getSubjectsForSection(gradeName, sectionName).length > 0;
  };

  const closeModal = () => {
    setIsModalOpen(false);
    setEditingAssignmentId(null);
    setTutorId("");
    setCurrentAssignments({});
    setExpandedGrade(null);
    setExpandedSection(null);
    setValidationErrors({});
  };

  // --- Handlers ---
  const handleAssignTutor = async () => {
    const errors: Record<string, string> = {};
    if (!tutorId) errors.tutor = "A tutor must be selected";

    const hasAnyAssignment = Object.values(currentAssignments).some(
      (subjects) => Array.isArray(subjects) && subjects.length > 0
    );
    if (!hasAnyAssignment) errors.assignment = "At least one subject must be assigned";

    if (Object.keys(errors).length > 0) {
      setValidationErrors(errors);
      return;
    }

    try {
      setActionLoading(true);

      const payload = {
        tutorId,
        assignments: currentAssignments,
      };

      if (editingAssignmentId) {
        await api.put(`/schools/${schoolId}/assignments/${editingAssignmentId}`, payload);
        showToast("Assignment updated successfully");
      } else {
        await api.post(`/schools/${schoolId}/assignments`, payload);
        showToast("Tutor assigned successfully");
      }

      closeModal();
      loadData();
    } catch (err: any) {
      const errorMsg = err.response?.data?.message || err.response?.data?.errors?.join(", ") || "Failed to assign tutor";
      showToast(errorMsg, "error");
      setValidationErrors({ general: errorMsg });
    } finally {
      setActionLoading(false);
    }
  };

  const handleDeleteAssignment = async () => {
    if (!deleteConfirm.id) return;

    try {
      setActionLoading(true);
      await api.delete(`/schools/${schoolId}/assignments/${deleteConfirm.id}`);
      showToast("Assignment deleted successfully");
      setDeleteConfirm({ isOpen: false, id: null, name: "" });
      loadData();
    } catch (err: any) {
      showToast(err.response?.data?.message || "Failed to delete assignment", "error");
    } finally {
      setActionLoading(false);
    }
  };

  const openEditModal = (assignment: Assignment) => {
    setEditingAssignmentId(assignment.id);
    setTutorId(assignment.tutorId);
    setCurrentAssignments(assignment.assignments || {});
    setExpandedGrade(null);
    setExpandedSection(null);
    setValidationErrors({});
    setIsModalOpen(true);
  };

  if (loading) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center">
        <div className="text-center">
          <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-gray-900 mx-auto"></div>
          <p className="mt-4 text-gray-600">Loading assignments...</p>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-slate-50">
      {/* Toast Notifications */}
      <div className="fixed top-4 right-4 z-[100] space-y-2">
        {toasts.map((toast) => (
          <div
            key={toast.id}
            className={`flex items-center gap-3 px-4 py-3 rounded-lg shadow-lg ${
              toast.type === "success"
                ? "bg-green-50 border border-green-200 text-green-800"
                : toast.type === "error"
                ? "bg-red-50 border border-red-200 text-red-800"
                : "bg-blue-50 border border-blue-200 text-blue-800"
            }`}
          >
            <span className="text-sm">{toast.message}</span>
            <button
              onClick={() => setToasts((prev) => prev.filter((t) => t.id !== toast.id))}
              className="text-gray-400 hover:text-gray-600"
            >
              &times;
            </button>
          </div>
        ))}
      </div>

      {/* Dark Header */}
      <header className="bg-gray-900 text-white">
        <div className="mx-auto max-w-5xl px-6 py-4 sm:px-8">
          <div className="flex items-center justify-between">
            {/* Left: Back button and Title */}
            <div className="flex items-center gap-4">
              <button
                onClick={() => router.back()}
                className="flex items-center justify-center h-10 w-10 rounded-xl bg-gray-800 hover:bg-gray-700 transition-colors"
              >
                <ArrowLeft className="h-5 w-5" />
              </button>
              <div>
                <h1 className="text-lg font-bold">Tutor Assignments</h1>
                <p className="text-sm text-gray-400">Assign tutors to grades, sections and subjects</p>
              </div>
            </div>

            {/* Right: Assign Button */}
            <button
              onClick={() => {
                setEditingAssignmentId(null);
                setTutorId("");
                setCurrentAssignments({});
                setExpandedGrade(null);
                setExpandedSection(null);
                setValidationErrors({});
                setIsModalOpen(true);
              }}
              className="inline-flex items-center gap-2 rounded-lg bg-gray-800 hover:bg-gray-700 px-4 py-2.5 text-sm font-medium text-white border border-gray-700 transition-colors"
            >
              <Plus className="h-4 w-4" />
              Assign Tutor
            </button>
          </div>
        </div>
      </header>

      {/* Main Content */}
      <div className="mx-auto max-w-5xl px-6 py-8 sm:px-8">
        {savedAssignments.length > 0 ? (
          <div>
            <h2 className="text-xl font-bold text-gray-900 mb-6">Tutor Assignments</h2>

            {/* Assignment Cards */}
            <div className="space-y-4">
              {savedAssignments.map((assignment) => (
                <div
                  key={assignment.id}
                  className="bg-white rounded-xl border border-gray-200 p-5 shadow-sm"
                >
                  <div className="flex items-center justify-between">
                    {/* Tutor Name */}
                    <div className="flex-1">
                      <h3 className="text-base font-semibold text-gray-900">{assignment.tutorName}</h3>
                    </div>

                    {/* Action Buttons */}
                    <div className="flex items-center gap-2">
                      <button
                        onClick={() => openEditModal(assignment)}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-gray-300 bg-white px-4 py-2 text-sm font-medium text-gray-700 hover:bg-gray-50 transition-colors"
                      >
                        <Edit className="h-4 w-4" />
                        Edit
                      </button>
                      <button
                        onClick={() =>
                          setDeleteConfirm({
                            isOpen: true,
                            id: assignment.id,
                            name: assignment.tutorName,
                          })
                        }
                        className="inline-flex items-center gap-1.5 rounded-lg border border-red-200 bg-white px-4 py-2 text-sm font-medium text-red-600 hover:bg-red-50 transition-colors"
                      >
                        <Trash2 className="h-4 w-4" />
                        Delete
                      </button>
                      <button
                        onClick={() =>
                          setExpandedCardId(expandedCardId === assignment.id ? null : assignment.id)
                        }
                        className="inline-flex items-center justify-center h-9 w-9 rounded-lg border border-gray-300 bg-white hover:bg-gray-50 transition-colors"
                      >
                        {expandedCardId === assignment.id ? (
                          <ChevronUp className="h-4 w-4 text-gray-500" />
                        ) : (
                          <ChevronDown className="h-4 w-4 text-gray-500" />
                        )}
                      </button>
                    </div>
                  </div>

                  {/* Expanded Details */}
                  {expandedCardId === assignment.id && assignment.assignments && (
                    <div className="mt-4 pt-4 border-t border-gray-200">
                      <div className="space-y-3">
                        {Object.entries(assignment.assignments).map(([key, subjects]) => {
                          const [gradeName, sectionName] = key.split(":::");
                          if (!subjects || subjects.length === 0) return null;
                          return (
                            <div key={key} className="bg-gray-50 rounded-lg p-3">
                              <p className="text-sm font-medium text-gray-900 mb-2">
                                {gradeName} - Section {sectionName}
                              </p>
                              <div className="flex flex-wrap gap-2">
                                {subjects.map((subject) => (
                                  <span
                                    key={subject}
                                    className="inline-flex items-center px-2.5 py-1 rounded-full bg-blue-100 text-blue-700 text-xs font-medium"
                                  >
                                    {subject}
                                  </span>
                                ))}
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  )}
                </div>
              ))}
            </div>
          </div>
        ) : (
          <div className="rounded-2xl border border-dashed border-gray-300 bg-white p-12 text-center">
            <div className="mx-auto h-12 w-12 rounded-full bg-gray-100 flex items-center justify-center mb-4">
              <Plus className="h-6 w-6 text-gray-400" />
            </div>
            <h3 className="text-lg font-semibold text-gray-900 mb-2">No Assignments Yet</h3>
            <p className="text-gray-500 mb-4">Start by assigning a tutor to subjects</p>
            <button
              onClick={() => {
                setEditingAssignmentId(null);
                setTutorId("");
                setCurrentAssignments({});
                setIsModalOpen(true);
              }}
              className="inline-flex items-center gap-2 rounded-full bg-gray-900 px-5 py-2.5 text-sm font-medium text-white shadow-lg hover:bg-gray-800"
            >
              <Plus className="h-4 w-4" />
              Assign First Tutor
            </button>
          </div>
        )}
      </div>

      {/* Delete Confirmation Modal */}
      {deleteConfirm.isOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black bg-opacity-50">
          <div className="w-full max-w-sm rounded-xl bg-white p-6 shadow-lg">
            <h3 className="text-lg font-semibold text-gray-900 mb-2">Delete Assignment</h3>
            <p className="text-sm text-gray-600 mb-6">
              Are you sure you want to delete the assignment for <strong>{deleteConfirm.name}</strong>?
            </p>
            <div className="flex gap-3">
              <button
                onClick={() => setDeleteConfirm({ isOpen: false, id: null, name: "" })}
                disabled={actionLoading}
                className="flex-1 rounded-lg border border-gray-300 px-4 py-2.5 text-sm font-medium text-gray-900 hover:bg-gray-50 disabled:opacity-50"
              >
                Cancel
              </button>
              <button
                onClick={handleDeleteAssignment}
                disabled={actionLoading}
                className="flex-1 rounded-lg bg-red-600 px-4 py-2.5 text-sm font-medium text-white hover:bg-red-700 disabled:opacity-50"
              >
                {actionLoading ? "Deleting..." : "Delete"}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Assign Tutor Modal */}
      {isModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black bg-opacity-50">
          <div className="w-full max-w-xl max-h-[90vh] overflow-y-auto rounded-xl bg-white p-6 shadow-lg">
            {/* Modal Header */}
            <div className="mb-6 flex items-center justify-between">
              <h3 className="text-lg font-semibold text-gray-900">
                {editingAssignmentId ? "Edit Assignment" : "Assign Tutor"}
              </h3>
              <button onClick={closeModal} className="text-gray-400 hover:text-gray-600">
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="space-y-6">
              {/* Select Tutor */}
              <div>
                <label className="block text-sm font-medium text-gray-900 mb-2">
                  Select Tutor <span className="text-red-600">*</span>
                </label>
                {validationErrors.tutor && (
                  <p className="text-xs text-red-600 mb-2">{validationErrors.tutor}</p>
                )}
                <select
                  value={tutorId}
                  onChange={(e) => setTutorId(e.target.value)}
                  className="w-full rounded-lg border border-gray-300 px-4 py-3 text-sm text-gray-900 focus:border-gray-900 focus:outline-none focus:ring-1 focus:ring-gray-900"
                >
                  <option value="">-- Select a Tutor --</option>
                  {tutors.map((tutor) => (
                    <option key={tutor.id} value={tutor.id}>
                      {tutor.name} ({tutor.email})
                    </option>
                  ))}
                </select>
              </div>

              {/* Assign Grades & Sections */}
              <div>
                <label className="block text-sm font-medium text-gray-900 mb-3">
                  Assign Grades & Sections <span className="text-red-600">*</span>
                </label>
                {validationErrors.assignment && (
                  <p className="text-xs text-red-600 mb-2">{validationErrors.assignment}</p>
                )}

                {grades.length > 0 ? (
                  <div className="space-y-2">
                    {grades.map((grade) => {
                      const isGradeExpanded = expandedGrade === grade.id;

                      return (
                        <div
                          key={grade.id}
                          className="border border-gray-200 rounded-lg overflow-hidden"
                        >
                          {/* Grade Header */}
                          <button
                            onClick={() =>
                              setExpandedGrade(isGradeExpanded ? null : grade.id)
                            }
                            className="w-full px-4 py-3 flex items-center justify-between bg-white hover:bg-gray-50 transition-colors"
                          >
                            <span className="text-sm font-semibold text-gray-900">
                              {grade.name}
                            </span>
                            {isGradeExpanded ? (
                              <ChevronUp className="h-5 w-5 text-gray-400" />
                            ) : (
                              <ChevronDown className="h-5 w-5 text-gray-400" />
                            )}
                          </button>

                          {/* Sections */}
                          {isGradeExpanded && (
                            <div className="border-t border-gray-200 bg-gray-50 p-3 space-y-2">
                              {grade.sections.map((section) => {
                                const sectionKey = getAssignmentKey(grade.name, section.name);
                                const selectedSubjects = getSubjectsForSection(grade.name, section.name);
                                const isSectionExpanded = expandedSection === sectionKey;
                                const sectionSubjects = section.subjects || [];

                                return (
                                  <div
                                    key={section.id}
                                    className="bg-white rounded-lg border border-gray-200 overflow-hidden"
                                  >
                                    {/* Section Header */}
                                    <button
                                      onClick={() =>
                                        setExpandedSection(isSectionExpanded ? null : sectionKey)
                                      }
                                      className="w-full px-3 py-2.5 flex items-center justify-between hover:bg-gray-50 transition-colors"
                                    >
                                      <div className="flex items-center gap-2">
                                        <span className="inline-flex items-center justify-center h-6 w-6 rounded-full bg-blue-100 text-blue-700 text-xs font-semibold">
                                          {section.name.charAt(0)}
                                        </span>
                                        <span className="text-sm font-medium text-gray-900">
                                          Section {section.name}
                                        </span>
                                        {selectedSubjects.length > 0 && (
                                          <span className="inline-flex items-center px-2 py-0.5 bg-green-100 text-green-700 text-xs rounded-full font-medium">
                                            {selectedSubjects.length} selected
                                          </span>
                                        )}
                                      </div>
                                      {isSectionExpanded ? (
                                        <ChevronUp className="h-4 w-4 text-gray-400" />
                                      ) : (
                                        <ChevronDown className="h-4 w-4 text-gray-400" />
                                      )}
                                    </button>

                                    {/* Subjects Grid */}
                                    {isSectionExpanded && (
                                      <div className="px-3 py-3 bg-gray-50 border-t border-gray-200">
                                        <p className="text-xs font-medium text-gray-600 mb-3">
                                          Select Subjects for Section {section.name}
                                        </p>
                                        <div className="grid grid-cols-2 gap-2">
                                          {sectionSubjects.length > 0 ? (
                                            sectionSubjects.map((sub) => (
                                              <button
                                                key={sub.id}
                                                onClick={() =>
                                                  toggleSubject(grade.name, section.name, sub.name)
                                                }
                                                className={`py-2.5 px-4 rounded-lg border text-sm font-medium transition-all ${
                                                  selectedSubjects.includes(sub.name)
                                                    ? "border-blue-500 bg-blue-50 text-blue-700"
                                                    : "border-gray-300 bg-white text-gray-600 hover:border-gray-400"
                                                }`}
                                              >
                                                {sub.name}
                                              </button>
                                            ))
                                          ) : (
                                            <p className="col-span-2 text-xs text-gray-400 italic">
                                              No subjects assigned to this section.
                                            </p>
                                          )}
                                        </div>
                                      </div>
                                    )}
                                  </div>
                                );
                              })}
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                ) : (
                  <p className="text-sm text-gray-500 italic">No grades found. Create classes first.</p>
                )}
              </div>

              {validationErrors.general && (
                <div className="p-4 bg-red-50 border border-red-200 rounded-lg">
                  <p className="text-sm text-red-700">{validationErrors.general}</p>
                </div>
              )}
            </div>

            {/* Actions */}
            <div className="mt-6 flex gap-3">
              <button
                onClick={closeModal}
                disabled={actionLoading}
                className="flex-1 rounded-lg border border-gray-300 px-4 py-3 text-sm font-medium text-gray-900 hover:bg-gray-50 disabled:opacity-50"
              >
                Cancel
              </button>
              <button
                onClick={handleAssignTutor}
                disabled={actionLoading}
                className="flex-1 rounded-lg bg-gray-900 px-4 py-3 text-sm font-medium text-white hover:bg-gray-800 disabled:opacity-50"
              >
                {actionLoading ? "Saving..." : editingAssignmentId ? "Update" : "Assign"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}