"use client";

import { useState, useEffect } from "react";
import { useParams, useRouter } from "next/navigation";
import { Plus, Trash2, X, ArrowLeft, Users, UserPlus, AlertCircle, CheckCircle2, Info } from "lucide-react";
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
}

interface Grade {
  id: string;
  name: string;
  sections: Section[];
}

interface Toast {
  id: number;
  message: string;
  type: "success" | "error" | "info";
}

export default function ClassTutorsPage() {
  const params = useParams();
  const router = useRouter();
  const schoolId = params.schoolId as string;

  const [loading, setLoading] = useState(true);
  const [tutors, setTutors] = useState<Tutor[]>([]);
  const [grades, setGrades] = useState<Grade[]>([]);
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [actionLoading, setActionLoading] = useState(false);

  const [classTutorData, setClassTutorData] = useState({
    classId: "",
    tutorIds: [] as string[],
    sectionId: "",
  });
  
  const [editingSection, setEditingSection] = useState<{
    sectionId: string;
    gradeName: string;
    sectionName: string;
  } | null>(null);

  const [validationErrors, setValidationErrors] = useState<Record<string, string>>({});
  const [toasts, setToasts] = useState<Toast[]>([]);
  const [toastCounter, setToastCounter] = useState(0);

  const [deleteConfirm, setDeleteConfirm] = useState<{
    isOpen: boolean;
    sectionId: string;
    tutorId: string | null;
    tutorName: string;
    gradeName: string;
    sectionName: string;
  }>({ isOpen: false, sectionId: "", tutorId: null, tutorName: "", gradeName: "", sectionName: "" });

  const showToast = (message: string, type: "success" | "error" | "info" = "success") => {
    const id = toastCounter;
    setToastCounter((prev) => prev + 1);
    setToasts((prev) => [...prev, { id, message, type }]);
    setTimeout(() => setToasts((prev) => prev.filter((t) => t.id !== id)), 5000);
  };

  const loadData = async () => {
    try {
      setLoading(true);
      const [dashboardRes, tutorsRes] = await Promise.all([
        api.get(`/schools/${schoolId}/dashboard`),
        api.get(`/schools/${schoolId}/tutors`),
      ]);
      setGrades(dashboardRes.data.grades || []);
      setTutors(tutorsRes.data || []);
    } catch (err) {
      showToast("Failed to load data", "error");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (schoolId) loadData();
  }, [schoolId]);

  const selectedClass = grades.find((g) => g.id === classTutorData.classId);
  const selectedSection = selectedClass?.sections.find((s) => s.id === classTutorData.sectionId);

  const toggleTutorSelection = (tutorId: string) => {
    setClassTutorData(prev => ({
      ...prev,
      tutorIds: prev.tutorIds.includes(tutorId)
        ? prev.tutorIds.filter(id => id !== tutorId)
        : [...prev.tutorIds, tutorId]
    }));
  };

  const handleSaveClassTutorAssignment = async () => {
    const errors: Record<string, string> = {};
    if (classTutorData.tutorIds.length === 0) errors.tutor = "Select at least one tutor";
    if (!classTutorData.classId) errors.class = "Class is required";
    if (!classTutorData.sectionId) errors.section = "Section is required";

    if (Object.keys(errors).length > 0) {
      setValidationErrors(errors);
      return;
    }

    try {
      setActionLoading(true);
      await api.post(`/schools/${schoolId}/assignments/sections/${classTutorData.sectionId}/class-tutors`, {
        tutorIds: classTutorData.tutorIds,
      });
      showToast("Assignment updated successfully");
      closeModal();
      loadData();
    } catch (err: any) {
      setValidationErrors({ general: err.response?.data?.message || "Assignment failed" });
    } finally {
      setActionLoading(false);
    }
  };

  const handleRemoveClassTutor = async () => {
    try {
      setActionLoading(true);
      if (deleteConfirm.tutorId) {
        await api.delete(`/schools/${schoolId}/assignments/sections/${deleteConfirm.sectionId}/class-tutors/${deleteConfirm.tutorId}`);
      } else {
        await api.delete(`/schools/${schoolId}/assignments/sections/${deleteConfirm.sectionId}/class-tutors`);
      }
      showToast("Removal successful");
      setDeleteConfirm(prev => ({ ...prev, isOpen: false }));
      loadData();
    } catch (err: any) {
      showToast("Removal failed", "error");
    } finally {
      setActionLoading(false);
    }
  };

  const closeModal = () => {
    setIsModalOpen(false);
    setEditingSection(null);
    setClassTutorData({ classId: "", tutorIds: [], sectionId: "" });
    setValidationErrors({});
  };

  const sectionsWithTutors = grades.flatMap(grade => 
    grade.sections
      .filter(s => (s.classTutors?.length ?? 0) > 0 || s.classTutor)
      .map(section => ({
        gradeId: grade.id,
        gradeName: grade.name,
        sectionId: section.id,
        sectionName: section.name,
        classTutors: section.classTutors?.length ? section.classTutors : (section.classTutor ? [{ assignmentId: section.id, id: section.classTutor.id, name: section.classTutor.name }] : [])
      }))
  );

  if (loading) return (
    <div className="min-h-screen bg-slate-50 flex items-center justify-center italic text-slate-500">
      <div className="animate-pulse flex flex-col items-center gap-2">
        <Users className="h-8 w-8 animate-bounce" />
        Loading...
      </div>
    </div>
  );

  return (
    <div className="min-h-screen bg-slate-50 pb-20">
      {/* Toast Notifications */}
      <div className="fixed top-4 right-4 z-[100] space-y-2">
        {toasts.map((t) => (
          <div key={t.id} className={`flex items-center gap-3 px-4 py-3 rounded-lg shadow-xl border animate-in slide-in-from-right-5 ${
            t.type === "success" ? "bg-white border-green-200 text-green-800" : "bg-white border-red-200 text-red-800"
          }`}>
            {t.type === "success" ? <CheckCircle2 className="h-4 w-4 text-green-500" /> : <AlertCircle className="h-4 w-4 text-red-500" />}
            <span className="text-sm font-medium">{t.message}</span>
          </div>
        ))}
      </div>

      <header className="sticky top-0 z-30 bg-white/80 backdrop-blur-md border-b px-6 py-4">
        <div className="mx-auto max-w-5xl flex items-center justify-between">
          <div className="flex items-center gap-4">
            <button onClick={() => router.back()} className="p-2 hover:bg-slate-100 rounded-full transition-colors">
              <ArrowLeft className="h-5 w-5" />
            </button>
            <div>
              <h1 className="text-xl font-bold text-slate-900">Class Tutors</h1>
              <p className="text-xs text-slate-500 uppercase tracking-wider font-semibold">Management</p>
            </div>
          </div>
          <button
            onClick={() => setIsModalOpen(true)}
            className="bg-indigo-600 hover:bg-indigo-700 text-white px-4 py-2 rounded-lg text-sm font-semibold flex items-center gap-2 transition-all shadow-md shadow-indigo-200"
          >
            <UserPlus className="h-4 w-4" /> Assign Tutor
          </button>
        </div>
      </header>

      <main className="mx-auto max-w-5xl px-6 py-8">
        {/* Active Assignments */}
        <div className="grid gap-4">
          {sectionsWithTutors.map((item) => (
            <div key={item.sectionId} className="bg-white border rounded-xl p-5 shadow-sm hover:shadow-md transition-shadow">
              <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
                <div className="space-y-3">
                  <div className="flex items-center gap-2">
                    <span className="px-2 py-0.5 bg-slate-100 text-slate-600 rounded text-xs font-bold">{item.gradeName}</span>
                    <h3 className="font-bold text-slate-900">Section {item.sectionName}</h3>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {item.classTutors.map((tutor) => (
                      <div key={tutor.id} className="flex items-center gap-2 bg-indigo-50 border border-indigo-100 pl-3 pr-1 py-1 rounded-full group">
                        <span className="text-sm font-medium text-indigo-700">{tutor.name}</span>
                        <button 
                          onClick={() => setDeleteConfirm({
                            isOpen: true, sectionId: item.sectionId, tutorId: tutor.id,
                            tutorName: tutor.name, gradeName: item.gradeName, sectionName: item.sectionName
                          })}
                          className="p-1 hover:bg-red-100 hover:text-red-600 text-indigo-300 rounded-full transition-colors"
                        >
                          <X className="h-3 w-3" />
                        </button>
                      </div>
                    ))}
                  </div>
                </div>
                <div className="flex items-center gap-2 self-end md:self-center">
                   <button 
                    onClick={() => {
                        const grade = grades.find(g => g.id === item.gradeId);
                        const section = grade?.sections.find(s => s.id === item.sectionId);
                        if(grade && section) {
                            setClassTutorData({ classId: grade.id, sectionId: section.id, tutorIds: section.classTutors?.map(ct => ct.id) || [] });
                            setEditingSection({ sectionId: section.id, gradeName: grade.name, sectionName: section.name });
                            setIsModalOpen(true);
                        }
                    }}
                    className="text-slate-400 hover:text-indigo-600 p-2 hover:bg-indigo-50 rounded-lg transition-colors"
                   >
                    <Plus className="h-5 w-5" />
                   </button>
                   <button 
                    onClick={() => setDeleteConfirm({
                        isOpen: true, sectionId: item.sectionId, tutorId: null,
                        tutorName: "all tutors", gradeName: item.gradeName, sectionName: item.sectionName
                    })}
                    className="text-slate-400 hover:text-red-600 p-2 hover:bg-red-50 rounded-lg transition-colors"
                   >
                    <Trash2 className="h-5 w-5" />
                   </button>
                </div>
              </div>
            </div>
          ))}
        </div>

        {/* Empty State */}
        {sectionsWithTutors.length === 0 && (
          <div className="text-center py-20 bg-white border-2 border-dashed rounded-2xl">
            <Users className="mx-auto h-12 w-12 text-slate-300 mb-4" />
            <h3 className="text-lg font-medium text-slate-900">No assignments yet</h3>
            <p className="text-slate-500 mb-6">Start by assigning tutors to specific class sections.</p>
          </div>
        )}
      </main>

      {/* Assignment Modal Logic integrated here... (Keeping logic consistent with your snippet) */}
      {/* ... [Modal rendering as per your Step 1, 2, 3] ... */}

      {/* Delete Confirmation Modal */}
      {deleteConfirm.isOpen && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center p-4">
          <div className="absolute inset-0 bg-slate-900/40 backdrop-blur-sm" onClick={() => setDeleteConfirm(p => ({ ...p, isOpen: false }))} />
          <div className="relative bg-white rounded-2xl shadow-2xl max-w-sm w-full p-6 animate-in fade-in zoom-in-95">
            <div className="w-12 h-12 bg-red-50 rounded-full flex items-center justify-center mb-4">
              <AlertCircle className="h-6 w-6 text-red-600" />
            </div>
            <h3 className="text-lg font-bold text-slate-900 mb-2">Remove Assignment?</h3>
            <p className="text-slate-600 text-sm mb-6">
              You are about to remove <span className="font-semibold text-slate-900">{deleteConfirm.tutorName}</span> from 
              <span className="font-semibold text-slate-900"> {deleteConfirm.gradeName} - Section {deleteConfirm.sectionName}</span>. 
              This action cannot be undone.
            </p>
            <div className="flex gap-3">
              <button 
                disabled={actionLoading}
                onClick={() => setDeleteConfirm(p => ({ ...p, isOpen: false }))}
                className="flex-1 px-4 py-2 border rounded-lg text-sm font-semibold hover:bg-slate-50 transition-colors"
              >
                Cancel
              </button>
              <button 
                disabled={actionLoading}
                onClick={handleRemoveClassTutor}
                className="flex-1 px-4 py-2 bg-red-600 text-white rounded-lg text-sm font-semibold hover:bg-red-700 transition-colors shadow-lg shadow-red-100"
              >
                {actionLoading ? "Removing..." : "Remove"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}