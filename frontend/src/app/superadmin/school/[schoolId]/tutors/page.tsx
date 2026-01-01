"use client";

import { useState, useEffect } from "react";
import { useParams, useRouter } from "next/navigation";
import { Mail, Phone, User, Plus, Edit, Trash2, X, Eye, EyeOff, ArrowLeft, Settings } from "lucide-react";
import { api } from "@/lib/api";

interface Tutor {
  id: string;
  name: string;
  email: string;
  phone: string;
}

interface Toast {
  id: number;
  message: string;
  type: "success" | "error" | "info";
}

export default function TutorsManagementPage() {
  const params = useParams();
  const router = useRouter();
  const schoolId = params.schoolId as string;

  const [loading, setLoading] = useState(true);
  const [tutors, setTutors] = useState<Tutor[]>([]);
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [actionLoading, setActionLoading] = useState(false);

  const [tutorData, setTutorData] = useState({
    name: "",
    email: "",
    phone: "",
    password: "",
  });
  const [editingTutorId, setEditingTutorId] = useState<string | null>(null);
  const [validationErrors, setValidationErrors] = useState<Record<string, string>>({});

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

  const loadTutors = async () => {
    try {
      setLoading(true);
      const res = await api.get(`/schools/${schoolId}/tutors`);
      setTutors(res.data || []);
    } catch (err) {
      showToast("Failed to load tutors", "error");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (schoolId) {
      loadTutors();
    }
  }, [schoolId]);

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

    setValidationErrors({});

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
        const res = await api.post(`/schools/${schoolId}/tutors`, tutorData);
        showToast(`Tutor created! Password: ${res.data.temporaryPassword || "Check email"}`);
      }

      closeModal();
      loadTutors();
    } catch (err: any) {
      const errorMessage = err.response?.data?.message || "Operation failed";
      setValidationErrors({ general: errorMessage });
    } finally {
      setActionLoading(false);
    }
  };

  const handleEditTutor = (tutor: Tutor) => {
    setTutorData({
      name: tutor.name,
      email: tutor.email,
      phone: tutor.phone,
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
      loadTutors();
    } catch (err: any) {
      showToast(err.response?.data?.message || "Delete failed", "error");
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
              <h1 className="text-xl font-semibold text-gray-900">Tutors Management</h1>
              <p className="text-sm text-gray-500">Create and manage all tutors</p>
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
              Create Tutor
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
        {/* Created Tutors */}
        {tutors.length > 0 ? (
          <div>
            <h2 className="mb-4 text-2xl font-semibold text-gray-900">Created Tutors</h2>
            <div className="space-y-3">
              {tutors.map((tutor) => (
                <div key={tutor.id} className="rounded-lg border border-gray-200 bg-white p-4 shadow-sm">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-4">
                      <div className="flex h-12 w-12 items-center justify-center rounded-full bg-gray-100 text-gray-600">
                        <User className="h-6 w-6" />
                      </div>
                      <div className="flex-1">
                        <h4 className="text-base font-semibold text-gray-900">{tutor.name}</h4>
                        <div className="mt-1 flex flex-wrap gap-4">
                          <div className="flex items-center gap-1.5 text-sm text-gray-600">
                            <Mail className="h-3.5 w-3.5 text-gray-400" />
                            <span>{tutor.email || "No email"}</span>
                          </div>
                          <div className="flex items-center gap-1.5 text-sm text-gray-600">
                            <Phone className="h-3.5 w-3.5 text-gray-400" />
                            <span>{tutor.phone || "No phone"}</span>
                          </div>
                        </div>
                      </div>
                    </div>
                    <div className="flex items-center gap-2 ml-4">
                      <button
                        onClick={() => handleEditTutor(tutor)}
                        className="inline-flex items-center gap-1 rounded-lg border border-gray-300 px-3 py-2 text-sm font-medium text-gray-900 hover:bg-gray-50"
                      >
                        <Edit className="h-4 w-4" />
                        <span>Edit</span>
                      </button>
                      <button
                        onClick={() => setDeleteConfirm({ isOpen: true, id: tutor.id, name: tutor.name })}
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
            <User className="mx-auto h-10 w-10 text-gray-300" />
            <p className="mt-2 text-sm text-gray-500">No tutors created yet</p>
            <button
              onClick={() => setIsModalOpen(true)}
              className="mt-3 inline-flex items-center gap-1.5 text-sm font-medium text-gray-900 hover:text-gray-700"
            >
              <Plus className="h-4 w-4" />
              Create your first tutor
            </button>
          </div>
        )}

        {/* Create/Edit Tutor Modal */}
        {isModalOpen && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black bg-opacity-50">
            <div className="w-full max-w-md rounded-lg bg-white p-6 shadow-lg">
              <div className="mb-6 flex items-center justify-between">
                <h3 className="text-lg font-semibold text-gray-900">
                  {editingTutorId ? "Edit Tutor" : "Create Tutor"}
                </h3>
                <button onClick={closeModal} className="text-gray-500 hover:text-gray-900">
                  <X className="h-5 w-5" />
                </button>
              </div>

              <div className="space-y-4">
                {/* Tutor Name */}
                <div>
                  <label className="block text-sm font-medium text-gray-900 mb-2">
                    Tutor Name <span className="text-red-600">*</span>
                  </label>
                  <div className="relative">
                    <User className="absolute left-4 top-3 h-5 w-5 text-gray-400" />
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
                      className={`w-full pl-12 pr-4 py-2 rounded-lg border text-sm text-gray-900 placeholder-gray-500 focus:outline-none focus:ring-1 focus:ring-gray-900 ${
                        validationErrors.name ? "border-red-500" : "border-gray-300 focus:border-gray-900"
                      }`}
                    />
                  </div>
                  {validationErrors.name && <p className="mt-1 text-xs text-red-600">{validationErrors.name}</p>}
                </div>

                {/* Email */}
                <div>
                  <label className="block text-sm font-medium text-gray-900 mb-2">
                    Email Address <span className="text-red-600">*</span>
                  </label>
                  <div className="relative">
                    <Mail className="absolute left-4 top-3 h-5 w-5 text-gray-400" />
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
                      className={`w-full pl-12 pr-4 py-2 rounded-lg border text-sm text-gray-900 placeholder-gray-500 focus:outline-none focus:ring-1 focus:ring-gray-900 ${
                        validationErrors.email ? "border-red-500" : "border-gray-300 focus:border-gray-900"
                      }`}
                    />
                  </div>
                  {validationErrors.email && <p className="mt-1 text-xs text-red-600">{validationErrors.email}</p>}
                </div>

                {/* Phone */}
                <div>
                  <label className="block text-sm font-medium text-gray-900 mb-2">
                    Phone Number <span className="text-red-600">*</span>
                  </label>
                  <div className="relative">
                    <Phone className="absolute left-4 top-3 h-5 w-5 text-gray-400" />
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
                      className={`w-full pl-12 pr-4 py-2 rounded-lg border text-sm text-gray-900 placeholder-gray-500 focus:outline-none focus:ring-1 focus:ring-gray-900 ${
                        validationErrors.phone ? "border-red-500" : "border-gray-300 focus:border-gray-900"
                      }`}
                    />
                  </div>
                  {validationErrors.phone && <p className="mt-1 text-xs text-red-600">{validationErrors.phone}</p>}
                </div>

                {/* Password (only for create) */}
                {!editingTutorId && (
                  <div>
                    <label className="block text-sm font-medium text-gray-900 mb-2">Password</label>
                    <div className="relative">
                      <input
                        type={showPassword ? "text" : "password"}
                        value={tutorData.password}
                        onChange={(e) => setTutorData({ ...tutorData, password: e.target.value })}
                        placeholder="Enter password (optional)"
                        className="w-full pl-4 pr-12 py-2 rounded-lg border border-gray-300 text-sm text-gray-900 placeholder-gray-500 focus:border-gray-900 focus:outline-none focus:ring-1 focus:ring-gray-900"
                      />
                      <button
                        type="button"
                        onClick={() => setShowPassword(!showPassword)}
                        className="absolute right-4 top-3 text-gray-400 hover:text-gray-600"
                      >
                        {showPassword ? <EyeOff className="h-5 w-5" /> : <Eye className="h-5 w-5" />}
                      </button>
                    </div>
                  </div>
                )}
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
                  onClick={handleCreateTutor}
                  disabled={actionLoading}
                  className="flex-1 rounded-lg bg-gray-900 px-4 py-2 text-sm font-medium text-white hover:bg-gray-800 disabled:opacity-50"
                >
                  {actionLoading ? "Saving..." : editingTutorId ? "Update" : "Create"}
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

              <h3 className="text-lg font-semibold text-gray-900 text-center mb-2">Delete Tutor</h3>

              <p className="text-sm text-gray-600 text-center mb-6">
                Are you sure you want to delete <span className="font-semibold text-gray-900">{deleteConfirm.name}</span>?
                This will also remove all their assignments.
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
      </div>
    </div>
  );
}