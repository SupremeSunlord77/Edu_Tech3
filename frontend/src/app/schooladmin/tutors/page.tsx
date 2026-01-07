"use client";

import { useState, useEffect } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { Plus, Edit, Trash2, X, ArrowLeft, Settings, Mail, Phone, User, Eye, EyeOff } from "lucide-react";
import { api } from "@/lib/api";

interface Tutor {
  id: string;
  name: string;
  email: string;
  phone?: string;
}

interface Toast {
  id: number;
  message: string;
  type: "success" | "error" | "info";
}

export default function SchoolAdminTutorsPage() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const [schoolId, setSchoolId] = useState<string | null>(null);

  // Get schoolId from URL on mount
  useEffect(() => {
    const urlSchoolId = searchParams?.get('schoolId');
    if (urlSchoolId) {
      setSchoolId(urlSchoolId);
    }
  }, [searchParams]);

  const [loading, setLoading] = useState(true);
  const [tutors, setTutors] = useState<Tutor[]>([]);
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [actionLoading, setActionLoading] = useState(false);
  const [editingTutorId, setEditingTutorId] = useState<string | null>(null);
  const [showPassword, setShowPassword] = useState(false);

  const [tutorData, setTutorData] = useState({
    name: "",
    email: "",
    phone: "",
    password: "",
  });

  const [validationErrors, setValidationErrors] = useState<Record<string, string>>({});

  const [toasts, setToasts] = useState<Toast[]>([]);
  const [toastCounter, setToastCounter] = useState(0);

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

  const loadData = async () => {
    try {
      setLoading(true);
      
      // Get schoolId from URL or auth
      let currentSchoolId = schoolId;
      if (!currentSchoolId) {
        // Try to get from URL first
        const urlParams = new URLSearchParams(window.location.search);
        currentSchoolId = urlParams.get('schoolId');
      }
      
      if (!currentSchoolId) {
        // Fallback to auth/me
        const profileRes = await api.get(`/auth/me`);
        currentSchoolId = profileRes.data?.data?.schoolId;
      }
      
      if (!currentSchoolId) {
        showToast("No school associated with your account", "error");
        setLoading(false);
        return;
      }
      
      setSchoolId(currentSchoolId);
      
      const res = await api.get(`/schools/${currentSchoolId}/tutors`);
      setTutors(res.data || []);
    } catch (err) {
      showToast("Failed to load tutors", "error");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  const handleCreateTutor = async () => {
    const errors: Record<string, string> = {};

    if (!tutorData.name.trim()) {
      errors.name = "Tutor Name is required";
    }
    if (!tutorData.email.trim()) {
      errors.email = "Email Address is required";
    }
    if (!tutorData.phone.trim()) {
      errors.phone = "Phone Number is required";
    }

    if (Object.keys(errors).length > 0) {
      setValidationErrors(errors);
      return;
    }

    try {
      setActionLoading(true);

      if (editingTutorId) {
        await api.put(`/schools/${schoolId}/tutors/${editingTutorId}`, {
          name: tutorData.name,
          email: tutorData.email,
          phone: tutorData.phone,
        });
        showToast("Tutor updated successfully");
      } else {
        const res = await api.post(`/schools/${schoolId}/tutors`, {
          name: tutorData.name,
          email: tutorData.email,
          phone: tutorData.phone,
          password: tutorData.password || undefined,
        });
        if (res.data.temporaryPassword) {
          showToast(`Tutor created! Temp password: ${res.data.temporaryPassword}`, "info");
        } else {
          showToast("Tutor created successfully");
        }
      }

      closeModal();
      loadData();
    } catch (err: any) {
      setValidationErrors({ general: err.response?.data?.message || "Failed to save tutor" });
    } finally {
      setActionLoading(false);
    }
  };

  const handleEditTutor = (tutor: Tutor) => {
    setTutorData({
      name: tutor.name,
      email: tutor.email,
      phone: tutor.phone || "",
      password: "",
    });
    setEditingTutorId(tutor.id);
    setValidationErrors({});
    setIsModalOpen(true);
  };

  const handleDeleteTutor = async () => {
    if (!deleteConfirm.id) return;

    try {
      setActionLoading(true);
      await api.delete(`/schools/${schoolId}/tutors/${deleteConfirm.id}`);
      showToast("Tutor deleted successfully");
      setDeleteConfirm({ isOpen: false, id: null, name: "" });
      loadData();
    } catch (err: any) {
      showToast(err.response?.data?.message || "Failed to delete tutor", "error");
    } finally {
      setActionLoading(false);
    }
  };

  const closeModal = () => {
    setIsModalOpen(false);
    setEditingTutorId(null);
    setTutorData({
      name: "",
      email: "",
      phone: "",
      password: "",
    });
    setShowPassword(false);
    setValidationErrors({});
  };

  if (loading) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center">
        <div className="text-center">
          <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-gray-900 mx-auto"></div>
          <p className="mt-4 text-gray-600">Loading tutors...</p>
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
            <button onClick={() => setToasts((prev) => prev.filter((t) => t.id !== toast.id))} className="text-gray-400 hover:text-gray-600">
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
                onClick={() => router.push('/schooladmin/dashboard')}
                className="flex items-center justify-center h-10 w-10 rounded-full bg-gray-800 hover:bg-gray-700 transition-colors"
              >
                <ArrowLeft className="h-5 w-5" />
              </button>
              <div>
                <h1 className="text-lg font-bold">Tutors Management</h1>
                <p className="text-sm text-gray-400">Create and manage all tutors</p>
              </div>
            </div>

            {/* Right: Action Buttons */}
            <div className="flex items-center gap-3">
              <button
                onClick={() => setIsModalOpen(true)}
                className="inline-flex items-center gap-2 rounded-lg bg-gray-800 hover:bg-gray-700 px-4 py-2.5 text-sm font-medium text-white border border-gray-700 transition-colors"
              >
                <Plus className="h-4 w-4" />
                Create Tutor
              </button>
              <button
                onClick={() => router.push(`/schooladmin/class-tutors?schoolId=${schoolId}`)}
                className="inline-flex items-center gap-2 rounded-lg bg-gray-800 hover:bg-gray-700 px-4 py-2.5 text-sm font-medium text-white border border-gray-700 transition-colors"
              >
                <Settings className="h-4 w-4" />
                Class Tutor
              </button>
            </div>
          </div>
        </div>
      </header>

      {/* Main Content */}
      <div className="mx-auto max-w-5xl px-6 py-8 sm:px-8">
        {tutors.length > 0 ? (
          <div>
            <h2 className="text-xl font-bold text-gray-900 mb-6">Created Tutors</h2>
            
            {/* Tutor Cards */}
            <div className="space-y-4">
              {tutors.map((tutor) => (
                <div
                  key={tutor.id}
                  className="bg-white rounded-xl border border-gray-200 p-5 shadow-sm"
                >
                  <div className="flex items-center justify-between">
                    {/* Tutor Info */}
                    <div>
                      <h3 className="text-base font-semibold text-gray-900 mb-1">{tutor.name}</h3>
                      <p className="text-sm text-gray-600">
                        <span className="text-gray-500">Email:</span> {tutor.email}
                      </p>
                      {tutor.phone && (
                        <p className="text-sm text-gray-600">
                          <span className="text-gray-500">Phone:</span> {tutor.phone}
                        </p>
                      )}
                    </div>

                    {/* Action Buttons */}
                    <div className="flex items-center gap-2">
                      <button
                        onClick={() => handleEditTutor(tutor)}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-gray-300 bg-white px-4 py-2 text-sm font-medium text-gray-700 hover:bg-gray-50 transition-colors"
                      >
                        <Edit className="h-4 w-4" />
                        Edit
                      </button>
                      <button
                        onClick={() => setDeleteConfirm({ isOpen: true, id: tutor.id, name: tutor.name })}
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
              <User className="h-6 w-6 text-gray-400" />
            </div>
            <h3 className="text-lg font-semibold text-gray-900 mb-2">No Tutors Yet</h3>
            <p className="text-gray-500 mb-4">Start by creating your first tutor</p>
            <button
              onClick={() => setIsModalOpen(true)}
              className="inline-flex items-center gap-2 rounded-full bg-gray-900 px-5 py-2.5 text-sm font-medium text-white shadow-lg hover:bg-gray-800"
            >
              <Plus className="h-4 w-4" />
              Create First Tutor
            </button>
          </div>
        )}
      </div>

      {/* Delete Confirmation Modal */}
      {deleteConfirm.isOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black bg-opacity-50">
          <div className="w-full max-w-sm rounded-xl bg-white p-6 shadow-lg">
            <h3 className="text-lg font-semibold text-gray-900 mb-2">Delete Tutor</h3>
            <p className="text-sm text-gray-600 mb-6">
              Are you sure you want to delete <strong>{deleteConfirm.name}</strong>? This action cannot be undone.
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
                onClick={handleDeleteTutor}
                disabled={actionLoading}
                className="flex-1 rounded-lg bg-red-600 px-4 py-2.5 text-sm font-medium text-white hover:bg-red-700 disabled:opacity-50"
              >
                {actionLoading ? "Deleting..." : "Delete"}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Create/Edit Tutor Modal */}
      {isModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black bg-opacity-50">
          <div className="w-full max-w-md rounded-xl bg-white p-6 shadow-lg">
            {/* Modal Header */}
            <div className="mb-6 flex items-center justify-between">
              <h3 className="text-lg font-semibold text-gray-900">
                {editingTutorId ? "Edit Tutor" : "Create Tutor"}
              </h3>
              <button onClick={closeModal} className="text-gray-400 hover:text-gray-600">
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="space-y-4">
              {/* Tutor Name Input */}
              <div>
                <label className="block text-sm font-medium text-gray-900 mb-2">
                  Tutor Name <span className="text-red-600">*</span>
                </label>
                <div className="relative">
                  <User className="absolute left-3 top-1/2 -translate-y-1/2 h-5 w-5 text-gray-400" />
                  <input
                    type="text"
                    value={tutorData.name}
                    onChange={(e) => {
                      setTutorData({ ...tutorData, name: e.target.value });
                      if (validationErrors.name) {
                        setValidationErrors({ ...validationErrors, name: "" });
                      }
                    }}
                    placeholder="e.g., Ms. Smith, Dr. Johnson"
                    className={`w-full pl-10 pr-4 py-3 rounded-lg border text-sm text-gray-900 placeholder-gray-400 focus:outline-none focus:ring-2 focus:ring-gray-900 focus:border-transparent ${
                      validationErrors.name ? "border-red-500" : "border-gray-300"
                    }`}
                  />
                </div>
                {validationErrors.name && (
                  <p className="mt-1 text-xs text-red-600">{validationErrors.name}</p>
                )}
              </div>

              {/* Email Address Input */}
              <div>
                <label className="block text-sm font-medium text-gray-900 mb-2">
                  Email Address <span className="text-red-600">*</span>
                </label>
                <div className="relative">
                  <Mail className="absolute left-3 top-1/2 -translate-y-1/2 h-5 w-5 text-gray-400" />
                  <input
                    type="email"
                    value={tutorData.email}
                    onChange={(e) => {
                      setTutorData({ ...tutorData, email: e.target.value });
                      if (validationErrors.email) {
                        setValidationErrors({ ...validationErrors, email: "" });
                      }
                    }}
                    placeholder="tutor@example.com"
                    className={`w-full pl-10 pr-4 py-3 rounded-lg border text-sm text-gray-900 placeholder-gray-400 focus:outline-none focus:ring-2 focus:ring-gray-900 focus:border-transparent ${
                      validationErrors.email ? "border-red-500" : "border-gray-300"
                    }`}
                  />
                </div>
                {validationErrors.email && (
                  <p className="mt-1 text-xs text-red-600">{validationErrors.email}</p>
                )}
              </div>

              {/* Phone Number Input */}
              <div>
                <label className="block text-sm font-medium text-gray-900 mb-2">
                  Phone Number <span className="text-red-600">*</span>
                </label>
                <div className="relative">
                  <Phone className="absolute left-3 top-1/2 -translate-y-1/2 h-5 w-5 text-gray-400" />
                  <input
                    type="tel"
                    value={tutorData.phone}
                    onChange={(e) => {
                      setTutorData({ ...tutorData, phone: e.target.value });
                      if (validationErrors.phone) {
                        setValidationErrors({ ...validationErrors, phone: "" });
                      }
                    }}
                    placeholder="+1 (555) 123-4567"
                    className={`w-full pl-10 pr-4 py-3 rounded-lg border text-sm text-gray-900 placeholder-gray-400 focus:outline-none focus:ring-2 focus:ring-gray-900 focus:border-transparent ${
                      validationErrors.phone ? "border-red-500" : "border-gray-300"
                    }`}
                  />
                </div>
                {validationErrors.phone && (
                  <p className="mt-1 text-xs text-red-600">{validationErrors.phone}</p>
                )}
              </div>

              {/* Password Input (only for create) */}
              {!editingTutorId && (
                <div>
                  <label className="block text-sm font-medium text-gray-900 mb-2">
                    Password
                  </label>
                  <div className="relative">
                    <input
                      type={showPassword ? "text" : "password"}
                      value={tutorData.password}
                      onChange={(e) => setTutorData({ ...tutorData, password: e.target.value })}
                      placeholder="Enter password"
                      className="w-full pl-4 pr-12 py-3 rounded-lg border border-gray-300 text-sm text-gray-900 placeholder-gray-400 focus:outline-none focus:ring-2 focus:ring-gray-900 focus:border-transparent"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword(!showPassword)}
                      className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-600"
                    >
                      {showPassword ? <EyeOff className="h-5 w-5" /> : <Eye className="h-5 w-5" />}
                    </button>
                  </div>
                </div>
              )}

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
                onClick={handleCreateTutor}
                disabled={actionLoading}
                className="flex-1 rounded-lg bg-gray-900 px-4 py-3 text-sm font-medium text-white hover:bg-gray-800 disabled:opacity-50"
              >
                {actionLoading ? "Saving..." : editingTutorId ? "Update" : "Create"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}