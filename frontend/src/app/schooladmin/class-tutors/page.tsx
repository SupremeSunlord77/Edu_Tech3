"use client";

import { useState, useEffect } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { Plus, Trash2, X, ArrowLeft, Users } from "lucide-react";
import { api } from "@/lib/api";

interface Tutor {
  id: string;
  name: string;
  email: string;
}

interface ClassTutor {
  assignmentId: string;
  id: string;
  name: string;
  email?: string;
}

interface Section {
  id: string;
  name: string;
  classTutors?: ClassTutor[];
  classTutor?: { id: string; name: string } | null;
  subjects: { id: string; name: string }[];
}

interface Grade {
  id: string;
  name: string;
  order: number;
  sections: Section[];
}

interface ClassTutorAssignment {
  gradeId: string;
  gradeName: string;
  tutorIds: string[];
  tutorNames: string[];
  sectionIds: string[];
  sectionNames: string[];
}

interface Toast {
  id: number;
  message: string;
  type: "success" | "error" | "info";
}

export default function ClassTutorsPage() {
  const router = useRouter();
  const searchParams = useSearchParams();


  const [loading, setLoading] = useState(true);
  const [tutors, setTutors] = useState<Tutor[]>([]);
  const [grades, setGrades] = useState<Grade[]>([]);
  const [schoolId, setSchoolId] = useState<string | null>(null);
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [actionLoading, setActionLoading] = useState(false);
  const [editingAssignment, setEditingAssignment] = useState<ClassTutorAssignment | null>(null);

  // Form state - Multi-grade support
  const [selectedTutorIds, setSelectedTutorIds] = useState<string[]>([]);
  const [selectedGradeSections, setSelectedGradeSections] = useState<Record<string, string[]>>({});
  // Format: { "gradeId": ["sectionId1", "sectionId2"] }

  const [validationErrors, setValidationErrors] = useState<Record<string, string>>({});

  const [toasts, setToasts] = useState<Toast[]>([]);
  const [toastCounter, setToastCounter] = useState(0);

  const [deleteConfirm, setDeleteConfirm] = useState<{
    isOpen: boolean;
    gradeId: string | null;
    gradeName: string;
  }>({ isOpen: false, gradeId: null, gradeName: "" });

  const showToast = (message: string, type: "success" | "error" | "info" = "success") => {
    const id = toastCounter;
    setToastCounter((prev) => prev + 1);
    setToasts((prev) => [...prev, { id, message, type }]);
    setTimeout(() => setToasts((prev) => prev.filter((t) => t.id !== id)), 5000);
  };

  useEffect(() => {
  const resolveSchoolId = async () => {
    let currentSchoolId = searchParams?.get("schoolId");

    // Fallback for School Admin
    if (!currentSchoolId) {
      try {
        const profileRes = await api.get("/auth/me");
        currentSchoolId = profileRes.data?.data?.schoolId;
      } catch (err) {
        console.error("Failed to resolve schoolId", err);
      }
    }

    if (!currentSchoolId) {
      showToast("No school associated with your account", "error");
      setLoading(false); // 🔑 prevents infinite spinner
      return;
    }

    setSchoolId(currentSchoolId);
  };

  resolveSchoolId();
}, []);

  const loadData = async () => {
    try {
      setLoading(true);
      const [dashboardRes, tutorsRes] = await Promise.all([
        api.get(`/schools/${schoolId}/dashboard`),
        api.get(`/schools/${schoolId}/tutors`),
      ]);
      
      // Dashboard returns { school, stats, grades, tutors, subjects }
      const dashboardData = dashboardRes.data;
      const tutorsData = tutorsRes.data?.data || tutorsRes.data || [];
      
      setGrades(dashboardData.grades || []);
      setTutors(tutorsData);
    } catch (err) {
      console.error('Load data error:', err);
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

  const handleTutorToggle = (tutorId: string) => {
    setSelectedTutorIds((prev) =>
      prev.includes(tutorId) ? prev.filter((id) => id !== tutorId) : [...prev, tutorId]
    );
  };

  // Helper functions for multi-grade selection
  const toggleGrade = (gradeId: string) => {
    if (selectedGradeSections[gradeId]) {
      // Grade is selected, deselect it and all its sections
      const newSelections = { ...selectedGradeSections };
      delete newSelections[gradeId];
      setSelectedGradeSections(newSelections);
    } else {
      // Grade not selected, select it with no sections
      setSelectedGradeSections({
        ...selectedGradeSections,
        [gradeId]: []
      });
    }
  };

  const toggleSection = (gradeId: string, sectionId: string) => {
    const currentSections = selectedGradeSections[gradeId] || [];
    
    if (currentSections.includes(sectionId)) {
      // Remove section
      setSelectedGradeSections({
        ...selectedGradeSections,
        [gradeId]: currentSections.filter(id => id !== sectionId)
      });
    } else {
      // Add section
      setSelectedGradeSections({
        ...selectedGradeSections,
        [gradeId]: [...currentSections, sectionId]
      });
    }
  };

  const toggleAllSectionsForGrade = (gradeId: string, sectionIds: string[]) => {
    const currentSections = selectedGradeSections[gradeId] || [];
    
    if (currentSections.length === sectionIds.length) {
      // All selected, deselect all
      setSelectedGradeSections({
        ...selectedGradeSections,
        [gradeId]: []
      });
    } else {
      // Not all selected, select all
      setSelectedGradeSections({
        ...selectedGradeSections,
        [gradeId]: sectionIds
      });
    }
  };

// REPLACE your handleSaveClassTutorAssignment function with this:

const handleSaveClassTutorAssignment = async () => {
  const errors: Record<string, string> = {};
  
  if (selectedTutorIds.length === 0) {
    errors.tutor = "Select at least one tutor";
  }
  
  // Get all selected sections across all grades
  const allSelectedSections = Object.values(selectedGradeSections).flat();
  
  if (allSelectedSections.length === 0) {
    errors.section = "Select at least one section";
  }

  if (Object.keys(errors).length > 0) {
    setValidationErrors(errors);
    return;
  }

  try {
    setActionLoading(true);

    if (editingAssignment) {
      // EDIT MODE: Handle both tutor and section changes
      console.log('=== EDITING CLASS TUTOR ASSIGNMENT ===');
      console.log('Original tutors:', editingAssignment.tutorIds);
      console.log('New tutors:', selectedTutorIds);
      console.log('Original sections:', editingAssignment.sectionIds);
      console.log('New sections:', allSelectedSections);

      const originalSections = new Set(editingAssignment.sectionIds);
      const newSections = new Set(allSelectedSections);
      const originalTutors = new Set(editingAssignment.tutorIds);
      const newTutors = new Set(selectedTutorIds);

      // Check if tutors changed
      const tutorsChanged = 
        originalTutors.size !== newTutors.size ||
        ![...originalTutors].every(id => newTutors.has(id));

      // Sections that remain (in both original and new)
      const sectionsRemaining = [...originalSections].filter(id => newSections.has(id));
      
      // Sections to REMOVE (were assigned, now unchecked)
      const sectionsToRemove = [...originalSections].filter(id => !newSections.has(id));
      
      // Sections to ADD (newly checked)
      const sectionsToAdd = [...newSections].filter(id => !originalSections.has(id));

      console.log('Tutors changed:', tutorsChanged);
      console.log('Sections remaining:', sectionsRemaining);
      console.log('Sections to remove:', sectionsToRemove);
      console.log('Sections to add:', sectionsToAdd);

      // 1. Remove tutors from removed sections (all tutors)
      for (const sectionId of sectionsToRemove) {
        for (const tutorId of editingAssignment.tutorIds) {
          try {
            await api.delete(`/schools/${schoolId}/assignments/sections/${sectionId}/class-tutors/${tutorId}`);
            console.log(`✅ Removed tutor ${tutorId} from section ${sectionId}`);
          } catch (err: any) {
            console.error(`❌ Failed to remove tutor from section ${sectionId}:`, err);
          }
        }
      }

      // 2. If tutors changed, update remaining sections
      if (tutorsChanged) {
        console.log('Updating tutors in remaining sections...');
        
        for (const sectionId of sectionsRemaining) {
          // Remove tutors that were unchecked
          const tutorsToRemove = [...originalTutors].filter(id => !newTutors.has(id));
          for (const tutorId of tutorsToRemove) {
            try {
              await api.delete(`/schools/${schoolId}/assignments/sections/${sectionId}/class-tutors/${tutorId}`);
              console.log(`✅ Removed tutor ${tutorId} from section ${sectionId}`);
            } catch (err: any) {
              console.error(`❌ Failed to remove tutor ${tutorId}:`, err);
            }
          }
          
          // Add tutors that were newly checked
          const tutorsToAdd = [...newTutors].filter(id => !originalTutors.has(id));
          if (tutorsToAdd.length > 0) {
            try {
              await api.post(`/schools/${schoolId}/assignments/sections/${sectionId}/class-tutors`, {
                tutorIds: tutorsToAdd,
              });
              console.log(`✅ Added tutors to section ${sectionId}`);
            } catch (err: any) {
              console.error(`❌ Failed to add tutors to section ${sectionId}:`, err);
            }
          }
        }
      }

      // 3. Add all selected tutors to newly added sections
      for (const sectionId of sectionsToAdd) {
        await api.post(`/schools/${schoolId}/assignments/sections/${sectionId}/class-tutors`, {
          tutorIds: selectedTutorIds,
        });
        console.log(`✅ Added tutors to new section ${sectionId}`);
      }

      showToast("Class tutor assignment updated");
    } else {
      // CREATE MODE: Assign to all selected sections
      console.log('=== CREATING CLASS TUTOR ASSIGNMENT ===');
      console.log('Tutors:', selectedTutorIds);
      console.log('Grade-Section selections:', selectedGradeSections);
      console.log('All sections to assign:', allSelectedSections);

      for (const sectionId of allSelectedSections) {
        await api.post(`/schools/${schoolId}/assignments/sections/${sectionId}/class-tutors`, {
          tutorIds: selectedTutorIds,
        });
        console.log(`✅ Assigned tutors to section ${sectionId}`);
      }

      showToast(`Class tutors assigned to ${allSelectedSections.length} section(s)`);
    }

    closeModal();
    loadData();
  } catch (err: any) {
    console.error('Assignment error:', err);
    setValidationErrors({ general: err.response?.data?.message || "Assignment failed" });
  } finally {
    setActionLoading(false);
  }
};

  const handleDeleteAssignment = async () => {
    if (!deleteConfirm.gradeId) return;

    try {
      setActionLoading(true);
      const grade = grades.find((g) => g.id === deleteConfirm.gradeId);
      if (grade) {
        for (const section of grade.sections) {
          if (section.classTutors?.length || section.classTutor) {
            await api.delete(`/schools/${schoolId}/assignments/sections/${section.id}/class-tutors`);
          }
        }
      }
      showToast("Class tutor assignment deleted successfully");
      setDeleteConfirm({ isOpen: false, gradeId: null, gradeName: "" });
      loadData();
    } catch (err: any) {
      showToast("Failed to delete assignment", "error");
    } finally {
      setActionLoading(false);
    }
  };

  const openEditModal = (assignment: ClassTutorAssignment) => {
    setEditingAssignment(assignment);
    setSelectedTutorIds(assignment.tutorIds);
    
    // Pre-populate selections with current assignment
    // For editing, we show only the grade that has assignments
    setSelectedGradeSections({
      [assignment.gradeId]: assignment.sectionIds
    });
    
    setValidationErrors({});
    setIsModalOpen(true);
  };

  const closeModal = () => {
    setIsModalOpen(false);
    setEditingAssignment(null);
    setSelectedTutorIds([]);
    setSelectedGradeSections({});
    setValidationErrors({});
  };

  // Build class tutor assignments grouped by grade
  const classTutorAssignments: ClassTutorAssignment[] = grades
    .filter((grade) =>
      grade.sections.some((s) => (s.classTutors?.length ?? 0) > 0 || s.classTutor)
    )
    .map((grade) => {
      const sectionsWithTutors = grade.sections.filter(
        (s) => (s.classTutors?.length ?? 0) > 0 || s.classTutor
      );

      const allTutors: { id: string; name: string }[] = [];
      sectionsWithTutors.forEach((section) => {
        if (section.classTutors?.length) {
          section.classTutors.forEach((t) => {
            if (!allTutors.find((at) => at.id === t.id)) {
              allTutors.push({ id: t.id, name: t.name });
            }
          });
        } else if (section.classTutor) {
          if (!allTutors.find((at) => at.id === section.classTutor!.id)) {
            allTutors.push({ id: section.classTutor.id, name: section.classTutor.name });
          }
        }
      });

      return {
        gradeId: grade.id,
        gradeName: grade.name,
        tutorIds: allTutors.map((t) => t.id),
        tutorNames: allTutors.map((t) => t.name),
        sectionIds: sectionsWithTutors.map((s) => s.id),
        sectionNames: sectionsWithTutors.map((s) => s.name.charAt(0).toUpperCase()),
      };
    });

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
      <div className="fixed top-4 right-4 z-[100] space-y-2">
        {toasts.map((t) => (
          <div
            key={t.id}
            className={`flex items-center gap-3 px-4 py-3 rounded-lg shadow-lg border ${
              t.type === "success"
                ? "bg-green-50 border-green-200 text-green-800"
                : t.type === "error"
                ? "bg-red-50 border-red-200 text-red-800"
                : "bg-blue-50 border-blue-200 text-blue-800"
            }`}
          >
            <span className="text-sm">{t.message}</span>
            <button
              onClick={() => setToasts((prev) => prev.filter((toast) => toast.id !== t.id))}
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
                onClick={() => router.push(`/schooladmin/tutors?schoolId=${schoolId}`)}
                className="flex items-center justify-center h-10 w-10 rounded-xl bg-gray-800 hover:bg-gray-700 transition-colors"
              >
                <ArrowLeft className="h-5 w-5" />
              </button>
              <div>
                <h1 className="text-lg font-bold">Class Tutor Assignments</h1>
                <p className="text-sm text-gray-400">Assign tutors to classes and sections</p>
              </div>
            </div>

            {/* Right: Assign Button */}
            <button
              onClick={() => {
                setSelectedTutorIds([]);
                setSelectedGradeSections({});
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
        {classTutorAssignments.length > 0 ? (
          <div>
            <h2 className="text-xl font-bold text-gray-900 mb-6">Class Tutor Assignments</h2>

            {/* Assignment Cards */}
            <div className="space-y-4">
              {classTutorAssignments.map((assignment) => (
                <div
                  key={assignment.gradeId}
                  className="bg-white rounded-xl border border-gray-200 p-5 shadow-sm"
                >
                  <div className="flex items-start justify-between">
                    {/* Assignment Info */}
                    <div className="flex-1">
                      <h3 className="text-base font-semibold text-gray-900 mb-2">
                        {assignment.gradeName}
                      </h3>
                      <p className="text-sm text-gray-600 mb-1">
                        <span className="text-gray-500">Tutors:</span>{" "}
                        {assignment.tutorNames.join(", ")}
                      </p>
                      <p className="text-sm text-gray-600">
                        <span className="text-gray-500">Sections:</span>{" "}
                        {assignment.sectionNames.join(", ")}
                      </p>
                    </div>

                    {/* Action Buttons */}
                    <div className="flex items-center gap-2 ml-4">
                      <button
                        onClick={() => openEditModal(assignment)}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-gray-300 bg-white px-4 py-2 text-sm font-medium text-gray-700 hover:bg-gray-50 transition-colors"
                      >
                        <svg className="h-4 w-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M11 5H6a2 2 0 00-2 2v11a2 2 0 002 2h11a2 2 0 002-2v-5m-1.414-9.414a2 2 0 112.828 2.828L11.828 15H9v-2.828l8.586-8.586z" />
                        </svg>
                        Edit
                      </button>
                      <button
                        onClick={() =>
                          setDeleteConfirm({
                            isOpen: true,
                            gradeId: assignment.gradeId,
                            gradeName: assignment.gradeName,
                          })
                        }
                        className="inline-flex items-center gap-1.5 rounded-lg border border-red-200 bg-white px-4 py-2 text-sm font-medium text-red-600 hover:bg-red-50 transition-colors"
                      >
                        <Trash2 className="h-4 w-4" />
                        Delete
                      </button>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </div>
        ) : (
          <div className="rounded-2xl border border-dashed border-gray-300 bg-white p-12 text-center">
            <div className="mx-auto h-12 w-12 rounded-full bg-gray-100 flex items-center justify-center mb-4">
              <Users className="h-6 w-6 text-gray-400" />
            </div>
            <h3 className="text-lg font-semibold text-gray-900 mb-2">No Class Tutors Assigned</h3>
            <p className="text-gray-500 mb-4">Start by assigning tutors to your classes</p>
            <button
              onClick={() => setIsModalOpen(true)}
              className="inline-flex items-center gap-2 rounded-full bg-gray-900 px-5 py-2.5 text-sm font-medium text-white shadow-lg hover:bg-gray-800"
            >
              <Plus className="h-4 w-4" />
              Assign First Class Tutor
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
              Are you sure you want to remove all class tutors from{" "}
              <strong>{deleteConfirm.gradeName}</strong>?
            </p>
            <div className="flex gap-3">
              <button
                onClick={() => setDeleteConfirm({ isOpen: false, gradeId: null, gradeName: "" })}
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

      {/* Assign Class Tutor Modal */}
      {isModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black bg-opacity-50">
          <div className="w-full max-w-lg max-h-[90vh] overflow-y-auto rounded-xl bg-white p-6 shadow-lg">
            {/* Modal Header */}
            <div className="mb-6 flex items-center justify-between">
              <h3 className="text-lg font-semibold text-gray-900">
                {editingAssignment ? "Edit Assignment" : "Assign Tutor to Class"}
              </h3>
              <button onClick={closeModal} className="text-gray-400 hover:text-gray-600">
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="space-y-6">
              {/* Step 1: Select Tutors */}
              <div>
                <label className="block text-sm font-medium text-gray-900 mb-3">
                  Step 1: Select Tutors <span className="text-red-600">*</span>
                </label>
                {validationErrors.tutor && (
                  <p className="text-xs text-red-600 mb-2">{validationErrors.tutor}</p>
                )}
                {tutors.length === 0 ? (
                  <p className="text-sm text-gray-500">No tutors available. Please create a tutor first.</p>
                ) : (
                  <div className="space-y-2 max-h-48 overflow-y-auto">
                    {tutors.map((tutor) => (
                      <label
                        key={tutor.id}
                        className={`flex items-center gap-3 p-3 rounded-lg border cursor-pointer transition-colors ${
                          selectedTutorIds.includes(tutor.id)
                            ? "border-blue-500 bg-blue-50"
                            : "border-gray-200 hover:bg-gray-50"
                        }`}
                      >
                        <input
                          type="checkbox"
                          checked={selectedTutorIds.includes(tutor.id)}
                          onChange={() => handleTutorToggle(tutor.id)}
                          className="w-4 h-4 rounded border-gray-300 text-blue-600 focus:ring-blue-500 cursor-pointer"
                        />
                        <div className="flex-1">
                          <p className="text-sm font-medium text-gray-900">{tutor.name}</p>
                          <p className="text-xs text-gray-500">{tutor.email}</p>
                        </div>
                      </label>
                    ))}
                  </div>
                )}
              </div>

              {/* Step 2: Select Grades & Sections */}
              <div>
                <label className="block text-sm font-medium text-gray-900 mb-3">
                  Step 2: Select Grades & Sections <span className="text-red-600">*</span>
                </label>
                {validationErrors.section && (
                  <p className="text-xs text-red-600 mb-2">{validationErrors.section}</p>
                )}
                
                {grades.length === 0 ? (
                  <p className="text-sm text-gray-500">No classes available. Please create a class first.</p>
                ) : (
                  <div className="space-y-3 max-h-96 overflow-y-auto border border-gray-200 rounded-lg p-4">
                    {grades.map((grade) => {
                      const gradeId = grade.id;
                      const isGradeSelected = gradeId in selectedGradeSections;
                      const selectedSections = selectedGradeSections[gradeId] || [];
                      const allSectionIds = grade.sections.map(s => s.id);
                      const allSelected = isGradeSelected && selectedSections.length === allSectionIds.length && allSectionIds.length > 0;
                      
                      return (
                        <div key={gradeId} className="border border-gray-200 rounded-lg overflow-hidden">
                          {/* Grade Header */}
                          <div className="bg-gray-50 p-3 flex items-center gap-3">
                            <input
                              type="checkbox"
                              checked={isGradeSelected}
                              onChange={() => toggleGrade(gradeId)}
                              className="w-4 h-4 rounded border-gray-300 text-blue-600 focus:ring-blue-500 cursor-pointer"
                            />
                            <span className="flex-1 text-sm font-semibold text-gray-900">
                              {grade.name}
                            </span>
                            {isGradeSelected && allSectionIds.length > 0 && (
                              <button
                                type="button"
                                onClick={() => toggleAllSectionsForGrade(gradeId, allSectionIds)}
                                className="text-xs text-blue-600 hover:text-blue-700 font-medium"
                              >
                                {allSelected ? 'Deselect All' : 'Select All'}
                              </button>
                            )}
                          </div>
                          
                          {/* Sections (shown only if grade is selected) */}
                          {isGradeSelected && (
                            <div className="p-3 space-y-2 bg-white">
                              {grade.sections.length === 0 ? (
                                <p className="text-xs text-gray-500 italic">No sections in this class</p>
                              ) : (
                                grade.sections.map((section) => (
                                  <label
                                    key={section.id}
                                    className="flex items-center gap-3 p-2 rounded hover:bg-gray-50 cursor-pointer"
                                  >
                                    <input
                                      type="checkbox"
                                      checked={selectedSections.includes(section.id)}
                                      onChange={() => toggleSection(gradeId, section.id)}
                                      className="w-4 h-4 rounded border-gray-300 text-blue-600 focus:ring-blue-500 cursor-pointer"
                                    />
                                    <span className="text-sm text-gray-700">Section {section.name.charAt(0).toUpperCase()}</span>
                                  </label>
                                ))
                              )}
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
                
                {/* Summary of selections */}
                {Object.keys(selectedGradeSections).length > 0 && (
                  <div className="mt-3 p-3 bg-blue-50 rounded-lg">
                    <p className="text-xs font-medium text-blue-900 mb-1">Selected:</p>
                    {Object.entries(selectedGradeSections).map(([gradeId, sectionIds]) => {
                      const grade = grades.find(g => g.id === gradeId);
                      if (!grade || sectionIds.length === 0) return null;
                      
                      const sectionNames = sectionIds
                        .map(id => grade.sections.find(s => s.id === id)?.name?.charAt(0).toUpperCase())
                        .filter(Boolean)
                        .join(', ');
                      
                      return (
                        <p key={gradeId} className="text-xs text-blue-700">
                          <span className="font-medium">{grade.name}:</span> {sectionNames}
                        </p>
                      );
                    })}
                  </div>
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
                onClick={handleSaveClassTutorAssignment}
                disabled={actionLoading}
                className="flex-1 rounded-lg bg-gray-900 px-4 py-3 text-sm font-medium text-white hover:bg-gray-800 disabled:opacity-50"
              >
                {actionLoading 
                  ? (editingAssignment ? "Updating..." : "Assigning...") 
                  : (editingAssignment ? "Update" : "Assign")
                }
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}