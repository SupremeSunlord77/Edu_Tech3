"use client";

import { useState, useEffect } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { Plus, Edit, Trash2, X, ArrowLeft } from "lucide-react";
import { api } from "@/lib/api";

interface SectionSubject {
  id: string;
  schoolSubjectId: string; // Changed from gradeSubjectId
  name: string;
}

interface Section {
  id?: string;
  name: string;
  subjects: SectionSubject[] | string[];
}

interface Grade {
  id: string;
  name: string;
  order: number;
  availableSubjects: { id: string; name: string }[]; // School-wide subjects
  sections: Section[];
}

interface Toast {
  id: number;
  message: string;
  type: "success" | "error" | "info";
}

// Subject item with inline edit capability
interface SubjectItem {
  name: string;
  isEditing: boolean;
  editValue: string;
  isSelected: boolean;
}

export default function ClassesPage() {
  
  const router = useRouter();
  
  const searchParams = useSearchParams();
  const [schoolId, setSchoolId] = useState<string | null>(null);


  const [loading, setLoading] = useState(true);
  const [grades, setGrades] = useState<Grade[]>([]);
  const [schoolSubjects, setSchoolSubjects] = useState<{ id: string; name: string }[]>([]);
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [actionLoading, setActionLoading] = useState(false);
  const [editingGrade, setEditingGrade] = useState<Grade | null>(null);

  // Form state
  const [className, setClassName] = useState("");
  const [sections, setSections] = useState<{ id?: string; name: string }[]>([{ name: "Section 1" }]);
  const [sectionSubjects, setSectionSubjects] = useState<Record<string, SubjectItem[]>>({});
  const [newSubjectInputs, setNewSubjectInputs] = useState<Record<string, string>>({});

  // Validation
  const [validationErrors, setValidationErrors] = useState<Record<string, string>>({});

  // Toast
  const [toasts, setToasts] = useState<Toast[]>([]);
  const [toastCounter, setToastCounter] = useState(0);

  // Delete confirmation
  const [deleteConfirm, setDeleteConfirm] = useState<{
    isOpen: boolean;
    id: string | null;
    name: string;
  }>({ isOpen: false, id: null, name: "" });

  const showToast = (message: string, type: "success" | "error" | "info" = "success") => {
    const id = toastCounter;
    setToastCounter((prev) => prev + 1);
    setToasts((prev) => [...prev, { id, message, type }]);
    setTimeout(() => setToasts((prev) => prev.filter((t) => t.id !== id)), 5000);
  };

  const loadSchoolSubjects = async () => {
    try {
      const res = await api.get(`/schools/${schoolId}/subjects`);
      const subjectsData = res.data?.data || res.data || [];
      console.log('Subjects data:', subjectsData);
      setSchoolSubjects(subjectsData);
      return subjectsData;
    } catch (error) {
      console.error("Failed to load school subjects:", error);
      // Don't show toast - subjects might not exist yet for new schools
      return [];
    }
  };

  useEffect(() => {
  const resolveSchoolId = async () => {
    let currentSchoolId = searchParams?.get("schoolId");

    // Fallback to auth (School Admin case)
    if (!currentSchoolId) {
      try {
        const profileRes = await api.get("/auth/me");
        currentSchoolId = profileRes.data?.data?.schoolId;
      } catch (err) {
        console.error("Failed to resolve schoolId from auth", err);
      }
    }

    if (!currentSchoolId) {
      showToast("No school associated with your account", "error");
      setLoading(false); // 🔑 prevent infinite spinner
      return;
    }

    setSchoolId(currentSchoolId);
  };

  resolveSchoolId();
}, []);

  const loadData = async () => {
    try {
      setLoading(true);
      // Add timestamp to bust cache and force fresh data
      const timestamp = new Date().getTime();
      const res = await api.get(`/schools/${schoolId}/grades?_t=${timestamp}`);
      
      // Handle response - could be in .data or .data.data
      const gradesData = res.data?.data || res.data || [];
      console.log('Classes data:', gradesData);
      
      setGrades(gradesData);
      await loadSchoolSubjects();
    } catch (err) {
      console.error('Load classes error:', err);
      showToast("Failed to load classes", "error");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
  if (schoolId) {
    loadData();
  }
}, [schoolId]);


  const openCreateModal = async () => {
    // Show loading while we fetch subjects
    setActionLoading(true);
    
    try {
      // Ensure school subjects are loaded first
      let subjectsToUse = schoolSubjects;
      if (schoolSubjects.length === 0) {
        console.log('Loading school subjects before opening modal...');
        subjectsToUse = await loadSchoolSubjects();
        console.log('Loaded subjects:', subjectsToUse);
      }
      
      setEditingGrade(null);
      setClassName("");
      setSections([{ name: "Section 1" }]);
      
      // Initialize with all school subjects as UNCHECKED (user chooses which to assign)
      const initialSubjects = subjectsToUse.map(s => ({
        name: s.name,
        isEditing: false,
        editValue: s.name,
        isSelected: false, // ☐ UNCHECKED - user must check to assign
      }));
      
      console.log('Initial subjects for modal:', initialSubjects);
      setSectionSubjects({ "Section 1": initialSubjects });
      setNewSubjectInputs({});
      setValidationErrors({});
      setIsModalOpen(true);
    } catch (error) {
      console.error('Error opening create modal:', error);
      showToast('Failed to load subjects', 'error');
    } finally {
      setActionLoading(false);
    }
  };

  const openEditModal = async (grade: Grade) => {
    console.log('=== OPENING EDIT MODAL ===');
    console.log('Grade data:', grade);
    
    // ALWAYS load all school subjects (not grade-specific ones)
    let currentSchoolSubjects = schoolSubjects;
    if (schoolSubjects.length === 0) {
      console.log('Loading school subjects...');
      currentSchoolSubjects = await loadSchoolSubjects();
    }
    
    console.log('School subjects to show:', currentSchoolSubjects);
    
    setEditingGrade(grade);
    setClassName(grade.name);

    const sectionObjects = grade.sections.map((s) => ({
      id: s.id,
      name: s.name,
    }));
    setSections(sectionObjects);

    // Build subjects map for each section
    const subjectsMap: Record<string, SubjectItem[]> = {};
    
    grade.sections.forEach((section) => {
      // Get subjects currently assigned to this section
      const assignedSubjectNames = section.subjects.map((s) => 
        typeof s === "string" ? s : s.name
      );

      console.log(`Section "${section.name}" - Assigned subjects:`, assignedSubjectNames);

      // Show ALL school subjects, mark assigned ones as checked
      subjectsMap[section.name] = currentSchoolSubjects.map((schoolSubject) => ({
        name: schoolSubject.name,
        isEditing: false,
        editValue: schoolSubject.name,
        isSelected: assignedSubjectNames.includes(schoolSubject.name), // Checked if assigned
      }));
      
      console.log(`Section "${section.name}" - All subjects with states:`, subjectsMap[section.name]);
    });
    
    console.log('=== FINAL SUBJECTS MAP ===', subjectsMap);
    setSectionSubjects(subjectsMap);

    setNewSubjectInputs({});
    setValidationErrors({});
    setIsModalOpen(true);
  };

  const closeModal = () => {
    setIsModalOpen(false);
    setEditingGrade(null);
    setClassName("");
    setSections([{ name: "Section 1" }]);
    setSectionSubjects({});
    setNewSubjectInputs({});
    setValidationErrors({});
  };

  const addMoreSection = () => {
    const newSectionName = `Section ${sections.length + 1}`;
    setSections([...sections, { name: newSectionName }]);
    
    // Copy subjects from first section (or use all school subjects if first section is empty)
    const firstSectionSubjects = sectionSubjects[sections[0]?.name] || [];
    
    // If first section has no subjects, initialize with all school subjects
    const subjectsToUse = firstSectionSubjects.length > 0 
      ? firstSectionSubjects 
      : schoolSubjects.map(s => ({
          name: s.name,
          isEditing: false,
          editValue: s.name,
          isSelected: false,
        }));
    
    setSectionSubjects({
      ...sectionSubjects,
      [newSectionName]: subjectsToUse.map((s) => ({ ...s, isSelected: false })),
    });
  };

  const removeSection = (index: number) => {
    if (sections.length > 1) {
      const sectionToRemove = sections[index];
      const newSectionSubjects = { ...sectionSubjects };
      delete newSectionSubjects[sectionToRemove.name];
      setSections(sections.filter((_, i) => i !== index));
      setSectionSubjects(newSectionSubjects);
    }
  };

  const updateSectionName = (index: number, newName: string) => {
    const oldName = sections[index].name;
    const newSections = [...sections];
    newSections[index] = { ...newSections[index], name: newName };

    const newSubjects = { ...sectionSubjects };
    newSubjects[newName] = newSubjects[oldName] || [];
    if (oldName !== newName) {
      delete newSubjects[oldName];
    }

    setSections(newSections);
    setSectionSubjects(newSubjects);
  };

  const toggleSubjectSelection = (sectionName: string, subjectIndex: number) => {
    const subjects = sectionSubjects[sectionName] || [];
    const updatedSubjects = [...subjects];
    updatedSubjects[subjectIndex] = {
      ...updatedSubjects[subjectIndex],
      isSelected: !updatedSubjects[subjectIndex].isSelected,
    };
    setSectionSubjects({ ...sectionSubjects, [sectionName]: updatedSubjects });
  };

  const startEditingSubject = (sectionName: string, subjectIndex: number) => {
    const subjects = sectionSubjects[sectionName] || [];
    const updatedSubjects = subjects.map((s, i) => ({
      ...s,
      isEditing: i === subjectIndex,
      editValue: s.name,
    }));
    setSectionSubjects({ ...sectionSubjects, [sectionName]: updatedSubjects });
  };

  const saveSubjectEdit = async (sectionName: string, subjectIndex: number) => {
    const subjects = sectionSubjects[sectionName] || [];
    const updatedSubjects = [...subjects];
    const newName = updatedSubjects[subjectIndex].editValue.trim();
    const oldName = updatedSubjects[subjectIndex].name;
    
    if (newName && newName !== oldName) {
      try {
        // Find the subject ID
        const subjectToUpdate = schoolSubjects.find(s => s.name === oldName);
        if (subjectToUpdate) {
          // Update in backend
          await api.put(`/schools/${schoolId}/subjects/${subjectToUpdate.id}`, { name: newName });
          
          // Update local school subjects state
          setSchoolSubjects(prev => prev.map(s => 
            s.id === subjectToUpdate.id ? { ...s, name: newName } : s
          ));
          
          // Update all sections with this subject
          const newSectionSubjects = { ...sectionSubjects };
          Object.keys(newSectionSubjects).forEach(secName => {
            newSectionSubjects[secName] = newSectionSubjects[secName].map(s => 
              s.name === oldName ? { ...s, name: newName, editValue: newName, isEditing: false } : s
            );
          });
          setSectionSubjects(newSectionSubjects);
          
          showToast("Subject updated successfully");
        }
      } catch (err: any) {
        showToast(err.response?.data?.message || "Failed to update subject", "error");
      }
    } else {
      updatedSubjects[subjectIndex] = {
        ...updatedSubjects[subjectIndex],
        isEditing: false,
      };
      setSectionSubjects({ ...sectionSubjects, [sectionName]: updatedSubjects });
    }
  };

  const cancelSubjectEdit = (sectionName: string, subjectIndex: number) => {
    const subjects = sectionSubjects[sectionName] || [];
    const updatedSubjects = [...subjects];
    updatedSubjects[subjectIndex] = {
      ...updatedSubjects[subjectIndex],
      isEditing: false,
      editValue: updatedSubjects[subjectIndex].name,
    };
    setSectionSubjects({ ...sectionSubjects, [sectionName]: updatedSubjects });
  };

  const updateSubjectEditValue = (sectionName: string, subjectIndex: number, value: string) => {
    const subjects = sectionSubjects[sectionName] || [];
    const updatedSubjects = [...subjects];
    updatedSubjects[subjectIndex] = {
      ...updatedSubjects[subjectIndex],
      editValue: value,
    };
    setSectionSubjects({ ...sectionSubjects, [sectionName]: updatedSubjects });
  };

  const removeSubjectFromSection = (sectionName: string, subjectIndex: number) => {
    const subjects = sectionSubjects[sectionName] || [];
    setSectionSubjects({
      ...sectionSubjects,
      [sectionName]: subjects.filter((_, i) => i !== subjectIndex),
    });
  };

  const addNewSubjectToSection = async (sectionName: string) => {
    const newSubject = newSubjectInputs[sectionName]?.trim();
    if (!newSubject) return;

    const subjects = sectionSubjects[sectionName] || [];
    const existsInSection = subjects.some((s) => s.name.toLowerCase() === newSubject.toLowerCase());
    if (existsInSection) {
      showToast("Subject already exists", "info");
      return;
    }

    try {
      // Check if subject exists in school subjects
      const existingSchoolSubject = schoolSubjects.find(
        s => s.name.toLowerCase() === newSubject.toLowerCase()
      );

      let subjectId = existingSchoolSubject?.id;

      if (!existingSchoolSubject) {
        // Create new school-wide subject
        const response = await api.post(`/schools/${schoolId}/subjects`, { name: newSubject });
        subjectId = response.data.id;
        
        // Update local school subjects state immediately
        setSchoolSubjects(prev => [...prev, { id: subjectId!, name: newSubject }]);
        showToast(`"${newSubject}" added to school subjects`, "success");
      } else {
        showToast(`"${newSubject}" already exists in school subjects`, "info");
      }

      // Add to all sections as UNCHECKED (user must check to assign)
      const newSectionSubjects = { ...sectionSubjects };
      Object.keys(newSectionSubjects).forEach(secName => {
        const alreadyExists = newSectionSubjects[secName].some(
          s => s.name.toLowerCase() === newSubject.toLowerCase()
        );
        if (!alreadyExists) {
          newSectionSubjects[secName] = [
            ...newSectionSubjects[secName],
            { 
              name: newSubject, 
              isEditing: false, 
              editValue: newSubject, 
              isSelected: false // ☐ UNCHECKED - user must check to assign to section
            },
          ];
        }
      });
      
      setSectionSubjects(newSectionSubjects);
      setNewSubjectInputs({ ...newSubjectInputs, [sectionName]: "" });
    } catch (err: any) {
      showToast(err.response?.data?.message || "Failed to add subject", "error");
    }
  };

  const handleSubmit = async () => {
    const errors: Record<string, string> = {};

    if (!className.trim()) {
      errors.name = "Class Name is required";
    }

    const hasEmptySection = sections.some((s) => !s.name.trim());
    if (hasEmptySection) {
      errors.sections = "All section names must be filled";
    }

    // Check if at least one subject is selected in any section
    const hasAnySubject = Object.values(sectionSubjects).some(
      (subjects) => subjects.some((s) => s.isSelected)
    );
    if (!hasAnySubject) {
      errors.subjects = "At least one subject must be selected";
    }

    if (Object.keys(errors).length > 0) {
      setValidationErrors(errors);
      return;
    }

    // Collect all unique subjects across sections for master list
    const allSubjects = new Set<string>();
    Object.values(sectionSubjects).forEach((subjects) => {
      subjects.filter((s) => s.isSelected).forEach((s) => allSubjects.add(s.name));
    });

    try {
      setActionLoading(true);

      const payload = {
        gradeName: className,
        subjects: Array.from(allSubjects),
        sections: sections.map((section) => ({
          ...(section.id && { id: section.id }),
          name: section.name,
          subjects: (sectionSubjects[section.name] || [])
            .filter((s) => s.isSelected)
            .map((s) => s.name),
        })),
      };

      console.log('=== SUBMITTING GRADE ===');
      console.log('Edit mode:', !!editingGrade);
      console.log('Payload:', JSON.stringify(payload, null, 2));

      if (editingGrade) {
        console.log('Updating grade:', editingGrade.id);
        const response = await api.put(`/schools/${schoolId}/grades/${editingGrade.id}?schoolId=${schoolId}`, payload);
        console.log('Update response:', response.data);
        showToast("Class updated successfully");
      } else {
        console.log('Creating new grade');
        const response = await api.post(`/schools/${schoolId}/grades`, payload);
        console.log('Create response:', response.data);
        showToast("Class created successfully");
      }

      closeModal();
      loadData();
    } catch (err: any) {
      console.error('Submit error:', err);
      console.error('Error response:', err.response?.data);
      showToast(err.response?.data?.message || "Failed to save class", "error");
    } finally {
      setActionLoading(false);
    }
  };

  const handleDelete = async () => {
    if (!deleteConfirm.id) return;

    try {
      setActionLoading(true);
      // Add ?force=true to delete even if grade has sections
      await api.delete(`/schools/${schoolId}/grades/${deleteConfirm.id}?schoolId=${schoolId}&force=true`);
      showToast("Class deleted successfully");
      setDeleteConfirm({ isOpen: false, id: null, name: "" });
      loadData();
    } catch (err: any) {
      showToast(err.response?.data?.message || "Failed to delete class", "error");
    } finally {
      setActionLoading(false);
    }
  };

  const getSectionNames = (grade: Grade) => {
    return grade.sections.map((s) => s.name).join(" , ");
  };

  const getSectionSubjectNames = (section: Section) => {
    return section.subjects
      .map((s) => (typeof s === "string" ? s : s.name))
      .join(", ");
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
                onClick={() => router.push(`/schooladmin/dashboard`)}
                className="flex items-center justify-center h-10 w-10 rounded-xl bg-gray-800 hover:bg-gray-700 transition-colors"
              >
                <ArrowLeft className="h-5 w-5" />
              </button>
              <div>
                <h1 className="text-lg font-bold">Classes Management</h1>
                <p className="text-sm text-gray-400">Create and manage all school classes</p>
              </div>
            </div>

            {/* Right: Create Button */}
            <button
              onClick={openCreateModal}
              disabled={actionLoading}
              className="inline-flex items-center gap-2 rounded-lg bg-gray-800 hover:bg-gray-700 px-4 py-2.5 text-sm font-medium text-white border border-gray-700 transition-colors"
            >
              <Plus className="h-4 w-4" />
              {actionLoading ? 'Loading...' : 'Create Class'}
            </button>
          </div>
        </div>
      </header>

      {/* Main Content */}
      <div className="mx-auto max-w-5xl px-6 py-8 sm:px-8">
        {grades.length > 0 ? (
          <div>
            <h2 className="text-xl font-bold text-gray-900 mb-6">Created Classes</h2>

            {/* Class Cards */}
            <div className="space-y-4">
              {grades.map((grade) => (
                <div
                  key={grade.id}
                  className="bg-white rounded-xl border border-gray-200 p-5 shadow-sm"
                >
                  <div className="flex items-start justify-between">
                    {/* Grade Info */}
                    <div className="flex-1">
                      <h3 className="text-lg font-semibold text-gray-900 mb-1">{grade.name}</h3>
                      <p className="text-sm text-gray-600 mb-4">
                        <span className="text-gray-500">Sections:</span> {getSectionNames(grade)}
                      </p>

                      {/* Section Cards */}
                      <div className="flex flex-wrap gap-3">
                        {grade.sections.map((section) => (
                          <div
                            key={section.id || section.name}
                            className="bg-gray-50 rounded-lg px-4 py-3 border border-gray-200"
                          >
                            <p className="text-sm font-medium text-gray-900 mb-1">
                              Section {section.name}:
                            </p>
                            <p className="text-xs text-gray-600">
                              {getSectionSubjectNames(section) || "No subjects"}
                            </p>
                          </div>
                        ))}
                      </div>
                    </div>

                    {/* Action Buttons */}
                    <div className="flex items-center gap-2 ml-4">
                      <button
                        onClick={() => openEditModal(grade)}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-gray-300 bg-white px-4 py-2 text-sm font-medium text-gray-700 hover:bg-gray-50 transition-colors"
                      >
                        <Edit className="h-4 w-4" />
                        Edit
                      </button>
                      <button
                        onClick={() =>
                          setDeleteConfirm({ isOpen: true, id: grade.id, name: grade.name })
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
              <Plus className="h-6 w-6 text-gray-400" />
            </div>
            <h3 className="text-lg font-semibold text-gray-900 mb-2">No Classes Yet</h3>
            <p className="text-gray-500 mb-4">Start by creating your first class</p>
            <button
              onClick={openCreateModal}
              disabled={actionLoading}
              className="inline-flex items-center gap-2 rounded-full bg-gray-900 px-5 py-2.5 text-sm font-medium text-white shadow-lg hover:bg-gray-800 disabled:opacity-50 disabled:cursor-not-allowed"
            >
              <Plus className="h-4 w-4" />
              {actionLoading ? 'Loading...' : 'Create First Class'}
            </button>
          </div>
        )}
      </div>

      {/* Delete Confirmation Modal */}
      {deleteConfirm.isOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/30 backdrop-blur-sm">
          <div className="w-full max-w-sm rounded-xl bg-white p-6 shadow-lg">
            <h3 className="text-lg font-semibold text-gray-900 mb-2">Delete Class</h3>
            <p className="text-sm text-gray-600 mb-6">
              Are you sure you want to delete <strong>{deleteConfirm.name}</strong>? This will
              remove all sections and subject assignments.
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
                onClick={handleDelete}
                disabled={actionLoading}
                className="flex-1 rounded-lg bg-red-600 px-4 py-2.5 text-sm font-medium text-white hover:bg-red-700 disabled:opacity-50"
              >
                {actionLoading ? "Deleting..." : "Delete"}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Create/Edit Class Modal */}
      {isModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/30 backdrop-blur-sm">
          <div className="w-full max-w-xl max-h-[90vh] overflow-y-auto rounded-xl bg-white p-6 shadow-lg">
            {/* Modal Header */}
            <div className="mb-6 flex items-center justify-between">
              <h3 className="text-lg font-semibold text-gray-900">
                {editingGrade ? "Edit Class" : "Create Class"}
              </h3>
              <button onClick={closeModal} className="text-gray-400 hover:text-gray-600">
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="space-y-6">
              {/* Class Name */}
              <div>
                <label className="block text-sm font-medium text-gray-900 mb-2">
                  Class Name <span className="text-red-600">*</span>
                </label>
                {validationErrors.name && (
                  <p className="text-xs text-red-600 mb-2">{validationErrors.name}</p>
                )}
                <input
                  type="text"
                  value={className}
                  onChange={(e) => setClassName(e.target.value)}
                  placeholder="Grade1"
                  className="w-full rounded-lg border border-gray-300 px-4 py-3 text-sm text-gray-900 placeholder-gray-400 focus:border-gray-900 focus:outline-none focus:ring-1 focus:ring-gray-900"
                />
              </div>

              {/* Sections & Subjects */}
              <div>
                <label className="block text-sm font-medium text-gray-900 mb-3">
                  Sections & Subjects <span className="text-red-600">*</span>
                </label>
                {validationErrors.sections && (
                  <p className="text-xs text-red-600 mb-2">{validationErrors.sections}</p>
                )}
                {validationErrors.subjects && (
                  <p className="text-xs text-red-600 mb-2">{validationErrors.subjects}</p>
                )}

                <div className="space-y-4">
                  {sections.map((section, index) => (
                    <div
                      key={section.id || index}
                      className="rounded-xl border border-gray-200 p-4 bg-white"
                    >
                      {/* Section Header */}
                      <div className="flex items-center gap-3 mb-4">
                        <div className="flex h-9 w-9 items-center justify-center rounded-full bg-gray-900 text-sm font-semibold text-white">
                          {section.name.charAt(0).toUpperCase()}
                        </div>
                        <input
                          type="text"
                          value={section.name}
                          onChange={(e) => updateSectionName(index, e.target.value)}
                          placeholder="Section name"
                          className="flex-1 rounded-lg border border-gray-300 px-3 py-2 text-sm text-gray-900 placeholder-gray-400 focus:border-gray-900 focus:outline-none focus:ring-1 focus:ring-gray-900"
                        />
                        {sections.length > 1 && (
                          <button
                            onClick={() => removeSection(index)}
                            className="rounded-lg border border-red-200 px-4 py-2 text-sm font-medium text-red-600 hover:bg-red-50"
                          >
                            Remove
                          </button>
                        )}
                      </div>

                      {/* Subjects Selection */}
                      <div>
                        <p className="text-xs font-medium text-gray-600 mb-3">
                          Select Subjects <span className="text-red-600">*</span>
                        </p>

                        {/* Show message if no subjects exist yet */}
                        {(sectionSubjects[section.name] || []).length === 0 && (
                          <div className="mb-3 rounded-lg bg-blue-50 border border-blue-200 p-3">
                            <p className="text-xs text-blue-800">
                              💡 No subjects yet. Add your first subject below to get started!
                            </p>
                          </div>
                        )}

                        {/* Subject List with Checkboxes */}
                        <div className="flex flex-wrap items-center gap-3 mb-3">
                          {(sectionSubjects[section.name] || []).map((subject, subjectIndex) => (
                            <div key={subjectIndex} className="flex items-center gap-2">
                              {subject.isEditing ? (
                                <div className="flex items-center gap-1">
                                  <input
                                    type="checkbox"
                                    checked={subject.isSelected}
                                    onChange={() => toggleSubjectSelection(section.name, subjectIndex)}
                                    className="h-4 w-4 rounded border-gray-300 text-gray-900 focus:ring-gray-900"
                                  />
                                  <input
                                    type="text"
                                    value={subject.editValue}
                                    onChange={(e) =>
                                      updateSubjectEditValue(section.name, subjectIndex, e.target.value)
                                    }
                                    className="w-24 rounded border border-gray-300 px-2 py-1 text-sm"
                                    autoFocus
                                  />
                                  <button
                                    onClick={() => saveSubjectEdit(section.name, subjectIndex)}
                                    className="rounded border border-gray-300 px-2 py-1 text-xs font-medium text-gray-700 hover:bg-gray-50"
                                  >
                                    Save
                                  </button>
                                  <button
                                    onClick={() => cancelSubjectEdit(section.name, subjectIndex)}
                                    className="rounded border border-gray-300 px-2 py-1 text-xs font-medium text-gray-700 hover:bg-gray-50"
                                  >
                                    Cancel
                                  </button>
                                </div>
                              ) : (
                                <div className="flex items-center gap-2">
                                  <input
                                    type="checkbox"
                                    checked={subject.isSelected}
                                    onChange={() => toggleSubjectSelection(section.name, subjectIndex)}
                                    className="h-4 w-4 rounded border-gray-300 text-gray-900 focus:ring-gray-900"
                                  />
                                  <span
                                    className="text-sm text-gray-700 cursor-pointer hover:text-gray-900"
                                    onClick={() => startEditingSubject(section.name, subjectIndex)}
                                  >
                                    {subject.name}
                                  </span>
                                  <button
                                    onClick={() => removeSubjectFromSection(section.name, subjectIndex)}
                                    className="rounded border border-red-200 px-2 py-0.5 text-xs font-medium text-red-600 hover:bg-red-50"
                                  >
                                    Remove
                                  </button>
                                </div>
                              )}
                            </div>
                          ))}
                        </div>

                        {/* Add New Subject */}
                        <div className="flex gap-2">
                          <input
                            type="text"
                            value={newSubjectInputs[section.name] || ""}
                            onChange={(e) =>
                              setNewSubjectInputs({
                                ...newSubjectInputs,
                                [section.name]: e.target.value,
                              })
                            }
                            onKeyDown={(e) => {
                              if (e.key === "Enter") {
                                e.preventDefault();
                                addNewSubjectToSection(section.name);
                              }
                            }}
                            placeholder="Add new subject"
                            className="flex-1 rounded-lg border border-gray-300 px-3 py-2 text-sm text-gray-900 placeholder-gray-400 focus:border-gray-900 focus:outline-none focus:ring-1 focus:ring-gray-900"
                          />
                          <button
                            onClick={() => addNewSubjectToSection(section.name)}
                            className="rounded-lg bg-gray-900 px-4 py-2 text-sm font-medium text-white hover:bg-gray-800 flex items-center gap-1"
                          >
                            <Plus className="h-4 w-4" />
                            Add
                          </button>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>

                {/* Add More Section Button */}
                <button
                  onClick={addMoreSection}
                  className="mt-4 w-full rounded-lg border-2 border-dashed border-gray-300 px-4 py-3 text-sm font-medium text-gray-600 hover:bg-gray-50 hover:border-gray-400 transition-colors"
                >
                  + Add More Section
                </button>
              </div>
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
                onClick={handleSubmit}
                disabled={actionLoading}
                className="flex-1 rounded-lg bg-gray-900 px-4 py-3 text-sm font-medium text-white hover:bg-gray-800 disabled:opacity-50"
              >
                {actionLoading ? "Saving..." : editingGrade ? "Update" : "Create"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}