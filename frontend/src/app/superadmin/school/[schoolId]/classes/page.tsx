"use client";

import { useState, useEffect } from "react";
import { useParams, useRouter } from "next/navigation";
import { Plus, Trash2, Edit, X, ArrowLeft, Settings } from "lucide-react";
import { api } from "@/lib/api";

interface Subject {
  id: string;
  name: string;
}

interface Section {
  id: string;
  name: string;
  subjects: Subject[];
}

interface Grade {
  id: string;
  name: string;
  order: number;
  sections: Section[];
}

interface SectionFormData {
  id?: string;
  name: string;
  subjects: string[];
  isNew?: boolean;
  toDelete?: boolean;
}

interface Toast {
  id: number;
  message: string;
  type: "success" | "error" | "info";
}

const availableSubjects = [
  "English",
  "Maths",
  "Science",
  "History",
  "Geography",
  "Social Studies",
  "Hindi",
  "Computer Science",
  "Physical Education",
  "Art",
];

export default function ClassesManagementPage() {
  const params = useParams();
  const router = useRouter();
  const schoolId = params.schoolId as string;

  const [loading, setLoading] = useState(true);
  const [grades, setGrades] = useState<Grade[]>([]);
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingClassId, setEditingClassId] = useState<string | null>(null);
  const [actionLoading, setActionLoading] = useState(false);

  const [classData, setClassData] = useState({
    id: null as string | null,
    name: "",
    sectionsData: [{ name: "A", subjects: [], isNew: true }] as SectionFormData[],
  });

  const [customSubjects, setCustomSubjects] = useState<string[]>([]);
  const [newSubjectInput, setNewSubjectInput] = useState("");
  const [validationErrors, setValidationErrors] = useState<Record<string, string>>({});

  const [toasts, setToasts] = useState<Toast[]>([]);
  const [toastCounter, setToastCounter] = useState(0);

  // Delete confirmation
  const [deleteConfirm, setDeleteConfirm] = useState<{
    isOpen: boolean;
    id: string | null;
    name: string;
  }>({ isOpen: false, id: null, name: "" });

  const allSubjects = [...availableSubjects, ...customSubjects];

  const showToast = (message: string, type: "success" | "error" | "info" = "success") => {
    const id = toastCounter;
    setToastCounter((prev) => prev + 1);
    setToasts((prev) => [...prev, { id, message, type }]);
    setTimeout(() => setToasts((prev) => prev.filter((t) => t.id !== id)), 5000);
  };

  const loadGrades = async () => {
    try {
      setLoading(true);
      const res = await api.get(`/schools/${schoolId}/dashboard`);
      setGrades(res.data.grades || []);
    } catch (err) {
      showToast("Failed to load classes", "error");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (schoolId) {
      loadGrades();
    }
  }, [schoolId]);

  const addMoreSection = () => {
    const sectionLabels = ["A", "B", "C", "D", "E", "F", "G", "H"];
    const activeSectionNames = classData.sectionsData.filter((s) => !s.toDelete).map((s) => s.name);
    const firstSectionSubjects = classData.sectionsData[0]?.subjects || [];

    let nextSection = "";
    for (const label of sectionLabels) {
      if (!activeSectionNames.includes(label)) {
        nextSection = label;
        break;
      }
    }

    if (nextSection) {
      setClassData({
        ...classData,
        sectionsData: [
          ...classData.sectionsData,
          { name: nextSection, subjects: [...firstSectionSubjects], isNew: true, toDelete: false },
        ],
      });
    } else {
      setValidationErrors({ ...validationErrors, sections: "Maximum 8 sections (A-H) allowed" });
    }
  };

  const removeSection = (index: number) => {
    const section = classData.sectionsData[index];
    const activeSections = classData.sectionsData.filter((s) => !s.toDelete);

    if (activeSections.length <= 1) {
      setValidationErrors({ ...validationErrors, sections: "At least one section is required" });
      return;
    }

    if (section.isNew) {
      setClassData({
        ...classData,
        sectionsData: classData.sectionsData.filter((_, i) => i !== index),
      });
    } else {
      const updatedSections = [...classData.sectionsData];
      updatedSections[index] = { ...updatedSections[index], toDelete: true };
      setClassData({ ...classData, sectionsData: updatedSections });
    }
  };

  const toggleSubjectForSection = (sectionIndex: number, subject: string) => {
    const updatedSections = [...classData.sectionsData];
    const currentSubjects = updatedSections[sectionIndex].subjects;

    updatedSections[sectionIndex] = {
      ...updatedSections[sectionIndex],
      subjects: currentSubjects.includes(subject)
        ? currentSubjects.filter((s) => s !== subject)
        : [...currentSubjects, subject],
    };

    setClassData({ ...classData, sectionsData: updatedSections });
  };

  const addNewSubject = () => {
    const trimmedSubject = newSubjectInput.trim();
    if (trimmedSubject && !allSubjects.includes(trimmedSubject)) {
      setCustomSubjects([...customSubjects, trimmedSubject]);
      setNewSubjectInput("");
    }
  };

  const handleCreateClass = async () => {
    const errors: Record<string, string> = {};

    if (!classData.name.trim()) {
      errors.name = "Class Name is required";
    }

    const activeSections = classData.sectionsData.filter((s) => !s.toDelete);
    if (activeSections.length === 0) {
      errors.sections = "At least one section is required";
    }

    const hasAnySubject = activeSections.some((s) => s.subjects.length > 0);
    if (!hasAnySubject) {
      errors.subjects = "At least one subject must be selected";
    }

    if (Object.keys(errors).length > 0) {
      setValidationErrors(errors);
      return;
    }

    setValidationErrors({});

    try {
      setActionLoading(true);

      if (editingClassId) {
        // Update grade name
        await api.put(`/schools/${schoolId}/grades/${editingClassId}`, { name: classData.name });

        // Process sections
        for (const sectionData of classData.sectionsData) {
          if (sectionData.toDelete && sectionData.id) {
            await api.delete(`/schools/${schoolId}/grades/sections/${sectionData.id}`);
          } else if (sectionData.isNew && !sectionData.toDelete) {
            await api.post(`/schools/${schoolId}/grades/${editingClassId}/sections`, {
              name: sectionData.name,
              subjects: sectionData.subjects,
            });
          } else if (sectionData.id && !sectionData.toDelete) {
            await api.put(`/schools/${schoolId}/grades/sections/${sectionData.id}/subjects`, {
              subjects: sectionData.subjects,
            });
          }
        }

        showToast("Class updated successfully");
      } else {
        // Create new grade
        const sections = activeSections.map((s) => ({
          name: s.name,
          subjects: s.subjects,
        }));

        await api.post(`/schools/${schoolId}/grades`, {
          gradeName: classData.name,
          sections,
        });

        showToast("Class created successfully");
      }

      closeModal();
      loadGrades();
    } catch (err: any) {
      const errorMessage = err.response?.data?.message || "Operation failed";
      setValidationErrors({ general: errorMessage });
    } finally {
      setActionLoading(false);
    }
  };

  const handleEditClass = (grade: Grade) => {
    const sectionsData: SectionFormData[] = grade.sections.map((s) => ({
      id: s.id,
      name: s.name,
      subjects: s.subjects.map((sub) => sub.name),
      isNew: false,
      toDelete: false,
    }));

    setClassData({
      id: grade.id,
      name: grade.name,
      sectionsData: sectionsData.length > 0 ? sectionsData : [{ name: "A", subjects: [], isNew: true }],
    });
    setEditingClassId(grade.id);
    setValidationErrors({});
    setIsModalOpen(true);
  };

  const handleDeleteClass = async () => {
    if (!deleteConfirm.id) return;

    try {
      setActionLoading(true);
      await api.delete(`/schools/${schoolId}/grades/${deleteConfirm.id}`);
      showToast("Class deleted successfully");
      setDeleteConfirm({ isOpen: false, id: null, name: "" });
      loadGrades();
    } catch (err: any) {
      showToast(err.response?.data?.message || "Delete failed", "error");
    } finally {
      setActionLoading(false);
    }
  };

  const closeModal = () => {
    setIsModalOpen(false);
    setEditingClassId(null);
    setClassData({
      id: null,
      name: "",
      sectionsData: [{ name: "A", subjects: [], isNew: true }],
    });
    setNewSubjectInput("");
    setValidationErrors({});
  };

  if (loading) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center">
        <div className="text-center">
          <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-gray-900 mx-auto"></div>
          <p className="mt-4 text-gray-600">Loading classes...</p>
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
              onClick={() => router.push(`/superadmin/school/${schoolId}`)}
              className="inline-flex items-center gap-2 text-sm text-gray-600 hover:text-gray-900"
            >
              <ArrowLeft className="h-4 w-4" />
              Back
            </button>
            <div>
              <h1 className="text-xl font-semibold text-gray-900">Classes Management</h1>
              <p className="text-sm text-gray-500">Create and manage all classes</p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <button
              onClick={() => {
                setValidationErrors({});
                setIsModalOpen(true);
              }}
              className="inline-flex items-center gap-2 rounded-full bg-gray-900 px-5 py-2.5 text-sm font-medium text-white shadow-lg hover:bg-gray-800"
            >
              <Plus className="h-4 w-4" />
              Create Class
            </button>
            <button
              onClick={() => router.push(`/superadmin/school/${schoolId}/class-tutors`)}
              className="inline-flex items-center gap-2 rounded-full border border-gray-300 bg-white px-5 py-2.5 text-sm font-medium text-gray-900 hover:bg-gray-50"
            >
              <Settings className="h-4 w-4" />
              Class Tutor
            </button>
          </div>
        </div>
      </header>

      <div className="mx-auto max-w-5xl px-6 py-6 sm:px-8 sm:py-10">
        {/* Created Classes */}
        {grades.length > 0 ? (
          <div>
            <h2 className="mb-4 text-2xl font-semibold text-gray-900">Created Classes</h2>
            <div className="space-y-3">
              {grades.map((grade) => (
                <div key={grade.id} className="rounded-lg border border-gray-200 bg-white p-4 shadow-sm">
                  <div className="flex items-center justify-between">
                    <div className="flex-1">
                      <h4 className="text-base font-semibold text-gray-900">{grade.name}</h4>
                      <div className="mt-2 space-y-1">
                        <p className="text-sm text-gray-600">
                          <span className="font-medium">Sections:</span> {grade.sections.map((s) => s.name).join(", ")}
                        </p>
                        <p className="text-sm text-gray-600">
                          <span className="font-medium">Subjects:</span>{" "}
                          {grade.sections[0]?.subjects.map((s) => s.name).join(", ") || "None"}
                        </p>
                      </div>
                    </div>
                    <div className="flex items-center gap-2 ml-4">
                      <button
                        onClick={() => handleEditClass(grade)}
                        className="inline-flex items-center gap-1 rounded-lg border border-gray-300 px-3 py-2 text-sm font-medium text-gray-900 hover:bg-gray-50"
                      >
                        <Edit className="h-4 w-4" />
                        <span>Edit</span>
                      </button>
                      <button
                        onClick={() => setDeleteConfirm({ isOpen: true, id: grade.id, name: grade.name })}
                        className="inline-flex items-center gap-1 rounded-lg border border-red-300 px-3 py-2 text-sm font-medium text-red-600 hover:bg-red-50"
                      >
                        <Trash2 className="h-4 w-4" />
                        <span>Delete</span>
                      </button>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </div>
        ) : (
          <div className="rounded-xl border-2 border-dashed border-gray-200 bg-gray-50 p-8 text-center">
            <p className="text-sm text-gray-500">No classes created yet</p>
            <button
              onClick={() => setIsModalOpen(true)}
              className="mt-3 inline-flex items-center gap-1.5 text-sm font-medium text-gray-900 hover:text-gray-700"
            >
              <Plus className="h-4 w-4" />
              Create your first class
            </button>
          </div>
        )}

        {/* Create/Edit Class Modal */}
        {isModalOpen && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black bg-opacity-50">
            <div className="w-full max-w-lg max-h-[90vh] overflow-y-auto rounded-lg bg-white p-6 shadow-lg">
              <div className="mb-6 flex items-center justify-between">
                <h3 className="text-lg font-semibold text-gray-900">
                  {editingClassId ? "Edit Class" : "Create Class"}
                </h3>
                <button onClick={closeModal} className="text-gray-500 hover:text-gray-900">
                  <X className="h-5 w-5" />
                </button>
              </div>

              <div className="space-y-6">
                {/* Class Name */}
                <div>
                  <label className="block text-sm font-medium text-gray-900 mb-2">
                    Class Name <span className="text-red-600">*</span>
                  </label>
                  <input
                    type="text"
                    value={classData.name}
                    onChange={(e) => {
                      setClassData({ ...classData, name: e.target.value });
                      if (validationErrors.name) {
                        setValidationErrors({ ...validationErrors, name: "" });
                      }
                    }}
                    placeholder="e.g., Grade 1, Class 10"
                    className={`w-full rounded-lg border px-4 py-2 text-sm text-gray-900 placeholder-gray-500 focus:outline-none focus:ring-1 focus:ring-gray-900 ${
                      validationErrors.name ? "border-red-500" : "border-gray-300 focus:border-gray-900"
                    }`}
                  />
                  {validationErrors.name && <p className="mt-1 text-xs text-red-600">{validationErrors.name}</p>}
                </div>

                {/* Sections */}
                <div>
                  <label className="block text-sm font-medium text-gray-900 mb-3">
                    Sections & Subjects <span className="text-red-600">*</span>
                  </label>
                  {validationErrors.subjects && (
                    <div className="mb-3 rounded-lg bg-red-50 border border-red-200 p-3">
                      <p className="text-xs text-red-700">{validationErrors.subjects}</p>
                    </div>
                  )}

                  <div className="space-y-4">
                    {classData.sectionsData.map((section, index) => {
                      if (section.toDelete) return null;

                      return (
                        <div key={`${section.name}-${index}`} className="rounded-lg border border-gray-200 p-4 bg-gray-50">
                          <div className="flex items-center justify-between mb-3">
                            <div className="flex items-center gap-2">
                              <div className="flex h-8 w-8 items-center justify-center rounded-full bg-gray-900 text-sm font-semibold text-white">
                                {section.name.charAt(0).toUpperCase()}
                              </div>
                              <input
                                type="text"
                                value={section.name}
                                onChange={(e) => {
                                  const updatedSections = [...classData.sectionsData];
                                  updatedSections[index] = { ...updatedSections[index], name: e.target.value };
                                  setClassData({ ...classData, sectionsData: updatedSections });
                                }}
                                placeholder="Section name"
                                className="flex-1 rounded-lg border border-gray-300 px-3 py-2 text-sm text-gray-900 placeholder-gray-500 focus:border-gray-900 focus:outline-none focus:ring-1 focus:ring-gray-900"
                              />
                            </div>
                            {classData.sectionsData.filter((s) => !s.toDelete).length > 1 && (
                              <button
                                onClick={() => removeSection(index)}
                                className="ml-2 rounded-lg border border-red-300 px-3 py-2 text-sm font-medium text-red-600 hover:bg-red-50"
                              >
                                Remove
                              </button>
                            )}
                          </div>

                          {/* Subjects Selection */}
                          <div>
                            <p className="text-xs font-medium text-gray-600 mb-2">Select Subjects</p>
                            <div className="grid grid-cols-2 gap-2 mb-3">
                              {allSubjects.map((subject) => (
                                <div key={subject} className="flex items-center gap-2">
                                  <input
                                    type="checkbox"
                                    checked={section.subjects.includes(subject)}
                                    onChange={() => toggleSubjectForSection(index, subject)}
                                    className="h-4 w-4 rounded border-gray-300 text-gray-900 focus:ring-gray-900 cursor-pointer"
                                  />
                                  <span className="text-xs text-gray-900">{subject}</span>
                                </div>
                              ))}
                            </div>
                            <div className="flex gap-2">
                              <input
                                type="text"
                                value={newSubjectInput}
                                onChange={(e) => setNewSubjectInput(e.target.value)}
                                onKeyPress={(e) => {
                                  if (e.key === "Enter") {
                                    addNewSubject();
                                  }
                                }}
                                placeholder="Add new subject"
                                className="flex-1 rounded-lg border border-gray-300 px-3 py-2 text-xs text-gray-900 placeholder-gray-500 focus:border-gray-900 focus:outline-none focus:ring-1 focus:ring-gray-900"
                              />
                              <button
                                onClick={addNewSubject}
                                className="rounded-lg bg-gray-900 px-3 py-2 text-xs font-medium text-white hover:bg-gray-800 flex items-center gap-1"
                              >
                                <Plus className="h-3 w-3" />
                                Add
                              </button>
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>

                  <button
                    onClick={addMoreSection}
                    className="mt-3 w-full rounded-lg border border-dashed border-gray-300 px-4 py-2 text-sm font-medium text-gray-600 hover:bg-gray-50"
                  >
                    + Add More Section
                  </button>
                </div>
              </div>

              {/* Error Display */}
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
                  onClick={handleCreateClass}
                  disabled={actionLoading}
                  className="flex-1 rounded-lg bg-gray-900 px-4 py-2 text-sm font-medium text-white hover:bg-gray-800 disabled:opacity-50"
                >
                  {actionLoading ? "Saving..." : editingClassId ? "Update" : "Create"}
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

              <h3 className="text-lg font-semibold text-gray-900 text-center mb-2">Delete Class</h3>

              <p className="text-sm text-gray-600 text-center mb-6">
                Are you sure you want to delete <span className="font-semibold text-gray-900">{deleteConfirm.name}</span>?
                This will also delete all sections and subject assignments.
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
                  onClick={handleDeleteClass}
                  disabled={actionLoading}
                  className="flex-1 rounded-lg bg-red-600 px-4 py-2.5 text-sm font-medium text-white hover:bg-red-700 disabled:opacity-50"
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