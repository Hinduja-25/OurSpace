import { useEffect, useId, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import {
  Bell,
  CheckCheck,
  Circle,
  CircleDot,
  KeyRound,
  Mail,
  ShieldCheck,
  ShieldX,
  Trash2,
  UserCheck,
  UserCog,
  UserMinus,
  UserPlus,
  UserX,
  X,
} from "lucide-react";
import { NOTIFICATION_TYPES as T, describeNotification, notificationLink } from "@shared/notifications.js";
import { errorMessage } from "../../api/client.js";
import { useNotificationStore } from "../../stores/notificationStore.js";
import { toast } from "../../stores/toastStore.js";
import { badgeText } from "../../lib/notifications.js";
import { cn, relativeTime } from "../../lib/format.js";
import Button from "../ui/Button.jsx";
import { Spinner } from "../ui/Brand.jsx";

const ICONS = {
  [T.INVITATION_RECEIVED]: Mail,
  [T.INVITATION_ACCEPTED]: UserCheck,
  [T.INVITATION_DECLINED]: UserX,
  [T.COLLABORATOR_JOINED]: UserPlus,
  [T.ACCESS_REQUESTED]: KeyRound,
  [T.ACCESS_APPROVED]: ShieldCheck,
  [T.ACCESS_REJECTED]: ShieldX,
  [T.ROLE_CHANGED]: UserCog,
  [T.MEMBER_REMOVED]: UserMinus,
  [T.BOARD_DELETED]: Trash2,
};

const STATUS_LABELS = {
  accepted: "Accepted",
  declined: "Declined",
  approved: "Approved",
  rejected: "Declined",
  cancelled: "No longer available",
};

// Accept / Decline, or Approve / Reject, while the action is open.
function ActionButtons({ notification, onAnswered }) {
  const respond = useNotificationStore((s) => s.respond);
  const busy = useNotificationStore((s) => s.responding[notification.id]);
  const { kind, status } = notification.action;

  if (status !== "pending") {
    return <p className="mt-1.5 text-xs font-medium text-zinc-500">{STATUS_LABELS[status] ?? status}</p>;
  }

  const answer = async (choice) => {
    try {
      const result = await respond(notification, choice);
      onAnswered(notification, choice, result);
    } catch (error) {
      toast.error(errorMessage(error, "Could not complete this. Please try again."));
    }
  };

  const [yes, no] = kind === "invitation" ? ["accept", "decline"] : ["approve", "reject"];

  return (
    <div className="mt-2 flex gap-2">
      <Button size="sm" variant="accent" loading={busy === yes} disabled={Boolean(busy)} onClick={() => answer(yes)}>
        {kind === "invitation" ? "Accept" : "Approve"}
      </Button>
      <Button size="sm" variant="secondary" loading={busy === no} disabled={Boolean(busy)} onClick={() => answer(no)}>
        {kind === "invitation" ? "Decline" : "Reject"}
      </Button>
    </div>
  );
}

function NotificationItem({ notification, onOpen, onAnswered }) {
  const markRead = useNotificationStore((s) => s.markRead);
  const remove = useNotificationStore((s) => s.remove);
  const { title, body } = describeNotification(notification);
  const link = notificationLink(notification);
  const Icon = ICONS[notification.type] ?? Bell;
  const ReadIcon = notification.read ? Circle : CircleDot;

  return (
    <li className={cn("group relative flex gap-3 px-4 py-3", !notification.read && "bg-accent/5")}>
      <span
        className={cn(
          "mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-full",
          notification.read ? "bg-zinc-100 text-zinc-500" : "bg-accent/10 text-accent"
        )}
        aria-hidden
      >
        <Icon className="h-4 w-4" />
      </span>

      <div className="min-w-0 flex-1">
        <button
          type="button"
          onClick={() => onOpen(notification, link)}
          className={cn(
            "block w-full text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/30 rounded-sm",
            !link && "cursor-default"
          )}
        >
          <p className={cn("text-sm text-zinc-900", !notification.read && "font-semibold")}>{title}</p>
          {body && <p className="mt-0.5 line-clamp-2 text-sm text-zinc-600">{body}</p>}
          <p className="mt-1 text-xs text-zinc-500">
            <time dateTime={notification.occurredAt}>{relativeTime(notification.occurredAt)}</time>
          </p>
        </button>
        {notification.action && <ActionButtons notification={notification} onAnswered={onAnswered} />}
      </div>

      <div className="flex shrink-0 flex-col gap-1 opacity-100 sm:opacity-0 sm:group-focus-within:opacity-100 sm:group-hover:opacity-100">
        <button
          type="button"
          className="icon-btn h-7 w-7 text-zinc-500"
          onClick={() => markRead(notification.id, !notification.read)}
          aria-label={notification.read ? "Mark as unread" : "Mark as read"}
          title={notification.read ? "Mark as unread" : "Mark as read"}
        >
          <ReadIcon className="h-3.5 w-3.5" />
        </button>
        <button
          type="button"
          className="icon-btn h-7 w-7 text-zinc-500 hover:text-red-600"
          onClick={() => remove(notification.id)}
          aria-label="Delete notification"
          title="Delete"
        >
          <Trash2 className="h-3.5 w-3.5" />
        </button>
      </div>
    </li>
  );
}

function NotificationPanel({ id, onClose }) {
  const navigate = useNavigate();
  const items = useNotificationStore((s) => s.items);
  const status = useNotificationStore((s) => s.status);
  const unreadCount = useNotificationStore((s) => s.unreadCount);
  const nextCursor = useNotificationStore((s) => s.nextCursor);
  const loadingMore = useNotificationStore((s) => s.loadingMore);
  const { load, loadMore, markAllRead, markRead } = useNotificationStore.getState();

  const open = (notification, link) => {
    if (!notification.read) markRead(notification.id, true);
    if (link) {
      onClose();
      navigate(link);
    }
  };

  const answered = (notification, choice, result) => {
    if (choice === "accept") {
      toast.success(result?.message ?? "You joined the board");
      onClose();
      navigate(`/b/${result?.boardId ?? notification.boardId}`);
    } else if (choice === "approve") {
      toast.success(result?.message ?? "Access granted");
    } else {
      toast.info(choice === "decline" ? "Invitation declined" : "Request declined");
    }
  };

  return (
    <div
      id={id}
      role="dialog"
      aria-label="Notifications"
      className={cn(
        "fixed inset-x-2 top-14 z-50 flex max-h-[calc(100dvh-4.5rem)] flex-col overflow-hidden rounded-lg border border-zinc-200 bg-white shadow-xl",
        "sm:absolute sm:inset-x-auto sm:right-0 sm:top-full sm:mt-2 sm:max-h-[70vh] sm:w-96"
      )}
    >
      <div className="flex items-center justify-between gap-2 border-b border-zinc-100 px-4 py-2.5">
        <h2 className="text-sm font-semibold text-zinc-900">Notifications</h2>
        <div className="flex items-center gap-1">
          <Button size="sm" variant="ghost" onClick={markAllRead} disabled={unreadCount === 0}>
            <CheckCheck className="h-4 w-4" aria-hidden />
            Mark all read
          </Button>
          <button type="button" className="icon-btn h-8 w-8 sm:hidden" onClick={onClose} aria-label="Close notifications">
            <X className="h-4 w-4" />
          </button>
        </div>
      </div>

      <div className="flex-1 overflow-y-auto overscroll-contain">
        {status === "loading" || status === "idle" ? (
          <Spinner label="Loading notifications" className="py-8" />
        ) : status === "error" ? (
          <div className="flex flex-col items-center gap-2 px-6 py-8 text-center">
            <p className="text-sm text-zinc-600">Couldn't load notifications.</p>
            <Button size="sm" variant="secondary" onClick={load}>
              Try again
            </Button>
          </div>
        ) : items.length === 0 ? (
          <div className="flex flex-col items-center gap-2 px-6 py-10 text-center">
            <Bell className="h-6 w-6 text-zinc-300" aria-hidden />
            <p className="text-sm font-medium text-zinc-700">You're all caught up</p>
            <p className="text-xs text-zinc-500">Invitations, access requests and changes to your boards show up here.</p>
          </div>
        ) : (
          <>
            <ul className="divide-y divide-zinc-100">
              {items.map((notification) => (
                <NotificationItem key={notification.id} notification={notification} onOpen={open} onAnswered={answered} />
              ))}
            </ul>
            {nextCursor && (
              <div className="border-t border-zinc-100 p-2 text-center">
                <Button size="sm" variant="ghost" onClick={loadMore} loading={loadingMore}>
                  Show older
                </Button>
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
}

// The bell in the header: unread badge plus the notification panel
// (a dropdown on larger screens, a full-width sheet on phones).
export default function NotificationBell() {
  const [open, setOpen] = useState(false);
  const unreadCount = useNotificationStore((s) => s.unreadCount);
  const ref = useRef(null);
  const panelId = useId();

  useEffect(() => {
    if (!open) return undefined;
    const onPointer = (e) => {
      if (!ref.current?.contains(e.target)) setOpen(false);
    };
    const onKey = (e) => {
      if (e.key === "Escape") setOpen(false);
    };
    document.addEventListener("pointerdown", onPointer);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", onPointer);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  const label = unreadCount > 0 ? `Notifications, ${unreadCount} unread` : "Notifications";

  return (
    <div ref={ref} className="relative">
      <button
        type="button"
        className="icon-btn relative h-8 w-8"
        onClick={() => setOpen((value) => !value)}
        aria-label={label}
        title="Notifications"
        aria-expanded={open}
        aria-controls={open ? panelId : undefined}
      >
        <Bell className="h-4 w-4" aria-hidden />
        {unreadCount > 0 && (
          <span
            className="absolute -right-0.5 -top-0.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-red-600 px-1 text-[10px] font-semibold leading-none text-white"
            aria-hidden
          >
            {badgeText(unreadCount)}
          </span>
        )}
      </button>
      {open && <NotificationPanel id={panelId} onClose={() => setOpen(false)} />}
    </div>
  );
}
