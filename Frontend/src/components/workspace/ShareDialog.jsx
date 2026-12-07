import { useCallback, useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { Check, Copy, Link2, Mail, Trash2 } from "lucide-react";
import { can } from "@shared/permissions.js";
import { NOTIFICATION_TYPES as T } from "@shared/notifications.js";
import { accessRequestsApi, invitationsApi, membersApi, invitesApi } from "../../api/endpoints.js";
import { errorMessage } from "../../api/client.js";
import { useBoardStore } from "../../stores/boardStore.js";
import { useAuthStore } from "../../stores/authStore.js";
import { toast } from "../../stores/toastStore.js";
import { useNotificationStore } from "../../stores/notificationStore.js";
import { relativeTime } from "../../lib/format.js";
import Modal from "../ui/Modal.jsx";
import Button from "../ui/Button.jsx";
import { Avatar, Spinner } from "../ui/Brand.jsx";

const ROLE_LABELS = { owner: "Owner", editor: "Can edit", viewer: "Can view" };
const EXPIRY_OPTIONS = [
  ["1h", "1 hour"],
  ["1d", "1 day"],
  ["7d", "7 days"],
  ["30d", "30 days"],
];

const selectClass =
  "h-10 rounded-md border border-zinc-300 bg-white px-2 text-sm text-zinc-800 focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/20";

function RoleSelect({ value, onChange, disabled, label, className = "" }) {
  return (
    <select
      aria-label={label}
      className={`${selectClass} ${className}`}
      value={value}
      disabled={disabled}
      onChange={(e) => onChange(e.target.value)}
    >
      <option value="editor">Can edit</option>
      <option value="viewer">Can view</option>
    </select>
  );
}

function Section({ title, children }) {
  return (
    <section className="space-y-2">
      <h3 className="text-xs font-semibold uppercase tracking-wide text-zinc-500">{title}</h3>
      {children}
    </section>
  );
}

// Owner: invite a registered user by email. They join after accepting.
function AddPerson({ boardId, onInvited }) {
  const [email, setEmail] = useState("");
  const [role, setRole] = useState("editor");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  const submit = async (e) => {
    e.preventDefault();
    if (!email.trim()) return;
    setLoading(true);
    setError("");
    try {
      const { message } = await invitationsApi.send(boardId, email.trim(), role);
      toast.success(message ?? "Invitation sent");
      setEmail("");
      onInvited();
    } catch (err) {
      setError(errorMessage(err, "Could not invite this person"));
    } finally {
      setLoading(false);
    }
  };

  return (
    <form onSubmit={submit} className="space-y-1.5">
      <div className="flex gap-2">
        <input
          type="email"
          aria-label="Email address"
          placeholder="Email address"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          aria-invalid={Boolean(error)}
          className={`${selectClass} min-w-0 flex-1 px-3 ${error ? "border-red-400" : ""}`}
        />
        <RoleSelect label="Role for the new collaborator" value={role} onChange={setRole} />
        <Button type="submit" loading={loading}>
          Invite
        </Button>
      </div>
      {error ? (
        <p className="text-sm text-red-600">{error}</p>
      ) : (
        <p className="text-xs text-zinc-500">
          They get a notification to accept. They need an ourSpace account; otherwise, send them an invitation link.
        </p>
      )}
    </form>
  );
}

function CopyField({ value }) {
  const inputRef = useRef(null);
  const [copied, setCopied] = useState(false);

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(value);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      inputRef.current?.select();
      toast.info("Press Ctrl+C to copy the link.");
    }
  };

  return (
    <div className="flex gap-2">
      <input
        ref={inputRef}
        readOnly
        value={value}
        aria-label="Invitation link"
        onFocus={(e) => e.target.select()}
        className={`${selectClass} min-w-0 flex-1 bg-zinc-50 px-3 font-mono text-xs`}
      />
      <Button variant="secondary" onClick={copy}>
        {copied ? <Check className="h-4 w-4" aria-hidden /> : <Copy className="h-4 w-4" aria-hidden />}
        {copied ? "Copied" : "Copy"}
      </Button>
    </div>
  );
}

