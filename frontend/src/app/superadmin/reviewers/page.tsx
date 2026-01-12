"use client";

import {
  Plus,
  Edit2,
  Trash2,
  X,
  ChevronDown,
  ChevronUp,
  Eye,
  EyeOff,
  Loader2,
} from "lucide-react";
import { useState, useEffect } from "react";
import { useRouter } from "next/navigation";
import { api } from "@/lib/api";

interface SectionAssignment {
  sectionId: string;
  sectionName: string;
  subjects: string[];
}

interface GradeAssignment {
  gradeId: string;
  gradeName: string;
  sections: SectionAssignment[];
}

interface SchoolAssignment {
  schoolId: string;
  schoolName: string;
  grades: GradeAssignment[];
}

interface Reviewer {
  id: string;
  name: string;
  email: string;
  phone: string;
  password: string;
  specializations: string[];
  assignments: SchoolAssignment[];
  status: "active" | "inactive";
}

interface School {
  id: string;
  name: string;
}

interface Grade {
  id: string;
  name: string;
  sections: Section[];
}

interface Section {
  id: string;
  name: string;
  subjects: SectionSubject[];
}

interface SectionSubject {
  id: string;
  name: string;
}

const availableSubjects = [
  "English",
  "Maths",
  "Science",
  "History",
  "Geography",
  "Computer Science",
  "Physical Education",
  "Art",
  "Music",
];

