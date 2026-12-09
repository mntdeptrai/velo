import { useState, type FormEvent } from 'react';
import { KeyRound, Plus, Shield, Trash2, UserCheck, UserX } from 'lucide-react';
import { api } from '../api/client';
import { useAuthStore } from '../stores/auth.store';
import { useWorkspaceStore } from '../stores/workspace.store';
import type { SystemRole, User } from '../types/domain';
import { formatShortDate } from '../lib/workspace';

export function StaffPage() {
  const { user: currentUser } = useAuthStore();
  const { users, refreshUsers } = useWorkspaceStore();
  const [modalOpen, setModalOpen] = useState(false);
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [systemRole, setSystemRole] = useState<SystemRole>('staff');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [resetTarget, setResetTarget] = useState<User | null>(null);
  const [resetPasswordValue, setResetPasswordValue] = useState('');
  const [resetSubmitting, setResetSubmitting] = useState(false);
  const [resetError, setResetError] = useState<string | null>(null);

  const handleCreate = async (e: FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setError(null);
    try {
      await api.createUser({
        fullName: fullName.trim(),
        email: email.trim(),
        password,
        systemRole,
      });
      await refreshUsers();
      setFullName('');
      setEmail('');
      setPassword('');
      setSystemRole('staff');
      setModalOpen(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không thể tạo nhân viên');
    } finally {
      setSubmitting(false);
    }
  };

  const handleToggleActive = async (userId: string, isActive: boolean) => {
    setActionError(null);
    try {
      await api.updateUser(userId, { isActive: !isActive });
      await refreshUsers();
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Không thể cập nhật trạng thái nhân sự');
    }
  };

  const handleResetPassword = async (e: FormEvent) => {
    e.preventDefault();
    if (!resetTarget) return;
    setResetSubmitting(true);
    setResetError(null);
    try {
      await api.resetUserPassword(resetTarget.id, resetPasswordValue);
      setResetTarget(null);
      setResetPasswordValue('');
    } catch (err) {
      setResetError(err instanceof Error ? err.message : 'Không thể đặt lại mật khẩu');
    } finally {
      setResetSubmitting(false);
    }
  };

  const handleDeleteUser = async (target: User) => {
    if (!window.confirm(`Xóa tài khoản ${target.fullName} (${target.email})?`)) return;
    setActionError(null);
    try {
      await api.deleteUser(target.id);
      await refreshUsers();
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Không thể xóa tài khoản');
    }
  };

  return (
    <div className="h-full overflow-y-auto bg-slate-50 p-4 sm:p-6">
      <div className="mb-6 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-[20px] font-semibold tracking-tight text-slate-900">
            Quản lý Nhân sự
          </h1>
          <p className="text-[14px] text-slate-500">
            Tạo tài khoản nhân viên, phân quyền hệ thống và khóa/mở quyền truy cập
          </p>
        </div>
        <button
          type="button"
          onClick={() => setModalOpen(true)}
          className="inline-flex shrink-0 items-center justify-center gap-1.5 rounded-lg bg-indigo-600 px-4 py-2 text-[14px] font-medium text-white shadow-xs hover:bg-indigo-700"
        >
          <Plus className="h-4 w-4" />
          Tạo nhân viên
        </button>
      </div>

      {actionError && (
        <div className="mb-4 rounded-lg border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-[13px] text-rose-700">
          {actionError}
        </div>
      )}

      <div className="overflow-hidden rounded-xl border border-slate-200/90 bg-white shadow-xs">
        <div className="overflow-x-auto">
          <table className="w-full min-w-[680px] text-left text-[14px] font-normal">
            <thead className="border-b border-slate-200 bg-slate-50 text-[12px] font-semibold uppercase tracking-wider text-slate-500">
              <tr>
                <th className="px-4 py-3">Họ tên</th>
                <th className="px-4 py-3">Tài khoản</th>
                <th className="px-4 py-3">Vai trò hệ thống</th>
                <th className="px-4 py-3">Trạng thái</th>
                <th className="px-4 py-3">Ngày tạo</th>
                <th className="px-4 py-3 text-right">Thao tác</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {users.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-4 py-8 text-center text-slate-400">
                    Chưa có dữ liệu nhân sự.
                  </td>
                </tr>
              ) : (
                users.map((u) => {
                  const isSelf = u.id === currentUser?.id;
                  return (
                    <tr key={u.id} className="hover:bg-slate-50">
                      <td className="px-4 py-3 font-medium text-slate-900">{u.fullName}</td>
                      <td className="px-4 py-3 text-slate-600">{u.email}</td>
                      <td className="px-4 py-3">
                        <span
                          className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[12px] font-medium ${
                            u.systemRole === 'boss'
                              ? 'bg-amber-100 text-amber-800'
                              : 'bg-slate-100 text-slate-700'
                          }`}
                        >
                          {u.systemRole === 'boss' && <Shield className="h-3 w-3" />}
                          {u.systemRole === 'boss' ? 'Boss / Admin' : 'Staff'}
                        </span>
                      </td>
                      <td className="px-4 py-3">
                        <span
                          className={`rounded-full px-2.5 py-0.5 text-[12px] font-medium ${
                            u.isActive
                              ? 'bg-emerald-100 text-emerald-700'
                              : 'bg-rose-100 text-rose-700'
                          }`}
                        >
                          {u.isActive ? 'Hoạt động' : 'Đã thu hồi'}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-slate-500 tabular-nums">
                        {formatShortDate(u.createdAt)}
                      </td>
                      <td className="px-4 py-3 text-right">
                        <div className="inline-flex items-center justify-end gap-1.5">
                          <button
                            type="button"
                            onClick={() => {
                              setResetTarget(u);
                              setResetPasswordValue('');
                              setResetError(null);
                            }}
                            className="inline-flex items-center gap-1 rounded-md border border-slate-200 px-2.5 py-1 text-[12px] font-medium text-slate-700 hover:bg-slate-100"
                          >
                            <KeyRound className="h-3.5 w-3.5 text-indigo-600" />
                            Đặt lại MK
                          </button>

                          <button
                            type="button"
                            disabled={isSelf}
                            title={isSelf ? 'Không thể thu hồi tài khoản đang đăng nhập' : undefined}
                            onClick={() => void handleToggleActive(u.id, u.isActive)}
                            className="inline-flex items-center gap-1 rounded-md border border-slate-200 px-2.5 py-1 text-[12px] font-medium text-slate-700 hover:bg-slate-100 disabled:cursor-not-allowed disabled:opacity-40"
                          >
                            {u.isActive ? (
                              <>
                                <UserX className="h-3.5 w-3.5 text-amber-600" />
                                Thu hồi
                              </>
                            ) : (
                              <>
                                <UserCheck className="h-3.5 w-3.5 text-emerald-600" />
                                Khôi phục
                              </>
                            )}
                          </button>

                          <button
                            type="button"
                            disabled={isSelf}
                            title={isSelf ? 'Không thể tự xóa tài khoản của chính mình' : 'Xóa tài khoản'}
                            onClick={() => void handleDeleteUser(u)}
                            className="inline-flex items-center rounded-md border border-rose-200 p-1.5 text-rose-600 hover:bg-rose-50 disabled:cursor-not-allowed disabled:opacity-40"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/40 p-4">
          <div className="max-h-[90dvh] w-full max-w-md overflow-y-auto rounded-2xl border border-slate-200 bg-white p-6 shadow-xl">
            <h2 className="text-[18px] font-semibold text-slate-900">Tạo tài khoản nhân viên</h2>
            <form onSubmit={handleCreate} className="mt-4 space-y-3.5">
              <div>
                <label className="mb-1 block text-[12px] font-semibold text-slate-600">Họ tên</label>
                <input
                  required
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-[14px] outline-none focus:border-indigo-600"
                />
              </div>
              <div>
                <label className="mb-1 block text-[12px] font-semibold text-slate-600">
                  Tài khoản (Username / Email)
                </label>
                <input
                  type="text"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="nguyenvana hoặc name@company.com"
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-[14px] outline-none focus:border-indigo-600"
                />
              </div>
              <div>
                <label className="mb-1 block text-[12px] font-semibold text-slate-600">
                  Mật khẩu ban đầu
                </label>
                <input
                  type="password"
                  required
                  minLength={6}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-[14px] outline-none focus:border-indigo-600"
                />
              </div>
              <div>
                <label className="mb-1 block text-[12px] font-semibold text-slate-600">
                  Vai trò hệ thống
                </label>
                <select
                  value={systemRole}
                  onChange={(e) => setSystemRole(e.target.value as SystemRole)}
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-[14px] outline-none focus:border-indigo-600"
                >
                  <option value="staff">Staff (Dev, BA, QA, Sale)</option>
                  <option value="boss">Boss / Admin</option>
                </select>
              </div>
              {error && (
                <div className="rounded-lg bg-rose-50 px-3 py-2 text-[13px] text-rose-700">
                  {error}
                </div>
              )}
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="rounded-lg border border-slate-200 px-3.5 py-2 text-[13px] font-medium text-slate-600 hover:bg-slate-100"
                >
                  Hủy
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="rounded-lg bg-indigo-600 px-4 py-2 text-[13px] font-medium text-white hover:bg-indigo-700 disabled:opacity-50"
                >
                  {submitting ? 'Đang tạo...' : 'Tạo tài khoản'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
      {resetTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/40 p-4">
          <div className="max-h-[90dvh] w-full max-w-sm overflow-y-auto rounded-2xl border border-slate-200 bg-white p-6 shadow-xl">
            <h2 className="text-[18px] font-semibold text-slate-900">Đặt lại mật khẩu</h2>
            <p className="mt-1 text-[13px] text-slate-500">
              {resetTarget.fullName} ({resetTarget.email})
            </p>
            <form onSubmit={handleResetPassword} className="mt-4 space-y-3.5">
              <div>
                <label className="mb-1 block text-[12px] font-semibold text-slate-600">
                  Mật khẩu mới (tối thiểu 6 ký tự)
                </label>
                <input
                  type="password"
                  required
                  minLength={6}
                  value={resetPasswordValue}
                  onChange={(e) => setResetPasswordValue(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-[14px] outline-none focus:border-indigo-600"
                />
              </div>
              {resetError && (
                <div className="rounded-lg bg-rose-50 px-3 py-2 text-[13px] text-rose-700">
                  {resetError}
                </div>
              )}
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setResetTarget(null)}
                  className="rounded-lg border border-slate-200 px-3.5 py-2 text-[13px] font-medium text-slate-600 hover:bg-slate-100"
                >
                  Hủy
                </button>
                <button
                  type="submit"
                  disabled={resetSubmitting}
                  className="rounded-lg bg-indigo-600 px-4 py-2 text-[13px] font-medium text-white hover:bg-indigo-700 disabled:opacity-50"
                >
                  {resetSubmitting ? 'Đang lưu...' : 'Xác nhận'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