// Owner: create, copy and revoke invitation links.
function InviteLinks({ boardId }) {
  const [role, setRole] = useState("viewer");
  const [expiresIn, setExpiresIn] = useState("7d");
  const [created, setCreated] = useState(null);
  const [invites, setInvites] = useState(null);
  const [loading, setLoading] = useState(false);

  const load = useCallback(async () => {
    try {
      const { invites: list } = await invitesApi.list(boardId);
      setInvites(list.filter((invite) => invite.active));
    } catch (err) {
      toast.error(errorMessage(err, "Could not load invitation links"));
      setInvites([]);
    }
  }, [boardId]);

  useEffect(() => {
    load();
  }, [load]);

  const create = async () => {
    setLoading(true);
    try {
      const result = await invitesApi.create(boardId, role, expiresIn);
      setCreated(result);
      load();
    } catch (err) {
      toast.error(errorMessage(err, "Could not create the link"));
    } finally {
      setLoading(false);
    }
  };

  const revoke = async (invite) => {
    try {
      await invitesApi.revoke(boardId, invite.id);
      if (created?.invite.id === invite.id) setCreated(null);
      setInvites((list) => list.filter((i) => i.id !== invite.id));
      toast.success("Link revoked. It no longer works.");
    } catch (err) {
      toast.error(errorMessage(err, "Could not revoke the link"));
    }
  };

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap gap-2">
        <RoleSelect label="Role granted by the link" value={role} onChange={setRole} />
        <select aria-label="Link expiry" className={selectClass} value={expiresIn} onChange={(e) => setExpiresIn(e.target.value)}>
          {EXPIRY_OPTIONS.map(([value, label]) => (
            <option key={value} value={value}>
              Expires in {label}
            </option>
          ))}
        </select>
        <Button variant="secondary" onClick={create} loading={loading}>
          <Link2 className="h-4 w-4" aria-hidden />
          Create link
        </Button>
      </div>

      {created && (
        <div className="space-y-1.5 rounded-md border border-accent/30 bg-accent/5 p-3">
          <CopyField value={created.link} />
          <p className="text-xs text-zinc-600">
            Copy it now: for security, the link is shown only once. Anyone with it can join as{" "}
            {created.invite.role === "editor" ? "an editor" : "a viewer"}.
          </p>
        </div>
      )}

      {invites === null ? (
        <Spinner label="Loading links" className="justify-start py-1" />
      ) : (
        invites.length > 0 && (
          <ul className="divide-y divide-zinc-100 rounded-md border border-zinc-200">
            {invites.map((invite) => (
              <li key={invite.id} className="flex items-center gap-3 px-3 py-2 text-sm">
                <Link2 className="h-4 w-4 shrink-0 text-zinc-400" aria-hidden />
                <span className="flex-1 text-zinc-700">
                  {ROLE_LABELS[invite.role]} · expires {relativeTime(invite.expiresAt)} · used {invite.uses}{" "}
                  {invite.uses === 1 ? "time" : "times"}
                </span>
                <button
                  type="button"
                  className="icon-btn h-8 w-8 text-zinc-500 hover:text-red-600"
                  onClick={() => revoke(invite)}
                  aria-label="Revoke link"
                  title="Revoke link"
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              </li>
            ))}
          </ul>
        )
      )}
    </div>
  );
}

