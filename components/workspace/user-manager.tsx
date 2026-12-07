"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import Link from "next/link";
import { Search } from "lucide-react";

import { describeError, send, useResource } from "./api";
import { formatDate, roleLabels, type ManagedUser, type WorkspaceRole } from "./models";
import { useWorkspaceUser } from "./shell";
import { EmptyState, ErrorBanner, LoadingState, PageTitle } from "./ui";

const statuses = { all: "전체", active: "이용 중", unverified: "인증 대기", suspended: "정지" };
type Status = keyof typeof statuses;
type UserList = { users: ManagedUser[]; page: number; pageCount: number; total: number };

export function UserManager() {
  const user = useWorkspaceUser();
  if (user.role !== "admin") {
    return <div className="ws-panel"><EmptyState title="관리자만 사용자를 관리할 수 있습니다"
      action={<Link href="/workspace" className="ws-button">작업 공간으로 돌아가기</Link>} /></div>;
  }
  return <Users />;
}

function Users() {
  const [search, setSearch] = useState("");
  const [filters, setFilters] = useState({ q: "", status: "all" as Status, role: "all", page: 1 });
  const [editing, setEditing] = useState<ManagedUser>();
  const [notice, setNotice] = useState("");
  const params = new URLSearchParams({ ...filters, page: String(filters.page) });
  const { data, error, loading, reload } = useResource<UserList>(`/api/users?${params}`);

  useEffect(() => {
    const timer = setTimeout(() => setFilters((previous) => ({ ...previous, q: search.trim(), page: 1 })), 300);
    return () => clearTimeout(timer);
  }, [search]);

  return <>
    <PageTitle title="사용자 관리">가입한 계정의 정보와 이용 상태를 관리하세요.</PageTitle>
    {notice && <div className="ws-banner" role="status">{notice}</div>}
    {editing && <UserForm key={editing.id} user={editing} onCancel={() => setEditing(undefined)}
      onSave={(message) => {
        setEditing(undefined);
        setNotice(message);
        reload();
        window.scrollTo(0, 0);
      }} />}
    {!editing && <section className="ws-panel" aria-label="사용자 목록">
      <div className="ws-toolbar">
        <span className="ws-toolbar-count">{data ? `${data.total}명` : "사용자"}</span>
        <div className="ws-filters">
          <label className="ws-search">
            <Search size={16} aria-hidden />
            <span className="ws-sr-only">사용자 검색</span>
            <input type="search" maxLength={100} placeholder="이름 또는 이메일 검색" value={search}
              onChange={(event) => setSearch(event.target.value)} />
          </label>
          <label className="ws-select">
            <span className="ws-sr-only">상태 필터</span>
            <select value={filters.status} onChange={(event) => setFilters((previous) => ({
              ...previous, status: event.target.value as Status, page: 1,
            }))}>
              {Object.entries(statuses).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
            </select>
          </label>
          <label className="ws-select">
            <span className="ws-sr-only">역할 필터</span>
            <select value={filters.role} onChange={(event) => setFilters((previous) => ({
              ...previous, role: event.target.value, page: 1,
            }))}>
              <option value="all">전체 역할</option>
              {Object.entries(roleLabels).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
            </select>
          </label>
        </div>
      </div>
      {loading && <LoadingState />}
      {error && <ErrorBanner message={error} retry={reload} />}
      {data && data.users.length === 0 && <EmptyState title="조건에 맞는 사용자가 없습니다" detail="검색어나 필터를 바꿔 보세요." />}
      {!!data?.users.length && <div className="ws-table-wrap">
        <table className="ws-table">
          <thead><tr>
            <th scope="col">이름</th><th scope="col">역할</th><th scope="col">상태</th>
            <th scope="col">제보 수</th><th scope="col">가입일</th><th scope="col">관리</th>
          </tr></thead>
          <tbody>{data.users.map((user) => <tr key={user.id}>
            <td data-label="이름">{user.displayName} {user.isSelf && <span className="ws-badge">나</span>}
              <span className="ws-table-secondary">{user.email}</span></td>
            <td data-label="역할">{roleLabels[user.role]}</td>
            <td data-label="상태"><UserBadge user={user} /></td>
            <td data-label="제보 수">{user.reportCount}</td>
            <td data-label="가입일"><time dateTime={user.createdAt}>{formatDate(user.createdAt)}</time></td>
            <td data-label="관리"><button type="button" className="ws-button ws-button-small" onClick={() => {
              setEditing(user);
              setNotice("");
            }}>관리<span className="ws-sr-only"> · {user.displayName}</span></button></td>
          </tr>)}</tbody>
        </table>
      </div>}
      {data && <nav className="ws-pagination" aria-label="페이지 이동">
        <button type="button" className="ws-button ws-button-small" disabled={data.page === 1}
          onClick={() => setFilters((previous) => ({ ...previous, page: data.page - 1 }))}>이전</button>
        <span className="ws-muted">{data.page} / {data.pageCount} 쪽</span>
        <button type="button" className="ws-button ws-button-small" disabled={data.page === data.pageCount}
          onClick={() => setFilters((previous) => ({ ...previous, page: data.page + 1 }))}>다음</button>
      </nav>}
    </section>}
  </>;
}

function UserBadge({ user }: { user: ManagedUser }) {
  const status = user.suspended ? "suspended" : user.emailVerified ? "active" : "unverified";
  return <span className="ws-badge" data-status={status === "active" ? "success" : status}>{statuses[status]}</span>;
}

function UserForm({ user, onCancel, onSave }: {
  user: ManagedUser;
  onCancel: () => void;
  onSave: (message: string) => void;
}) {
  const [displayName, setDisplayName] = useState(user.displayName);
  const [role, setRole] = useState<WorkspaceRole>(user.role);
  const [reason, setReason] = useState("");
  const [confirmation, setConfirmation] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const pending = useRef(false);

  async function act(method: "PATCH" | "DELETE", data: object | undefined, message: string) {
    if (pending.current) return;
    pending.current = true;
    setSaving(true);
    setError("");
    try {
      await send(`/api/users/${user.id}`, method, data);
      onSave(message);
    } catch (error) {
      setError(describeError(error));
    } finally {
      pending.current = false;
      setSaving(false);
    }
  }

  function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    void act("PATCH", { displayName: displayName.trim(), ...(!user.isSelf ? { role } : {}) }, "정보를 저장했습니다.");
  }

  return <div className="ws-form ws-narrow">
    <div className="ws-row-actions"><button type="button" className="ws-button" disabled={saving} onClick={onCancel}>목록으로</button></div>
    {error && <ErrorBanner message={error} />}
    <section className="ws-panel ws-section" aria-labelledby="user-info-title">
      <h2 id="user-info-title">계정 정보</h2>
      <form className="ws-form" onSubmit={save}>
        <div className="ws-field-grid">
          <label className="ws-field"><span>표시 이름</span>
            <input required minLength={1} maxLength={80} value={displayName} disabled={saving}
              onChange={(event) => setDisplayName(event.target.value)} /></label>
          <label className="ws-field"><span>역할</span>
            <select value={role} disabled={saving || user.isSelf} onChange={(event) => setRole(event.target.value as WorkspaceRole)}>
              {Object.entries(roleLabels).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
            </select></label>
          <label className="ws-field"><span>이메일</span><input readOnly value={user.email} /></label>
          <label className="ws-field"><span>가입일</span><input readOnly value={formatDate(user.createdAt, true)} /></label>
        </div>
        <div className="ws-form-actions">
          {!user.emailVerified && <button type="button" className="ws-button" disabled={saving}
            onClick={() => void act("PATCH", { verifyEmail: true }, "이메일 인증을 처리했습니다.")}>이메일 인증 처리</button>}
          <button type="submit" className="ws-button ws-button-primary" disabled={saving || !displayName.trim()}>정보 저장</button>
        </div>
      </form>
    </section>
    {user.isSelf ? <p className="ws-muted">본인 계정은 정지하거나 삭제할 수 없습니다.</p> : <>
      <section className="ws-panel ws-section" aria-labelledby="user-suspension-title">
        <h2 id="user-suspension-title">이용 정지</h2>
        <p className="ws-help">정지하면 바로 로그아웃되고 다시 로그인할 수 없습니다.</p>
        {user.suspended ? <>
          <p className="ws-muted">정지일: {user.suspendedAt ? formatDate(user.suspendedAt, true) : "—"}</p>
          <p className="ws-muted">정지 사유: {user.suspendedReason || "입력된 사유가 없습니다."}</p>
          <div className="ws-form-actions"><button type="button" className="ws-button" disabled={saving}
            onClick={() => void act("PATCH", { suspended: false }, "계정 정지를 해제했습니다.")}>정지 해제</button></div>
        </> : <>
          <label className="ws-field"><span>정지 사유 (선택)</span>
            <textarea rows={3} maxLength={500} value={reason} disabled={saving} onChange={(event) => setReason(event.target.value)} /></label>
          <div className="ws-form-actions"><button type="button" className="ws-button ws-button-danger" disabled={saving}
            onClick={() => void act("PATCH", { suspended: true, suspendedReason: reason.trim() }, "계정을 정지했습니다.")}>이용 정지</button></div>
        </>}
      </section>
      <section className="ws-panel ws-section" aria-labelledby="user-delete-title">
        <h2 id="user-delete-title">계정 삭제</h2>
        <p className="ws-help">제보·댓글 기록이 있으면 기록은 남기고 이름과 이메일만 지웁니다. 되돌릴 수 없습니다.</p>
        <label className="ws-field"><span>삭제하려면 사용자의 이메일을 입력하세요</span>
          <input value={confirmation} disabled={saving} autoComplete="off" spellCheck={false}
            onChange={(event) => setConfirmation(event.target.value)} /></label>
        <div className="ws-form-actions"><button type="button" className="ws-button ws-button-danger"
          disabled={saving || confirmation !== user.email} onClick={() => {
            if (confirmation === user.email) void act("DELETE", undefined, "계정을 삭제했습니다.");
          }}>계정 삭제</button></div>
      </section>
    </>}
  </div>;
}
