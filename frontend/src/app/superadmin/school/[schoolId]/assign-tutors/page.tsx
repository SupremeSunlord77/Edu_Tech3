"use client";

import { useState, useEffect } from "react";
import { useParams, useRouter } from "next/navigation";
import { Plus, Edit, Trash2, X, ChevronDown, ArrowLeft } from "lucide-react";
import { api } from "@/lib/api";

// --- Interfaces ---
interface Tutor {
  id: string;
  name: string;
  email: string;
}

interface Section {
  id: string;
  name: string;
  subjects: { id: string; name: string }[];
}

interface Grade {
  id: string;
  name: string;
  order: number; // Added for sorting consistency if available, optional
  sections: Section[];
}

interface Assignment {
  id: string;
  tutorId: string;
  tutorName: string;
  tutorEmail?: string;
  assignments: Record<string, string[]>; // Key: "Grade-Section", Value: ["Math", "Eng"]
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
      const [dashboardRes, tutorsRes, assignmentsRes] = await Promise.all([
        api.get(`/schools/${schoolId}/dashboard`),
        api.get(`/schools/${schoolId}/tutors`),
        // We fetch existing assignments to display the list view
        api.get(`/schools/${schoolId}/assignments`).catch(() => ({ data: [] })),
      ]);

      setGrades(dashboardRes.data.grades || []);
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
  const getAssignmentKey = (gradeName: string, section: string) => `${gradeName}-${section}`;

  const toggleSubject = (gradeName: string, section: string, subject: string) => {
    const key = getAssignmentKey(gradeName, section);
    const currentSubjects = currentAssignments[key] || [];

    if (currentSubjects.includes(subject)) {
      setCurrentAssignments({
        ...currentAssignments,
        [key]: currentSubjects.filter((s) => s !== subject),
      });
    } else {
      setCurrentAssignments({
        ...currentAssignments,
        [key]: [...currentSubjects, subject],
      });
    }
  };

  const getSubjectsForSection = (gradeName: string, section: string) => {
    const key = getAssignmentKey(gradeName, section);
    return currentAssignments[key] || [];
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
    // Validation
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
        await api.put(`/schools/${schoolId}/assignments`, payload); // Assuming PUT logic exists or using POST
        showToast("Assignment updated successfully");
      } else {
        await api.post(`/schools/${schoolId}/assignments`, payload);
        showToast("Subject tutor assigned successfully");
      }