// Owner: invitations not yet answered, and requests to join.
function PendingAccess({ boardId, version, onChanged }) {
  const [invitations, setInvitations] = useState(null);
  const [requests, setRequests] = useState(null);
  const [busy, setBusy] = useState(null);
  const [grantRoles, setGrantRoles] = useState({});

  const load = useCallback(async () => {
    try {
      const [invited, asked] = await Promise.all([invitationsApi.list(boardId), accessRequestsApi.list(boardId)]);
      setInvitations(invited.invitations);
      setRequests(asked.requests);
    } catch (err) {
      toast.error(errorMessage(err, "Could not load pending invitations"));
      setInvitations([]);
      setRequests([]);
    }
  }, [boardId]);

  useEffect(() => {
    load();
  }, [load, version]);

  const run = async (key, action, success) => {
    setBusy(key);
    try {
      await action();
      if (success) toast.success(success);
      await load();
      onChanged();
    } catch (err) {
      toast.error(errorMessage(err));
      load();
    } finally {
      setBusy(null);
    }
  };

  if (invitations === null) return <Spinner label="Loading pending invitations" className="justify-start py-1" />;
  if (invitations.length === 0 && requests.length === 0) return null;

  return (
    <Section title="Waiting for an answer">
      <ul className="divide-y divide-zinc-100 rounded-md border border-zinc-200">
        {requests.map((request) => {
          const role = grantRoles[request.id] ?? request.role;
          return (
            <li key={request.id} className="space-y-2 px-3 py-2.5">
              <div className="flex items-center gap-3">
                <Avatar user={{ id: request.requester.id, name: request.requester.name }} />
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-medium text-zinc-900">{request.requester.name}</p>
                  <p className="truncate text-xs text-zinc-500">
                    Asked {relativeTime(request.createdAt)} to {request.role === "editor" ? "edit" : "view"}
                  </p>
                </div>
              </div>
              {request.message && <p className="rounded bg-zinc-50 px-2 py-1.5 text-sm text-zinc-700">"{request.message}"</p>}
              <div className="flex flex-wrap items-center justify-end gap-2">
                <RoleSelect
                  label={`Role for ${request.requester.name}`}
                  value={role}
                  onChange={(value) => setGrantRoles((roles) => ({ ...roles, [request.id]: value }))}
                  className="h-8"
                />
                <Button
                  size="sm"
                  variant="secondary"
                  disabled={Boolean(busy)}
                  loading={busy === `reject:${request.id}`}
                  onClick={() => run(`reject:${request.id}`, () => accessRequestsApi.reject(request.id), "Request declined")}
                >
                  Reject
                </Button>
                <Button
                  size="sm"
                  variant="accent"
                  disabled={Boolean(busy)}
                  loading={busy === `approve:${request.id}`}
                  onClick={() =>
                    run(`approve:${request.id}`, () => accessRequestsApi.approve(request.id, role), `${request.requester.name} now has access`)
                  }
                >
                  Approve
                </Button>
              </div>
            </li>
          );
        })}
        {invitations.map((invitation) => (
          <li key={invitation.id} className="flex items-center gap-3 px-3 py-2">
            <Mail className="h-4 w-4 shrink-0 text-zinc-400" aria-hidden />
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm text-zinc-800">{invitation.invitee.name ?? invitation.invitee.email}</p>
              <p className="truncate text-xs text-zinc-500">
                Invited {relativeTime(invitation.createdAt)} · {ROLE_LABELS[invitation.role]}
              </p>
            </div>
            <Button
              size="sm"
              variant="ghost"
              disabled={Boolean(busy)}
              loading={busy === `cancel:${invitation.id}`}
              onClick={() => run(`cancel:${invitation.id}`, () => invitationsApi.cancel(boardId, invitation.id), "Invitation cancelled")}
            >
              Cancel
            </Button>
          </li>
        ))}
      </ul>
    </Section>
  );
}

function MemberRow({ member, isOwner, onRoleChange, onRemove }) {
  const [confirming, setConfirming] = useState(false);
  const manageable = isOwner && member.role !== "owner";

  return (
    <li className="flex items-center gap-3 py-2">
      <Avatar user={{ id: member.userId, name: member.name }} />
      <div className="min-w-0 flex-1">
        <p className="truncate text-sm font-medium text-zinc-900">
          {member.name}
          {member.isYou && <span className="font-normal text-zinc-500"> (you)</span>}
        </p>
        {member.email && <p className="truncate text-xs text-zinc-500">{member.email}</p>}
      </div>

      {manageable ? (
        <div className="flex items-center gap-1">
          <RoleSelect
            label={`Role for ${member.name}`}
            value={member.role}
            onChange={(role) => onRoleChange(member, role)}
            className="h-8"
          />
          {confirming ? (
            <Button size="sm" variant="danger" onClick={() => onRemove(member)} onBlur={() => setConfirming(false)}>
              Remove
            </Button>
          ) : (
            <button
              type="button"
              className="icon-btn h-8 w-8 text-zinc-500 hover:text-red-600"
              onClick={() => setConfirming(true)}
              aria-label={`Remove ${member.name}`}
              title="Remove access"
            >
              <Trash2 className="h-4 w-4" />
            </button>
          )}
        </div>
      ) : (
        <span className="text-sm text-zinc-500">{ROLE_LABELS[member.role]}</span>
      )}
    </li>
  );
}