export default function ReviewerPage() {
  const router = useRouter();
  const [reviewers, setReviewers] = useState<Reviewer[]>([]);
  const [schools, setSchools] = useState<School[]>([]);
  const [allGrades, setAllGrades] = useState<Record<string, Grade[]>>({});
  
  const [searchQuery, setSearchQuery] = useState("");
  const [showModal, setShowModal] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [showPassword, setShowPassword] = useState(false);
  const [expandedGrades, setExpandedGrades] = useState<Record<string, boolean>>({});
  const [loading, setLoading] = useState(true);
  const [actionLoading, setActionLoading] = useState(false);

  const [formData, setFormData] = useState({
    name: "",
    email: "",
    phone: "",
    password: "",
    specializations: [] as string[],
    assignments: [] as SchoolAssignment[],
  });

  // Load initial data
  useEffect(() => {
    loadReviewers();
    loadSchools();
  }, []);

  const loadReviewers = async () => {
    try {
      setLoading(true);
      const res = await api.get("/reviewers");
      setReviewers(res.data);
    } catch (error) {
      console.error("Failed to load reviewers:", error);
    } finally {
      setLoading(false);
    }
  };

  const loadSchools = async () => {
    try {
      const res = await api.get("/superadmin/schools");
      setSchools(res.data);
    } catch (error) {
      console.error("Failed to load schools:", error);
    }
  };

  const loadGradesForSchool = async (schoolId: string) => {
    if (allGrades[schoolId]) return; // Already loaded
    
    try {
      const res = await api.get(`/schools/${schoolId}/grades`);
      setAllGrades(prev => ({ ...prev, [schoolId]: res.data }));
    } catch (error) {
      console.error("Failed to load grades:", error);
    }
  };

  const filteredReviewers = reviewers.filter(
    (reviewer) =>
      reviewer.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
      reviewer.specializations.some((spec) =>
        spec.toLowerCase().includes(searchQuery.toLowerCase()),
      ),
  );

  const handleOpenModal = (reviewer?: Reviewer) => {
    if (reviewer) {
      setEditingId(reviewer.id);
      setFormData({
        name: reviewer.name,
        email: reviewer.email,
        phone: reviewer.phone,
        password: reviewer.password,
        specializations: [...reviewer.specializations],
        assignments: JSON.parse(JSON.stringify(reviewer.assignments)),
      });
      
      // Load grades for existing assignments
      reviewer.assignments.forEach(async (assignment) => {
        await loadGradesForSchool(assignment.schoolId);
      });
    } else {
      setEditingId(null);
      setFormData({
        name: "",
        email: "",
        phone: "",
        password: "",
        specializations: [],
        assignments: [],
      });
    }
    setShowModal(true);
    setExpandedGrades({});
  };

  const handleCloseModal = () => {
    setShowModal(false);
    setEditingId(null);
    setShowPassword(false);
    setFormData({
      name: "",
      email: "",
      phone: "",
      password: "",
      specializations: [],
      assignments: [],
    });
    setExpandedGrades({});
  };

  const handleAddSchoolAssignment = () => {
    const newAssignment: SchoolAssignment = {
      schoolId: "",
      schoolName: "",
      grades: [],
    };
    setFormData({
      ...formData,
      assignments: [...formData.assignments, newAssignment],
    });
  };

  const handleRemoveSchoolAssignment = (index: number) => {
    setFormData({
      ...formData,
      assignments: formData.assignments.filter((_, i) => i !== index),
    });
  };

  const handleSchoolChange = async (index: number, schoolId: string) => {
    const school = schools.find((s) => s.id === schoolId);
    const updatedAssignments = [...formData.assignments];
    updatedAssignments[index] = {
      ...updatedAssignments[index],
      schoolId,
      schoolName: school?.name || "",
      grades: [],
    };
    setFormData({ ...formData, assignments: updatedAssignments });
    
    // Load grades for this school
    if (schoolId) {
      await loadGradesForSchool(schoolId);
    }
  };

  const handleGradeToggle = (assignmentIndex: number, gradeId: string) => {
    const updatedAssignments = [...formData.assignments];
    const assignment = updatedAssignments[assignmentIndex];
    const existingGrade = assignment.grades.find((g) => g.gradeId === gradeId);

    if (existingGrade) {
      // Remove grade
      assignment.grades = assignment.grades.filter((g) => g.gradeId !== gradeId);
    } else {
      // Add grade
      const grades = allGrades[assignment.schoolId] || [];
      const grade = grades.find((g) => g.id === gradeId);
      assignment.grades.push({
        gradeId,
        gradeName: grade?.name || "",
        sections: [],
      });
    }
    setFormData({ ...formData, assignments: updatedAssignments });
  };

  const handleSectionToggle = (
    assignmentIndex: number,
    gradeIndex: number,
    sectionId: string,
  ) => {
    const updatedAssignments = [...formData.assignments];
    const assignment = updatedAssignments[assignmentIndex];
    const grade = assignment.grades[gradeIndex];
    const existingSection = grade.sections.find((s) => s.sectionId === sectionId);

    if (existingSection) {
      // Remove section
      grade.sections = grade.sections.filter((s) => s.sectionId !== sectionId);
    } else {
      // Add section
      const grades = allGrades[assignment.schoolId] || [];
      const gradeData = grades.find((g) => g.id === grade.gradeId);
      const section = gradeData?.sections.find((s) => s.id === sectionId);
      
      grade.sections.push({
        sectionId,
        sectionName: section?.name || "",
        subjects: [],
      });
    }
    setFormData({ ...formData, assignments: updatedAssignments });
  };

  const handleSubjectToggle = (
    assignmentIndex: number,
    gradeIndex: number,
    sectionIndex: number,
    subject: string,
  ) => {
    const updatedAssignments = [...formData.assignments];
    const section = updatedAssignments[assignmentIndex].grades[gradeIndex].sections[sectionIndex];

    if (section.subjects.includes(subject)) {
      section.subjects = section.subjects.filter((s) => s !== subject);
    } else {
      section.subjects.push(subject);
    }
    setFormData({ ...formData, assignments: updatedAssignments });
  };

  const handleSaveReviewer = async () => {
    // Validation
    if (!formData.name || !formData.email || !formData.phone || !formData.password) {
      alert("Please fill all basic information fields");
      return;
    }

    if (formData.specializations.length === 0) {
      alert("Please select at least one specialization");
      return;
    }

    if (formData.assignments.length === 0) {
      alert("Please add at least one school assignment");
      return;
    }

    // Check if all assignments have proper data
    const hasInvalidAssignment = formData.assignments.some(
      (a) =>
        !a.schoolId ||
        a.grades.length === 0 ||
        a.grades.some(
          (g) =>
            g.sections.length === 0 ||
            !g.sections.some((s) => s.subjects.length > 0),
        ),
    );

    if (hasInvalidAssignment) {
      alert("Please ensure all school assignments have grades, sections, and subjects selected");
      return;
    }

    try {
      setActionLoading(true);
      if (editingId) {
        await api.put(`/reviewers/${editingId}`, formData);
        alert("Reviewer updated successfully!");
      } else {
        await api.post("/reviewers", formData);
        alert("Reviewer created successfully!");
      }
      handleCloseModal();
      await loadReviewers();
    } catch (error: any) {
      console.error("Save reviewer error:", error);
      alert(error.response?.data?.message || "Failed to save reviewer");
    } finally {
      setActionLoading(false);
    }
  };

  const handleDeleteReviewer = async (id: string) => {
    if (!confirm("Are you sure you want to delete this reviewer?")) return;

    try {
      setActionLoading(true);
      await api.delete(`/reviewers/${id}`);
      alert("Reviewer deleted successfully!");
      await loadReviewers();
    } catch (error: any) {
      console.error("Delete reviewer error:", error);
      alert(error.response?.data?.message || "Failed to delete reviewer");
    } finally {
      setActionLoading(false);
    }
  };

  const toggleGradeExpanded = (key: string) => {
    setExpandedGrades({
      ...expandedGrades,
      [key]: !expandedGrades[key],
    });
  };

  if (loading) {
    return (
      <div className="min-h-screen bg-gray-50 flex items-center justify-center">
        <Loader2 className="h-8 w-8 animate-spin text-gray-600" />
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-gray-50">
      {/* Header */}
      <header className="bg-black text-white px-6 py-4 flex justify-between items-center">
        <div className="flex items-center gap-4">
          <button
            onClick={() => router.push("/superadmin/dashboard")}
            className="text-gray-300 hover:text-white"
          >
            ← Back
          </button>
          <div>
            <h1 className="text-xl font-semibold">Link Reviewer</h1>
            <p className="text-sm text-gray-400">
              Manage subject specialists and their school assignments
            </p>
          </div>
        </div>
      </header>

      {/* Main Content */}
      <div className="mx-auto max-w-6xl px-6 py-8 sm:px-8 sm:py-10">
        {/* Search and Actions Bar */}
        <div className="mb-8 flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex-1">
            <div className="relative">
              <svg
                className="absolute left-3 top-1/2 h-5 w-5 -translate-y-1/2 text-gray-400"
                fill="none"
                stroke="currentColor"
                viewBox="0 0 24 24"
              >
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  strokeWidth={2}
                  d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z"
                />
              </svg>
              <input
                type="text"
                placeholder="Search reviewers by name or subject..."
                className="w-full rounded-lg border border-gray-300 bg-white py-2.5 pl-10 pr-4 text-sm text-gray-900 placeholder-gray-500 focus:border-gray-400 focus:outline-none focus:ring-1 focus:ring-gray-400"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
              />
            </div>
          </div>

          <button
            onClick={() => handleOpenModal()}
            className="inline-flex items-center gap-2 rounded-lg bg-gray-900 px-4 py-2.5 text-sm font-semibold text-white hover:bg-gray-800 transition-colors"
          >
            <Plus className="h-4 w-4" />
            Create Reviewer
          </button>
        </div>

        {/* Reviewers Grid */}
        <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
          {filteredReviewers.map((reviewer) => (
            <div
              key={reviewer.id}
              className="rounded-xl border border-gray-200 bg-white p-6 shadow-sm hover:shadow-md transition-shadow"
            >
              <div className="mb-4 flex items-start justify-between">
                <div className="flex-1">
                  <h3 className="text-lg font-semibold text-gray-900">
                    {reviewer.name}
                  </h3>
                  <p className="text-sm text-gray-600 mt-1">{reviewer.email}</p>
                  <p className="text-sm text-gray-600">{reviewer.phone}</p>
                  <div className="mt-2 flex flex-wrap gap-1">
                    {reviewer.specializations.map((spec) => (
                      <span
                        key={spec}
                        className="inline-flex items-center rounded-full bg-amber-100 px-2 py-0.5 text-xs text-amber-700 font-medium"
                      >
                        {spec}
                      </span>
                    ))}
                  </div>
                </div>
                <div className="flex items-center gap-1">
                  <button
                    onClick={() => handleOpenModal(reviewer)}
                    className="p-1.5 rounded-lg text-gray-400 hover:bg-gray-100 hover:text-gray-600 transition-colors"
                  >
                    <Edit2 className="h-4 w-4" />
                  </button>
                  <button
                    onClick={() => handleDeleteReviewer(reviewer.id)}
                    className="p-1.5 rounded-lg text-gray-400 hover:bg-red-50 hover:text-red-600 transition-colors"
                    disabled={actionLoading}
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              </div>

              <div className="space-y-3 border-t border-gray-200 pt-4">
                {reviewer.assignments.map((assignment, idx) => (
                  <div key={idx} className="text-sm">
                    <p className="font-medium text-gray-900">
                      {assignment.schoolName}
                    </p>
                    <div className="mt-2 space-y-1">
                      {assignment.grades.map((grade) => (
                        <div
                          key={grade.gradeId}
                          className="flex flex-wrap gap-1"
                        >
                          <span className="inline-flex items-center rounded-full bg-purple-100 px-2 py-0.5 text-xs text-purple-700 font-medium">
                            {grade.gradeName}
                          </span>
                          {grade.sections.map((section) => (
                            <span
                              key={section.sectionId}
                              className="inline-flex items-center rounded-full bg-blue-100 px-2 py-0.5 text-xs text-blue-700"
                            >
                              {section.sectionName}
                            </span>
                          ))}
                        </div>
                      ))}
                    </div>
                  </div>
                ))}
              </div>

              <div className="mt-4 flex items-center gap-2">
                <span
                  className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-medium ${
                    reviewer.status === "active"
                      ? "bg-emerald-100 text-emerald-700"
                      : "bg-gray-100 text-gray-700"
                  }`}
                >
                  <span
                    className={`inline-block h-2 w-2 rounded-full ${
                      reviewer.status === "active"
                        ? "bg-emerald-500"
                        : "bg-gray-400"
                    }`}
                  ></span>
                  {reviewer.status === "active" ? "Active" : "Inactive"}
                </span>
              </div>
            </div>
          ))}
        </div>

        {filteredReviewers.length === 0 && (
          <div className="flex flex-col items-center justify-center rounded-lg border-2 border-dashed border-gray-300 py-12">
            <svg
              className="mb-4 h-12 w-12 text-gray-400"
              fill="none"
              stroke="currentColor"
              viewBox="0 0 24 24"
            >
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeWidth={1.5}
                d="M12 6v6m0 0v6m0-6h6m-6 0H6"
              />
            </svg>
            <p className="mb-2 text-lg font-medium text-gray-900">
              {searchQuery ? "No reviewers found" : "No reviewers yet"}
            </p>
            <p className="text-sm text-gray-500">
              {searchQuery
                ? "Try adjusting your search criteria"
                : "Create your first reviewer to get started"}
            </p>
          </div>
        )}
      </div>

      {/* Modal */}
      {showModal && (
        <ReviewerModal
          formData={formData}
          setFormData={setFormData}
          editingId={editingId}
          showPassword={showPassword}
          setShowPassword={setShowPassword}
          expandedGrades={expandedGrades}
          schools={schools}
          allGrades={allGrades}
          availableSubjects={availableSubjects}
          handleSchoolChange={handleSchoolChange}
          handleGradeToggle={handleGradeToggle}
          handleSectionToggle={handleSectionToggle}
          handleSubjectToggle={handleSubjectToggle}
          handleAddSchoolAssignment={handleAddSchoolAssignment}
          handleRemoveSchoolAssignment={handleRemoveSchoolAssignment}
          toggleGradeExpanded={toggleGradeExpanded}
          handleCloseModal={handleCloseModal}
          handleSaveReviewer={handleSaveReviewer}
          actionLoading={actionLoading}
        />
      )}
    </div>
  );
}

// Modal Component
function ReviewerModal({
  formData,
  setFormData,
  editingId,
  showPassword,
  setShowPassword,
  expandedGrades,
  schools,
  allGrades,
  availableSubjects,
  handleSchoolChange,
  handleGradeToggle,
  handleSectionToggle,
  handleSubjectToggle,
  handleAddSchoolAssignment,
  handleRemoveSchoolAssignment,
  toggleGradeExpanded,
  handleCloseModal,
  handleSaveReviewer,
  actionLoading,
}: any) {
  return (
    <div className="fixed inset-0 z-50 bg-black/50 flex flex-col">
      <div className="w-full h-full bg-white shadow-xl overflow-y-auto flex flex-col">
        {/* Modal Header */}
        <div className="sticky top-0 bg-white border-b border-gray-200 px-6 py-4 flex items-center justify-between z-10">
          <h2 className="text-xl font-bold text-gray-900">
            {editingId ? "Edit Reviewer" : "Create Reviewer"}
          </h2>
          <button
            onClick={handleCloseModal}
            className="text-gray-400 hover:text-gray-600 transition-colors"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Modal Content */}
        <div className="flex-1 overflow-y-auto p-6 space-y-6">
          {/* Basic Information */}
          <div className="space-y-4">
            <h3 className="text-sm font-semibold text-gray-900">
              Basic Information
            </h3>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <div>
                <label className="block text-sm font-medium text-gray-900 mb-2">
                  Name *
                </label>
                <input
                  type="text"
                  placeholder="Enter name"
                  className="w-full rounded-lg border border-gray-300 bg-white px-4 py-2.5 text-sm text-gray-900 placeholder-gray-500 focus:border-gray-400 focus:outline-none focus:ring-1 focus:ring-gray-400"
                  value={formData.name}
                  onChange={(e) =>
                    setFormData({ ...formData, name: e.target.value })
                  }
                />
              </div>

              <div>
                <label className="block text-sm font-medium text-gray-900 mb-2">
                  Email *
                </label>
                <input
                  type="email"
                  placeholder="Enter email"
                  className="w-full rounded-lg border border-gray-300 bg-white px-4 py-2.5 text-sm text-gray-900 placeholder-gray-500 focus:border-gray-400 focus:outline-none focus:ring-1 focus:ring-gray-400"
                  value={formData.email}
                  onChange={(e) =>
                    setFormData({ ...formData, email: e.target.value })
                  }
                />
              </div>

              <div>
                <label className="block text-sm font-medium text-gray-900 mb-2">
                  Phone *
                </label>
                <input
                  type="tel"
                  placeholder="Enter phone"
                  className="w-full rounded-lg border border-gray-300 bg-white px-4 py-2.5 text-sm text-gray-900 placeholder-gray-500 focus:border-gray-400 focus:outline-none focus:ring-1 focus:ring-gray-400"
                  value={formData.phone}
                  onChange={(e) =>
                    setFormData({ ...formData, phone: e.target.value })
                  }
                />
              </div>
            </div>

            <div>
              <label className="block text-sm font-medium text-gray-900 mb-2">
                Password *
              </label>
              <div className="relative">
                <input
                  type={showPassword ? "text" : "password"}
                  placeholder="Enter password"
                  className="w-full rounded-lg border border-gray-300 bg-white px-4 py-2.5 pr-10 text-sm text-gray-900 placeholder-gray-500 focus:border-gray-400 focus:outline-none focus:ring-1 focus:ring-gray-400"
                  value={formData.password}
                  onChange={(e) =>
                    setFormData({ ...formData, password: e.target.value })
                  }
                />
                <button
                  type="button"
                  onClick={() => setShowPassword(!showPassword)}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-500 hover:text-gray-700 transition-colors"
                >
                  {showPassword ? (
                    <EyeOff className="h-4 w-4" />
                  ) : (
                    <Eye className="h-4 w-4" />
                  )}
                </button>
              </div>
            </div>

            <div>
              <label className="block text-sm font-medium text-gray-900 mb-3">
                Specializations *
              </label>
              <div className="grid grid-cols-3 gap-2">
                {availableSubjects.map((subject: string) => {
                  const isSelected = formData.specializations.includes(subject);
                  return (
                    <label
                      key={subject}
                      className="flex items-center gap-2 cursor-pointer p-2 rounded hover:bg-gray-50"
                    >
                      <input
                        type="checkbox"
                        checked={isSelected}
                        onChange={() => {
                          if (isSelected) {
                            setFormData({
                              ...formData,
                              specializations: formData.specializations.filter(
                                (s: string) => s !== subject
                              ),
                            });
                          } else {
                            setFormData({
                              ...formData,
                              specializations: [
                                ...formData.specializations,
                                subject,
                              ],
                            });
                          }
                        }}
                        className="w-4 h-4 rounded border-gray-300 text-gray-900 focus:ring-gray-400"
                      />
                      <span className="text-sm text-gray-700">{subject}</span>
                    </label>
                  );
                })}
              </div>
              <p className="mt-2 text-xs text-gray-500">
                {formData.specializations.length} subject
                {formData.specializations.length !== 1 ? "s" : ""} selected
              </p>
            </div>
          </div>

          {/* School Assignments */}
          <div className="border-t border-gray-200 pt-6">
            <div className="mb-4 flex items-center justify-between">
              <h3 className="text-sm font-semibold text-gray-900">
                School & Class Assignments *
              </h3>
              <button
                onClick={handleAddSchoolAssignment}
                className="inline-flex items-center gap-2 rounded-lg border border-gray-300 bg-white px-3 py-1.5 text-xs font-medium text-gray-700 hover:bg-gray-50 transition-colors"
              >
                <Plus className="h-3.5 w-3.5" />
                Add School
              </button>
            </div>

            <div className="space-y-4">
              {formData.assignments.map((schoolAssignment: any, assignmentIndex: number) => {
                const schoolGrades = allGrades[schoolAssignment.schoolId] || [];
                
                return (
                  <div
                    key={assignmentIndex}
                    className="rounded-lg border border-gray-300 bg-gray-50 p-4"
                  >
                    {/* School Dropdown */}
                    <div className="mb-4">
                      <label className="block text-xs font-medium text-gray-700 mb-2">
                        School
                      </label>
                      <select
                        className="w-full rounded-lg border border-gray-300 bg-white px-3 py-2.5 text-sm text-gray-900 focus:border-gray-400 focus:outline-none focus:ring-1 focus:ring-gray-400"
                        value={schoolAssignment.schoolId}
                        onChange={(e) => handleSchoolChange(assignmentIndex, e.target.value)}
                      >
                        <option value="">Select school</option>
                        {schools.map((school: any) => (
                          <option key={school.id} value={school.id}>
                            {school.name}
                          </option>
                        ))}
                      </select>
                    </div>

                    {/* Grades Selection */}
                    {schoolAssignment.schoolId && schoolGrades.length > 0 && (
                      <div className="mb-4">
                        <label className="block text-xs font-medium text-gray-700 mb-3">
                          Select Grades *
                        </label>
                        <div className="grid grid-cols-2 gap-2">
                          {schoolGrades.map((grade: any) => {
                            const isSelected = schoolAssignment.grades.some(
                              (g: any) => g.gradeId === grade.id
                            );
                            return (
                              <button
                                key={grade.id}
                                onClick={() => handleGradeToggle(assignmentIndex, grade.id)}
                                className={`rounded-lg px-3 py-2 text-sm font-medium transition-colors border ${
                                  isSelected
                                    ? "bg-purple-100 border-purple-300 text-purple-700"
                                    : "bg-white border-gray-300 text-gray-700 hover:bg-gray-50"
                                }`}
                              >
                                {grade.name}
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    )}

                    {/* Sections & Subjects for each selected Grade */}
                    {schoolAssignment.grades.length > 0 && (
                      <div className="space-y-3">
                        {schoolAssignment.grades.map((grade: any, gradeIndex: number) => {
                          const gradeKey = `${assignmentIndex}-${gradeIndex}`;
                          const isExpanded = expandedGrades[gradeKey];
                          const gradeData = schoolGrades.find((g: any) => g.id === grade.gradeId);
                          
                          return (
                            <div key={grade.gradeId}>
                              {/* Grade Header - Click to expand */}
                              <button
                                onClick={() => toggleGradeExpanded(gradeKey)}
                                className="w-full flex items-center justify-between rounded-lg bg-white border border-gray-300 px-3 py-2.5 hover:bg-gray-50 transition-colors"
                              >
                                <span className="text-sm font-medium text-gray-900">
                                  {grade.gradeName} - Select Sections & Subjects
                                </span>
                                {isExpanded ? (
                                  <ChevronUp className="h-4 w-4 text-gray-500" />
                                ) : (
                                  <ChevronDown className="h-4 w-4 text-gray-500" />
                                )}
                              </button>

                              {/* Expanded Content - Sections & Subjects */}
                              {isExpanded && gradeData && (
                                <div className="mt-2 space-y-3 rounded-lg bg-white border border-gray-300 p-4">
                                  {gradeData.sections.map((section: any) => {
                                    const selectedSection = grade.sections.find(
                                      (s: any) => s.sectionId === section.id
                                    );
                                    const isSectionSelected = !!selectedSection;
                                    
                                    // Get subjects from the section's actual subjects
                                    const sectionSubjects = section.subjects && section.subjects.length > 0
                                      ? section.subjects.map((s: any) => s.name)
                                      : availableSubjects; // Fallback to all subjects if section has none
                                    
                                    return (
                                      <div key={section.id} className="border-b border-gray-200 pb-3 last:border-b-0 last:pb-0">
                                        {/* Section Checkbox */}
                                        <label className="flex items-center gap-2 mb-3 cursor-pointer">
                                          <input
                                            type="checkbox"
                                            checked={isSectionSelected}
                                            onChange={() => handleSectionToggle(assignmentIndex, gradeIndex, section.id)}
                                            className="w-4 h-4 rounded border-gray-300 text-gray-900 focus:ring-gray-400"
                                          />
                                          <span className="text-sm font-medium text-gray-900">
                                            Section {section.name}
                                          </span>
                                        </label>

                                        {/* Subjects Grid - Only show if section is selected */}
                                        {isSectionSelected && (
                                          <div className="ml-6">
                                            {sectionSubjects.length > 0 ? (
                                              <div className="grid grid-cols-2 gap-2">
                                                {sectionSubjects.map((subject: string) => {
                                                  const isSubjectSelected = selectedSection.subjects.includes(subject);
                                                  return (
                                                    <button
                                                      key={subject}
                                                      onClick={() => {
                                                        const sectionIndex = grade.sections.findIndex(
                                                          (s: any) => s.sectionId === section.id
                                                        );
                                                        handleSubjectToggle(
                                                          assignmentIndex,
                                                          gradeIndex,
                                                          sectionIndex,
                                                          subject
                                                        );
                                                      }}
                                                      className={`rounded-lg px-3 py-1.5 text-xs font-medium transition-colors border ${
                                                        isSubjectSelected
                                                          ? "bg-blue-100 border-blue-300 text-blue-700"
                                                          : "bg-white border-gray-300 text-gray-700 hover:bg-gray-50"
                                                      }`}
                                                    >
                                                      {subject}
                                                    </button>
                                                  );
                                                })}
                                              </div>
                                            ) : (
                                              <p className="text-xs text-gray-500 italic">
                                                No subjects available for this section
                                              </p>
                                            )}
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
                    )}

                    {/* Remove School Button */}
                    <button
                      onClick={() => handleRemoveSchoolAssignment(assignmentIndex)}
                      className="mt-4 w-full rounded-lg border border-red-300 bg-red-50 px-3 py-2 text-xs font-medium text-red-700 hover:bg-red-100 transition-colors"
                    >
                      Remove School
                    </button>
                  </div>
                );
              })}
            </div>
          </div>
        </div>

        {/* Modal Footer */}
        <div className="sticky bottom-0 bg-white border-t border-gray-200 px-6 py-4 flex gap-3 z-10">
          <button
            onClick={handleCloseModal}
            className="flex-1 rounded-lg border border-gray-300 px-4 py-2.5 text-sm font-semibold text-gray-900 hover:bg-gray-50 transition-colors"
            disabled={actionLoading}
          >
            Cancel
          </button>
          <button
            onClick={handleSaveReviewer}
            disabled={actionLoading}
            className="flex-1 rounded-lg bg-gray-900 px-4 py-2.5 text-sm font-semibold text-white hover:bg-gray-800 transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
          >
            {actionLoading ? (
              <span className="flex items-center justify-center gap-2">
                <Loader2 className="h-4 w-4 animate-spin" />
                {editingId ? "Updating..." : "Creating..."}
              </span>
            ) : (
              editingId ? "Update" : "Create"
            )}
          </button>
        </div>
      </div>
    </div>
  );
}