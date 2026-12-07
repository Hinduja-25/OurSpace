import { useCallback, useEffect, useState } from "react";
import { Clock } from "lucide-react";
import { accessRequestsApi } from "../../api/endpoints.js";
import { errorCode, errorMessage } from "../../api/client.js";
import { toast } from "../../stores/toastStore.js";
import { relativeTime } from "../../lib/format.js";
import Button from "../ui/Button.jsx";
import { Spinner } from "../ui/Brand.jsx";

const MAX_MESSAGE = 300;

const fieldClass =
  "rounded-md border border-zinc-300 bg-white px-3 text-sm text-zinc-800 focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/20";

// Shown on a board the user cannot open: ask the owner for access, or see
// what happened to an earlier request. `onAccess` runs if access turns out
// to be granted already.
export default function RequestAccess({ boardId, onAccess }) {
  const [state, setState] = useState(null); // { request, retryAfter } from the server
  const [role, setRole] = useState("viewer");
  const [message, setMessage] = useState("");
  const [sending, setSending] = useState(false);
  const [notice, setNotice] = useState("");

  const load = useCallback(async () => {
    try {
      const result = await accessRequestsApi.mine(boardId);
      if (result.hasAccess) onAccess();
      else setState(result);
    } catch {
      setState({ request: null, retryAfter: null });
    }
  }, [boardId, onAccess]);

  useEffect(() => {
    load();
  }, [load]);

  const send = async (e) => {
    e.preventDefault();
    setSending(true);
    setNotice("");
    try {
      const { request, message: text } = await accessRequestsApi.request(boardId, { role, message: message.trim() });
      setState({ request, retryAfter: null });
      toast.success(text ?? "Request sent");
    } catch (err) {
      const code = errorCode(err);
      if (code === "ALREADY_MEMBER") onAccess();
      else if (code === "ACCESS_REQUEST_COOLDOWN") load();
      else setNotice(errorMessage(err, "Could not send the request"));
    } finally {
      setSending(false);
    }
  };

  const withdraw = async () => {
    setSending(true);
    try {
      await accessRequestsApi.withdraw(boardId);
      toast.info("Request withdrawn");
      await load();
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setSending(false);
    }
  };

  if (!state) return <Spinner label="Checking for an earlier request" className="py-2" />;

  const { request, retryAfter } = state;

  if (request?.status === "pending") {
    return (
      <div className="w-full max-w-sm space-y-3 rounded-lg border border-zinc-200 bg-white p-4 text-left">
        <p className="flex items-center gap-2 text-sm font-medium text-zinc-900">
          <Clock className="h-4 w-4 text-accent" aria-hidden />
          Request sent {relativeTime(request.createdAt)}
        </p>
        <p className="text-sm text-zinc-600">
          You'll get a notification when the owner answers. This page opens the board as soon as they approve.
        </p>
        <Button variant="secondary" size="sm" onClick={withdraw} loading={sending}>
          Withdraw request
        </Button>
      </div>
    );
  }

  if (retryAfter) {
    return (
      <p className="max-w-sm text-sm text-zinc-600">
        The owner declined your last request. You can ask again {relativeTime(retryAfter)}.
      </p>
    );
  }

  return (
    <form onSubmit={send} className="w-full max-w-sm space-y-3 rounded-lg border border-zinc-200 bg-white p-4 text-left">
      <div className="space-y-1">
        <label htmlFor="access-role" className="text-sm font-medium text-zinc-800">
          Ask the owner for access
        </label>
        <select
          id="access-role"
          value={role}
          onChange={(e) => setRole(e.target.value)}
          className={`${fieldClass} h-10 w-full`}
        >
          <option value="viewer">I want to view</option>
          <option value="editor">I want to edit</option>
        </select>
      </div>
      <div className="space-y-1">
        <label htmlFor="access-message" className="text-sm text-zinc-700">
          Message <span className="text-zinc-400">(optional)</span>
        </label>
        <textarea
          id="access-message"
          rows={3}
          maxLength={MAX_MESSAGE}
          value={message}
          onChange={(e) => setMessage(e.target.value)}
          placeholder="Say who you are or why you need it"
          className={`${fieldClass} w-full resize-none py-2`}
        />
      </div>
      {notice && <p className="text-sm text-red-600">{notice}</p>}
      <Button type="submit" variant="accent" loading={sending} className="w-full">
        Request access
      </Button>
    </form>
  );
}
