"use client";

import { Plus, ChevronDown, ArrowLeft, Users } from "lucide-react";
import { useParams, useRouter } from "next/navigation";
import { useState, useEffect } from "react";
import { api } from "@/lib/api";

interface School {
  id: string;
  name: string;
  code: string;
  district?: string;
  isChainedSchool?: boolean;
  studentCount?: number;
  educationBoard?: string;
}

interface Subject {
  id: string;
  name: string;
  tutor?: { id: string; name: string } | null;
}

// UPDATED: ClassTutor now includes assignmentId for multiple tutors
interface ClassTutor {
  assignmentId?: string;
  id: string;
  name: string;
  email?: string;
}

interface Section {
  id: string;
  name: string;
  // NEW: Array of class tutors
  classTutors?: ClassTutor[];
  // BACKWARD COMPAT: Single class tutor (first one)
  classTutor?: { id: string; name: string } | null;
  subjects: Subject[];
}

interface Grade {
  id: string;
  name: string;
  order: number;
  sections: Section[];
}

interface Toast {
  id: number;
  message: string;
  type: "success" | "error" | "info";
}

export default function SchoolDashboard() {
  const params = useParams();
  const router = useRouter();
  const schoolId = params.schoolId as string;

  const [loading, setLoading] = useState(true);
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
      const res = await api.get(`/schools/${schoolId}/dashboard`);
      const data = res.data;
      setSchool(data.school);
      setStats(data.stats);
      setGrades(data.grades || []);
    } catch (err) {
      showToast("Failed to load school data", "error");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (schoolId) {
      loadDashboard();
    }
  }, [schoolId]);

  // Helper to get class tutors display text
  const getClassTutorsDisplay = (section: Section) => {
    // NEW: Check for classTutors array first
    if (section.classTutors && section.classTutors.length > 0) {
      if (section.classTutors.length === 1) {
        return section.classTutors[0].name;
      }
      return `${section.classTutors.length} Tutors`;
    }
    // BACKWARD COMPAT: Fall back to single classTutor
    if (section.classTutor) {
      return section.classTutor.name;
    }
    return "No Class Tutor";
  };

  // Helper to check if section has class tutors
  const hasClassTutors = (section: Section) => {
    return (section.classTutors && section.classTutors.length > 0) || section.classTutor;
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

      {/* Header */}
      <header className="bg-white border-b border-gray-200 px-6 py-4">
        <div className="mx-auto max-w-5xl flex items-center justify-between">
          <div className="flex items-center gap-4">
            <button
              onClick={() => router.push("/superadmin/dashboard")}
              className="inline-flex items-center gap-2 text-sm text-gray-600 hover:text-gray-900"
            >
              <ArrowLeft className="h-4 w-4" />
              Back
            </button>
            <div>
              <h1 className="text-xl font-semibold text-gray-900">{school?.name || "School"}</h1>
              <p className="text-sm text-gray-500">
                {school?.educationBoard && `${school.educationBoard} • `}
                {school?.district && `${school.district} • `}
                {school?.isChainedSchool && "Chain School"}
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            {school?.code && (
              <span className="inline-flex rounded-full bg-gray-100 px-3 py-1 text-xs font-medium text-gray-900">
                {school.code}
              </span>
            )}
            {school?.isChainedSchool && (
              <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 px-3 py-1 text-xs font-medium text-emerald-700">
                <span className="inline-block h-1.5 w-1.5 rounded-full bg-emerald-700"></span>
                Active
              </span>
            )}
          </div>
        </div>
      </header>

      {/* Main Container */}
      <div className="mx-auto max-w-5xl px-6 py-6 sm:px-8 sm:py-10">
        {/* Navigation Buttons */}
        <div className="mb-8 flex flex-wrap gap-3">
          <button
            onClick={() => router.push(`/superadmin/school/${schoolId}/classes`)}
            className="inline-flex items-center gap-2 rounded-full bg-gray-900 px-5 py-2.5 text-sm font-medium text-white shadow-lg hover:bg-gray-800"
          >
            <Plus className="h-4 w-4" />
            <span>Classes Management</span>
          </button>
          <button
            onClick={() => router.push(`/superadmin/school/${schoolId}/tutors`)}
            className="inline-flex items-center gap-2 rounded-full bg-gray-900 px-5 py-2.5 text-sm font-medium text-white shadow-lg hover:bg-gray-800"
          >
            <Plus className="h-4 w-4" />
            <span>Tutors Management</span>
          </button>
          <button
            onClick={() => router.push(`/superadmin/school/${schoolId}/class-tutors`)}
            className="inline-flex items-center gap-2 rounded-full bg-indigo-600 px-5 py-2.5 text-sm font-medium text-white shadow-lg hover:bg-indigo-700"
          >
            <Users className="h-4 w-4" />
            <span>Class Tutor Assignments</span>
          </button>
          <button
            onClick={() => router.push(`/superadmin/school/${schoolId}/assign-tutors`)}
            className="inline-flex items-center gap-2 rounded-full bg-gray-900 px-5 py-2.5 text-sm font-medium text-white shadow-lg hover:bg-gray-800"
          >
            <span>👤</span>
            <span>Subject Assignments</span>
          </button>
        </div>

        {/* Stats Cards */}
        <div className="mb-8">
          <h2 className="text-2xl font-bold text-gray-900 mb-4">Classes & Sections</h2>
          <div className="flex flex-wrap gap-3">
            <div className="rounded-lg bg-white border border-gray-200 px-4 py-3 shadow-sm">
              <p className="text-xs font-medium text-gray-500 mb-1">Total Classes</p>
              <p className="text-lg font-bold text-gray-900">{stats.totalClasses}</p>
            </div>
            <div className="rounded-lg bg-white border border-gray-200 px-4 py-3 shadow-sm">
              <p className="text-xs font-medium text-gray-500 mb-1">Total Sections</p>
              <p className="text-lg font-bold text-gray-900">{stats.totalSections}</p>
            </div>
            <div className="rounded-lg bg-white border border-gray-200 px-4 py-3 shadow-sm">
              <p className="text-xs font-medium text-gray-500 mb-1">Total Tutors</p>
              <p className="text-lg font-bold text-gray-900">{stats.totalTutors}</p>
            </div>
          </div>
        </div>

        {/* Classes & Sections Grid */}
        {grades.length > 0 ? (
          <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {grades.map((grade) => (
              <div key={grade.id} className="rounded-2xl border border-gray-200 bg-white p-5 shadow-sm">
                <div className="mb-4 flex items-center justify-between">
                  <h3 className="text-base font-semibold text-gray-900">{grade.name}</h3>
                  <span className="rounded-full border border-gray-200 bg-gray-50 px-3 py-1 text-xs font-medium text-gray-600">
                    {grade.sections.length} Sections
                  </span>
                </div>

                {grade.sections.map((section) => {
                  const sectionKey = `grade-${grade.id}-${section.name}`;
                  const isExpanded = expandedSections[sectionKey];
                  const classTutorsDisplay = getClassTutorsDisplay(section);
                  const hasMultipleTutors = section.classTutors && section.classTutors.length > 1;

                  return (
                    <div key={section.id} className="mb-3">
                      <button
                        onClick={() =>
                          setExpandedSections({
                            ...expandedSections,
                            [sectionKey]: !isExpanded,
                          })
                        }
                        className="w-full rounded-lg bg-gray-50 p-3 text-left hover:bg-gray-100 transition-colors"
                      >
                        <div className="flex items-center justify-between">
                          <div className="flex items-center gap-2">
                            <div className="flex h-7 w-7 items-center justify-center rounded-full border border-gray-300 bg-white text-xs font-medium text-gray-900">
                              {section.name}
                            </div>
                            <div className="flex flex-col">
                              <p className="text-xs text-gray-500">
                                {hasMultipleTutors ? "Class Tutors" : "Class Tutor"}
                              </p>
                              <div className="flex items-center gap-1">
                                <p className={`text-sm font-medium ${hasClassTutors(section) ? "text-gray-900" : "text-gray-400"}`}>
                                  {classTutorsDisplay}
                                </p>
                                {hasMultipleTutors && (
                                  <span className="inline-flex items-center justify-center h-4 w-4 rounded-full bg-indigo-100 text-indigo-700 text-[10px] font-bold">
                                    {section.classTutors!.length}
                                  </span>
                                )}
                              </div>
                            </div>
                          </div>
                          <ChevronDown
                            className={`h-5 w-5 text-gray-500 transition-transform ${isExpanded ? "rotate-180" : ""}`}
                          />
                        </div>
                      </button>

                      {isExpanded && (
                        <div className="mt-2 ml-3 pl-3 border-l-2 border-gray-200">
                          {/* Show all class tutors if multiple */}
                          {section.classTutors && section.classTutors.length > 0 && (
                            <div className="mb-3">
                              <p className="text-xs text-gray-500 mb-2">Class Tutors</p>
                              <div className="flex flex-wrap gap-1.5">
                                {section.classTutors.map((tutor) => (
                                  <div
                                    key={tutor.assignmentId || tutor.id}
                                    className="rounded-lg bg-indigo-50 px-2.5 py-1.5 border border-indigo-200"
                                  >
                                    <p className="text-xs text-indigo-700 font-medium">{tutor.name}</p>
                                    {tutor.email && (
                                      <p className="text-[10px] text-indigo-500">{tutor.email}</p>
                                    )}
                                  </div>
                                ))}
                              </div>
                            </div>
                          )}

                          {/* Subjects */}
                          <p className="text-xs text-gray-500 mb-2">Subjects</p>
                          <div className="flex flex-wrap gap-1.5">
                            {section.subjects.length > 0 ? (
                              section.subjects.map((subject) => (
                                <div
                                  key={subject.id}
                                  className="rounded-lg bg-gray-50 px-2.5 py-1.5 border border-gray-200"
                                >
                                  <p className="text-xs text-gray-600 font-medium">{subject.name}</p>
                                  <p className="text-xs text-gray-500">{subject.tutor?.name || "Unassigned"}</p>
                                </div>
                              ))
                            ) : (
                              <p className="text-xs text-gray-400">No subjects assigned</p>
                            )}
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            ))}
          </div>
        ) : (
          <div className="rounded-xl border-2 border-dashed border-gray-200 bg-gray-50 p-8 text-center">
            <p className="text-sm text-gray-500">No classes created yet</p>
            <button
              onClick={() => router.push(`/superadmin/school/${schoolId}/classes`)}
              className="mt-3 inline-flex items-center gap-1.5 text-sm font-medium text-gray-900 hover:text-gray-700"
            >
              <Plus className="h-4 w-4" />
              Create your first class
            </button>
          </div>
        )}
      </div>
    </div>
  );
}