export default function ShareDialog({ open, onClose }) {
  const navigate = useNavigate();
  const board = useBoardStore((s) => s.board);
  const isOwner = useBoardStore((s) => can(s.role, "managePermissions"));
  const userId = useAuthStore((s) => s.user?.id);
  const [members, setMembers] = useState(null);
  const [leaving, setLeaving] = useState(false);
  const [pendingVersion, setPendingVersion] = useState(0);
  const boardId = board?.id;

  const loadMembers = useCallback(async () => {
    try {
      const { members: list } = await membersApi.list(boardId);
      setMembers(list);
    } catch (err) {
      toast.error(errorMessage(err, "Could not load collaborators"));
      setMembers([]);
    }
  }, [boardId]);

  useEffect(() => {
    if (open) {
      setMembers(null);
      loadMembers();
    }
  }, [open, loadMembers]);

  // Someone answered an invitation, asked to join, or a request was decided
  // elsewhere (e.g. from the bell): refresh the lists.
  const lastEvent = useNotificationStore((s) => s.lastEvent);
  useEffect(() => {
    const n = lastEvent?.notification;
    if (!open || !n || n.boardId !== boardId) return;
    const relevant = [T.INVITATION_ACCEPTED, T.INVITATION_DECLINED, T.COLLABORATOR_JOINED, T.ACCESS_REQUESTED];
    if (relevant.includes(n.type) || lastEvent.kind === "answered" || n.action) {
      setPendingVersion((v) => v + 1);
      loadMembers();
    }
  }, [lastEvent, open, boardId, loadMembers]);

  const changeRole = async (member, role) => {
    const previous = members;
    setMembers((list) => list.map((m) => (m.userId === member.userId ? { ...m, role } : m)));
    try {
      await membersApi.setRole(boardId, member.userId, role);
      toast.success(`${member.name} ${role === "editor" ? "can now edit" : "can now only view"}`);
    } catch (err) {
      setMembers(previous);
      toast.error(errorMessage(err, "Could not change the role"));
    }
  };

  const remove = async (member) => {
    try {
      await membersApi.remove(boardId, member.userId);
      setMembers((list) => list.filter((m) => m.userId !== member.userId));
      toast.success(`${member.name} no longer has access`);
    } catch (err) {
      toast.error(errorMessage(err, "Could not remove this person"));
    }
  };

  const leave = async () => {
    setLeaving(true);
    try {
      await membersApi.remove(boardId, userId);
      toast.success("You left the board");
      navigate("/dashboard");
    } catch (err) {
      toast.error(errorMessage(err, "Could not leave the board"));
      setLeaving(false);
    }
  };

  return (
    <Modal open={open} title={isOwner ? "Share board" : "People on this board"} onClose={onClose} width="max-w-lg">
      <div className="space-y-6">
        {isOwner && (
          <>
            <Section title="Invite people">
              <AddPerson boardId={boardId} onInvited={() => setPendingVersion((v) => v + 1)} />
            </Section>
            <PendingAccess boardId={boardId} version={pendingVersion} onChanged={loadMembers} />
            <Section title="Invitation links">
              <InviteLinks boardId={boardId} />
            </Section>
          </>
        )}

        <Section title="People with access">
          {members === null ? (
            <Spinner label="Loading collaborators" className="justify-start py-2" />
          ) : (
            <ul className="max-h-64 divide-y divide-zinc-100 overflow-y-auto">
              {members.map((member) => (
                <MemberRow
                  key={member.userId}
                  member={member}
                  isOwner={isOwner}
                  onRoleChange={changeRole}
                  onRemove={remove}
                />
              ))}
            </ul>
          )}
        </Section>

        {!isOwner && (
          <div className="flex justify-end border-t border-zinc-100 pt-4">
            <Button variant="secondary" onClick={leave} loading={leaving}>
              Leave board
            </Button>
          </div>
        )}
      </div>
    </Modal>
  );
}
