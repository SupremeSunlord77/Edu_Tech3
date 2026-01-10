"use client";

import { Plus, ChevronDown, ChevronUp, Users } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, useEffect } from "react";
import { api } from "@/lib/api";

interface School {
  id: string;
  name: string;
  code: string;
  district?: string;
  isChainedSchool?: boolean;
  isActive?: boolean;
  studentCount?: number;
  educationBoard?: string;
}

interface SubjectTutor {
  id: string;
  name: string;
  gradeSubjectId?: string;
  tutor?: { id: string; name: string } | null;
  tutors?: { id: string; name: string }[];
}

interface ClassTutor {
  assignmentId?: string;
  id: string;
  name: string;
  email?: string;
}

interface Section {
  id: string;
  name: string;
  subjects?: SubjectTutor[];
  classTutors?: ClassTutor[];
  classTutor?: { id: string; name: string } | null;
}

interface Grade {
  id: string;
  name: string;
  order: number;
  subjects?: SubjectTutor[];
  sections: Section[];
}

interface Toast {
  id: number;
  message: string;
  type: "success" | "error" | "info";
}

export default function SchoolAdminDashboard() {
  const router = useRouter();

  const [loading, setLoading] = useState(true);
  const [schoolId, setSchoolId] = useState<string | null>(null);
  const [school, setSchool] = useState<School | null>(null);
  const [stats, setStats] = useState({ totalClasses: 0, totalSections: 0, totalTutors: 0 });
  const [grades, setGrades] = useState<Grade[]>([]);
  const [expandedSections, setExpandedSections] = useState<Record<string, boolean>>({});

  const [toasts, setToasts] = useState<Toast[]>([]);
  const [toastCounter, setToastCounter] = useState(0);

  const showToast = (message: string, type: "success" | "error" | "info" = "success") => {
    const id = toastCounter;
    setToastCounter((prev) => prev + 1);
    setToasts((prev) => [...prev, { id, message, type }]);
    setTimeout(() => setToasts((prev) => prev.filter((t) => t.id !== id)), 5000);
  };

  const loadDashboard = async () => {
    try {
      setLoading(true);
      // Try to get schoolId from user profile first
      const profileRes = await api.get(`/auth/me`);
      const userSchoolId = profileRes.data?.data?.schoolId;
      
      if (!userSchoolId) {
        showToast("No school associated with your account", "error");
        setLoading(false);
        return;
      }
      
      setSchoolId(userSchoolId);
      
      // Use the correct path parameter route from school-stats.routes.ts
      const res = await api.get(`/schools/${userSchoolId}/dashboard`);
      const data = res.data;
      setSchool(data.school);
      setStats(data.stats);
      setGrades(data.grades || []);
      
    } catch (err) {
      console.error('Dashboard load error:', err);
      showToast("Failed to load school data", "error");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadDashboard();
  }, []);

  const getClassTutorDisplay = (section: Section) => {
    if (section.classTutors && section.classTutors.length > 0) {
      return section.classTutors.map(t => t.name).join(", ");
    }
    if (section.classTutor) {
      return section.classTutor.name;
    }
    return "No Class Tutor";
  };

  const hasClassTutor = (section: Section) => {
    return (section.classTutors && section.classTutors.length > 0) || section.classTutor;
  };

  const toggleSection = (sectionId: string) => {
    setExpandedSections(prev => ({
      ...prev,
      [sectionId]: !prev[sectionId]
    }));
  };

  const getSubjectTutorName = (subject: SubjectTutor) => {
    if (subject.tutor) {
      return subject.tutor.name;
    }
    if (subject.tutors && subject.tutors.length > 0) {
      return subject.tutors[0].name;
    }
    return "Unassigned";
  };

  if (loading) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center">
        <div className="text-center">
          <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-gray-900 mx-auto"></div>
          <p className="mt-4 text-gray-600">Loading school data...</p>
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

      {/* Dark Header */}
      <header className="bg-gray-900 text-white">
        <div className="mx-auto max-w-6xl px-6 py-5 sm:px-8">
          <div className="flex items-center justify-between">
            {/* Left: School Info */}
            <div>
              <div className="flex items-center gap-3 mb-1">
                <h1 className="text-xl font-bold">{school?.name || "School"}</h1>
                {school?.isActive !== false && (
                  <span className="inline-flex items-center gap-1.5 rounded-full bg-green-500/20 px-2.5 py-0.5 text-xs font-medium text-green-400">
                    <span className="h-1.5 w-1.5 rounded-full bg-green-400"></span>
                    Active
                  </span>
                )}
              </div>
              <p className="text-sm text-gray-400">
                {[
                  school?.educationBoard,
                  school?.district,
                  school?.isChainedSchool ? "Chain School" : null
                ].filter(Boolean).join(" • ")}
              </p>
            </div>

            {/* Right: Action Buttons */}
            <div className="flex items-center gap-3">
              <button
                onClick={() => router.push(`/schooladmin/classes?schoolId=${schoolId}`)}
                className="inline-flex items-center gap-2 rounded-lg bg-gray-800 hover:bg-gray-700 px-4 py-2.5 text-sm font-medium text-white border border-gray-700 transition-colors"
              >
                <Plus className="h-4 w-4" />
                Classes Management
              </button>
              <button
                onClick={() => router.push(`/schooladmin/tutors?schoolId=${schoolId}`)}
                className="inline-flex items-center gap-2 rounded-lg bg-gray-800 hover:bg-gray-700 px-4 py-2.5 text-sm font-medium text-white border border-gray-700 transition-colors"
              >
                <Plus className="h-4 w-4" />
                Tutors Management
              </button>
              <button
                onClick={() => router.push(`/schooladmin/assign-tutors?schoolId=${schoolId}`)}
                className="inline-flex items-center gap-2 rounded-lg bg-gray-800 hover:bg-gray-700 px-4 py-2.5 text-sm font-medium text-white border border-gray-700 transition-colors"
              >
                <Users className="h-4 w-4" />
                Tutor Assignments
              </button>
            </div>
          </div>
        </div>
      </header>

      {/* Main Content */}
      <div className="mx-auto max-w-6xl px-6 py-8 sm:px-8">
        {/* Section Title */}
        <h2 className="text-2xl font-bold text-gray-900 mb-6">Classes & Sections</h2>

        {/* Stats Cards */}
        <div className="flex gap-4 mb-8">
          <div className="bg-white rounded-xl border border-gray-200 px-6 py-4 shadow-sm">
            <p className="text-sm text-gray-500 mb-1">Total Classes</p>
            <p className="text-2xl font-bold text-gray-900">{stats.totalClasses}</p>
          </div>
          <div className="bg-white rounded-xl border border-gray-200 px-6 py-4 shadow-sm">
            <p className="text-sm text-gray-500 mb-1">Total Sections</p>
            <p className="text-2xl font-bold text-gray-900">{stats.totalSections}</p>
          </div>
        </div>

        {/* Grades Grid */}
        {grades.length > 0 ? (
          <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
            {grades.map((grade) => (
              <div
                key={grade.id}
                className="bg-white rounded-2xl border border-gray-200 p-5 shadow-sm"
              >
                {/* Grade Header */}
                <div className="flex items-center justify-between mb-4">
                  <h3 className="text-lg font-semibold text-gray-900">{grade.name}</h3>
                  <span className="rounded-full bg-gray-100 px-3 py-1 text-xs font-medium text-gray-600">
                    {grade.sections.length} Sections
                  </span>
                </div>

                {/* Sections List */}
                <div className="space-y-2">
                  {grade.sections.map((section) => {
                    const isExpanded = expandedSections[section.id];
                    const sectionSubjects = section.subjects || [];

                    return (
                      <div key={section.id}>
                        {/* Section Row */}
                        <button
                          onClick={() => toggleSection(section.id)}
                          className="w-full flex items-center justify-between rounded-xl bg-gray-50 hover:bg-gray-100 p-3 transition-colors"
                        >
                          <div className="flex items-center gap-3">
                            <div className="flex h-8 w-8 items-center justify-center rounded-full bg-white border border-gray-200 text-sm font-medium text-gray-700">
                              {section.name.charAt(0).toUpperCase()}
                            </div>
                            <div className="text-left">
                              <p className="text-xs text-gray-500">Section</p>
                              <p className={`text-sm font-medium ${hasClassTutor(section) ? "text-gray-900" : "text-gray-400"}`}>
                                {getClassTutorDisplay(section)}
                              </p>
                            </div>
                          </div>
                          {isExpanded ? (
                            <ChevronUp className="h-5 w-5 text-gray-400" />
                          ) : (
                            <ChevronDown className="h-5 w-5 text-gray-400" />
                          )}
                        </button>

                        {/* Expanded Subjects */}
                        {isExpanded && sectionSubjects.length > 0 && (
                          <div className="mt-2 ml-4 pl-4 border-l-2 border-gray-200">
                            <p className="text-xs text-gray-500 mb-2">Subjects</p>
                            <div className="flex flex-wrap gap-2">
                              {sectionSubjects.map((subject) => (
                                <div
                                  key={subject.id}
                                  className="bg-gray-100 rounded-lg px-3 py-2 min-w-[100px]"
                                >
                                  <p className="text-sm font-medium text-gray-900">{subject.name}</p>
                                  <p className="text-xs text-gray-500">{getSubjectTutorName(subject)}</p>
                                </div>
                              ))}
                            </div>
                          </div>
                        )}

                        {isExpanded && sectionSubjects.length === 0 && (
                          <div className="mt-2 ml-4 pl-4 border-l-2 border-gray-200">
                            <p className="text-xs text-gray-400 italic">No subjects assigned</p>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            ))}
          </div>
        ) : (
          <div className="rounded-2xl border border-dashed border-gray-300 bg-white p-12 text-center">
            <div className="mx-auto h-12 w-12 rounded-full bg-gray-100 flex items-center justify-center mb-4">
              <Plus className="h-6 w-6 text-gray-400" />
            </div>
            <h3 className="text-lg font-semibold text-gray-900 mb-2">No Classes Yet</h3>
            <p className="text-gray-500 mb-4">Start by creating your first class</p>
            <button
              onClick={() => router.push(`/schooladmin/classes?schoolId=${schoolId}`)}
              className="inline-flex items-center gap-2 rounded-full bg-gray-900 px-5 py-2.5 text-sm font-medium text-white shadow-lg hover:bg-gray-800"
            >
              <Plus className="h-4 w-4" />
              Create First Class
            </button>
          </div>
        )}
      </div>
    </div>
  );
}