      closeModal();
      loadData();
    } catch (err: any) {
      const errorMessage = err.response?.data?.message || "Assignment failed";
      setValidationErrors({ general: errorMessage });
    } finally {
      setActionLoading(false);
    }
  };

  const handleEditAssignment = (assignment: Assignment) => {
    setTutorId(assignment.tutorId);
    setCurrentAssignments(assignment.assignments);
    setEditingAssignmentId(assignment.id);
    setValidationErrors({});
    setIsModalOpen(true);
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
      showToast(err.response?.data?.message || "Delete failed", "error");
    } finally {
      setActionLoading(false);
    }
  };

  if (loading) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center">
        <div className="text-center">
          <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-gray-900 mx-auto"></div>
          <p className="mt-4 text-gray-600">Loading...</p>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-slate-50">
      {/* Toast Notifications */}
      <div className="fixed top-4 right-4 z-50 space-y-2">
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
            <button onClick={() => setToasts((prev) => prev.filter((t) => t.id !== toast.id))} className="text-gray-400 hover:text-gray-600">
              &times;
            </button>
          </div>
        ))}
      </div>

      {/* Header */}
      <header className="bg-white border-b border-gray-200 px-6 py-4">
        <div className="mx-auto max-w-5xl flex items-center justify-between">
          <div className="flex items-center gap-4">
            <button
              onClick={() => router.back()}
              className="inline-flex items-center gap-2 text-sm text-gray-600 hover:text-gray-900"
            >
              <ArrowLeft className="h-4 w-4" />
              Back
            </button>
            <div>
              <h1 className="text-xl font-semibold text-gray-900">Subject Tutor Assignments</h1>
              <p className="text-sm text-gray-500">Assign tutors to specific subjects in classes</p>
            </div>
          </div>
          <button
            onClick={() => {
              closeModal();
              setIsModalOpen(true);
            }}
            className="inline-flex items-center gap-2 rounded-full bg-gray-900 px-5 py-2.5 text-sm font-medium text-white shadow-lg hover:bg-gray-800"
          >
            <Plus className="h-4 w-4" />
            Assign Subject Tutor
          </button>
        </div>
      </header>

      {/* Main Content */}
      <div className="mx-auto max-w-5xl px-6 py-6 sm:px-8 sm:py-10">
        {savedAssignments.length > 0 ? (
          <div>
            <div className="space-y-3">
              {savedAssignments.map((assignment) => {
                const isExpanded = expandedCardId === assignment.id;
                const assignmentDetails = Object.entries(assignment.assignments).map(([key, subjects]) => ({
                  key,
                  subjects: Array.isArray(subjects) ? subjects : [],
                }));

                return (
                  <div
                    key={assignment.id}
                    className="rounded-lg border border-gray-200 bg-white shadow-sm overflow-hidden"
                  >
                    <div className="px-5 py-4 flex items-center justify-between">
                      <div className="flex-1">
                        <h3 className="text-base font-semibold text-gray-900">{assignment.tutorName}</h3>
                        {assignment.tutorEmail && (
                          <p className="text-sm text-gray-500">{assignment.tutorEmail}</p>
                        )}
                      </div>
                      <div className="flex items-center gap-2">
                        <button
                          onClick={() => handleEditAssignment(assignment)}
                          className="inline-flex items-center gap-1 rounded-lg border border-gray-300 px-3 py-2 text-sm font-medium text-gray-900 hover:bg-gray-50"
                        >
                          <Edit className="h-4 w-4" />
                          <span>Edit</span>
                        </button>
                        <button
                          onClick={() => setDeleteConfirm({ isOpen: true, id: assignment.id, name: assignment.tutorName })}
                          className="inline-flex items-center gap-1 rounded-lg border border-red-300 px-3 py-2 text-sm font-medium text-red-600 hover:bg-red-50"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                        <button
                          onClick={() => setExpandedCardId(isExpanded ? null : assignment.id)}
                          className="inline-flex items-center rounded-lg border border-gray-300 px-3 py-2 text-gray-600 hover:bg-gray-50"
                        >
                          <ChevronDown className={`h-5 w-5 transition-transform ${isExpanded ? "rotate-180" : ""}`} />
                        </button>
                      </div>
                    </div>

                    {isExpanded && (
                      <div className="border-t border-gray-200 bg-gray-50 px-5 py-4">
                        {assignmentDetails.length > 0 ? (
                          <div className="grid gap-3 sm:grid-cols-2">
                            {assignmentDetails.map(({ key, subjects }) =>
                              subjects.length > 0 ? (
                                <div key={key} className="p-3 rounded-lg bg-white border border-gray-200">
                                  <p className="text-sm font-semibold text-gray-900 mb-2">{key}</p>
                                  <div className="flex flex-wrap gap-2">
                                    {subjects.map((subject) => (
                                      <span
                                        key={subject}
                                        className="inline-flex items-center rounded-full bg-blue-100 px-3 py-1 text-xs font-medium text-blue-700"
                                      >
                                        {subject}
                                      </span>
                                    ))}
                                  </div>
                                </div>
                              ) : null
                            )}
                          </div>
                        ) : (
                          <p className="text-sm text-gray-500 italic">No specific subjects assigned.</p>
                        )}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        ) : (
          <div className="rounded-xl border-2 border-dashed border-gray-200 bg-gray-50 p-8 text-center">
            <p className="text-sm text-gray-500">No subject tutors assigned yet</p>
            <button
              onClick={() => setIsModalOpen(true)}
              className="mt-3 inline-flex items-center gap-1.5 text-sm font-medium text-gray-900 hover:text-gray-700"
            >
              <Plus className="h-4 w-4" />
              Assign your first subject tutor
            </button>
          </div>
        )}

        {/* Modal */}
        {isModalOpen && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black bg-opacity-50">
            <div className="w-full max-w-2xl max-h-[90vh] overflow-y-auto rounded-lg bg-white p-6 shadow-lg">
              <div className="mb-6 flex items-center justify-between">
                <h3 className="text-lg font-semibold text-gray-900">
                  {editingAssignmentId ? "Edit Assignments" : "Assign Subject Tutor"}
                </h3>
                <button onClick={closeModal} className="text-gray-500 hover:text-gray-900">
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
                    <div className="mb-3 rounded-lg bg-red-50 border border-red-200 p-3">
                      <p className="text-xs text-red-700">{validationErrors.tutor}</p>
                    </div>
                  )}
                  <select
                    value={tutorId}
                    onChange={(e) => {
                      setTutorId(e.target.value);
                      if (validationErrors.tutor) setValidationErrors({ ...validationErrors, tutor: "" });
                    }}
                    className="w-full rounded-lg border border-gray-300 px-4 py-2 text-sm text-gray-900 focus:border-gray-900 focus:outline-none focus:ring-1 focus:ring-gray-900"
                  >
                    <option value="">Select a tutor</option>
                    {tutors.map((t) => (
                      <option key={t.id} value={t.id}>
                        {t.name} ({t.email})
                      </option>
                    ))}
                  </select>
                </div>

                {/* Grade & Section Accordion */}
                <div>
                  <label className="block text-sm font-medium text-gray-900 mb-3">
                    Assign Subjects <span className="text-red-600">*</span>
                  </label>
                  {validationErrors.assignment && (
                    <div className="mb-3 rounded-lg bg-red-50 border border-red-200 p-3">
                      <p className="text-xs text-red-700">{validationErrors.assignment}</p>
                    </div>
                  )}
                  
                  <div className="space-y-3 max-h-[400px] overflow-y-auto pr-2">
                    {grades.map((grade) => {
                      // Check if any subject in this grade is currently selected
                      const hasSelectionInGrade = grade.sections.some(s => {
                         const key = getAssignmentKey(grade.name, s.name);
                         return currentAssignments[key]?.length > 0;
                      });

                      return (
                        <div key={grade.id} className="border border-gray-200 rounded-lg overflow-hidden">
                          {/* Grade Header */}
                          <button
                            onClick={() => setExpandedGrade(expandedGrade === grade.id ? null : grade.id)}
                            className={`w-full px-4 py-3 flex items-center justify-between transition-all ${
                              hasSelectionInGrade ? "bg-blue-50 border-b border-gray-200" : "bg-white hover:bg-gray-50"
                            }`}
                          >
                            <span className="text-sm font-semibold text-gray-900">{grade.name}</span>
                            <ChevronDown
                              className={`h-5 w-5 text-gray-500 transition-transform ${
                                expandedGrade === grade.id ? "rotate-180" : ""
                              }`}
                            />
                          </button>

                          {/* Sections */}
                          {expandedGrade === grade.id && (
                            <div className="bg-gray-50 border-t border-gray-200 p-3 space-y-2">
                              {grade.sections.map((section) => {
                                const sectionKey = getAssignmentKey(grade.name, section.name);
                                const selectedSubjects = getSubjectsForSection(grade.name, section.name);
                                const isSectionExpanded = expandedSection === sectionKey;
                                
                                return (
                                  <div key={section.id} className="bg-white rounded-lg border border-gray-200 overflow-hidden">
                                    <button
                                      onClick={() => setExpandedSection(isSectionExpanded ? null : sectionKey)}
                                      className="w-full px-3 py-2.5 flex items-center justify-between hover:bg-gray-50 transition-all"
                                    >
                                      <div className="flex items-center gap-2">
                                        <span className="inline-flex items-center justify-center h-6 w-6 rounded-full bg-blue-100 text-blue-700 text-xs font-semibold">
                                          {section.name}
                                        </span>
                                        <span className="text-sm font-medium text-gray-900">Section {section.name}</span>
                                        {selectedSubjects.length > 0 && (
                                          <span className="inline-flex items-center gap-0.5 px-2 py-1 bg-green-100 text-green-700 text-xs rounded-full font-medium">
                                            ✓ {selectedSubjects.length}
                                          </span>
                                        )}
                                      </div>
                                      <ChevronDown
                                        className={`h-4 w-4 text-gray-500 transition-transform ${
                                          isSectionExpanded ? "rotate-180" : ""
                                        }`}
                                      />
                                    </button>

                                    {/* Subject Selection Grid */}
                                    {isSectionExpanded && (
                                      <div className="px-3 py-3 bg-gray-50 border-t border-gray-200">
                                        <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                                          {section.subjects.length > 0 ? (
                                            section.subjects.map((sub) => (
                                              <button
                                                key={sub.id}
                                                onClick={() => toggleSubject(grade.name, section.name, sub.name)}
                                                className={`py-2 px-3 rounded-lg border-2 text-xs font-medium transition-all ${
                                                  selectedSubjects.includes(sub.name)
                                                    ? "border-green-600 bg-green-50 text-green-700"
                                                    : "border-gray-300 bg-white text-gray-600 hover:border-green-400"
                                                }`}
                                              >
                                                {sub.name}
                                              </button>
                                            ))
                                          ) : (
                                            <p className="col-span-2 text-xs text-gray-400 italic">No subjects configured for this section.</p>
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
                </div>
              </div>

              {validationErrors.general && (
                <div className="mt-6 p-4 bg-red-50 border border-red-200 rounded-lg">
                  <p className="text-sm text-red-700">{validationErrors.general}</p>
                </div>
              )}

              {/* Actions */}
              <div className="mt-6 flex gap-3">
                <button
                  onClick={closeModal}
                  disabled={actionLoading}
                  className="flex-1 rounded-lg border border-gray-300 px-4 py-2 text-sm font-medium text-gray-900 hover:bg-gray-50 disabled:opacity-50"
                >
                  Cancel
                </button>
                <button
                  onClick={handleAssignTutor}
                  disabled={actionLoading}
                  className="flex-1 rounded-lg bg-gray-900 px-4 py-2 text-sm font-medium text-white hover:bg-gray-800 disabled:opacity-50"
                >
                  {actionLoading ? "Saving..." : "Save Assignments"}
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Delete Confirmation Modal */}
        {deleteConfirm.isOpen && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black bg-opacity-50">
            <div className="w-full max-w-md rounded-lg bg-white p-6 shadow-lg">
              <div className="flex items-center justify-center w-12 h-12 mx-auto mb-4 rounded-full bg-red-100">
                <Trash2 className="h-6 w-6 text-red-600" />
              </div>
              <h3 className="text-lg font-semibold text-gray-900 text-center mb-2">Delete Assignment</h3>
              <p className="text-sm text-gray-600 text-center mb-6">
                Are you sure you want to delete the subject assignments for{" "}
                <span className="font-semibold text-gray-900">{deleteConfirm.name}</span>?
              </p>
              <div className="flex gap-3">
                <button
                  onClick={() => setDeleteConfirm({ isOpen: false, id: null, name: "" })}
                  disabled={actionLoading}
                  className="flex-1 rounded-lg border border-gray-300 px-4 py-2.5 text-sm font-medium text-gray-900 hover:bg-gray-50"
                >
                  Cancel
                </button>
                <button
                  onClick={handleDeleteAssignment}
                  disabled={actionLoading}
                  className="flex-1 rounded-lg bg-red-600 px-4 py-2.5 text-sm font-medium text-white hover:bg-red-700"
                >
                  {actionLoading ? "Deleting..." : "Delete"}
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}