import { useEffect, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { invitesApi } from "../api/endpoints.js";
import { errorMessage } from "../api/client.js";
import { Logo, Spinner } from "../components/ui/Brand.jsx";
import Button from "../components/ui/Button.jsx";

const ROLE_TEXT = {
  editor: "edit",
  viewer: "view",
};

export default function JoinPage() {
  const { token } = useParams();
  const navigate = useNavigate();
  const [invite, setInvite] = useState(null);
  const [error, setError] = useState("");
  const [joining, setJoining] = useState(false);

  useEffect(() => {
    document.title = "Join board · ourSpace";
    invitesApi
      .preview(token)
      .then((data) => setInvite(data.invite))
      .catch((err) => setError(errorMessage(err, "This invitation link is invalid")));
  }, [token]);

  const accept = async () => {
    setJoining(true);
    try {
      const data = await invitesApi.accept(token);
      navigate(`/b/${data.boardId}`, { replace: true });
    } catch (err) {
      setError(errorMessage(err, "Could not join the board"));
      setJoining(false);
    }
  };

  const alreadyIn = invite?.currentRole && invite.currentRole !== null;

  return (
    <div className="flex min-h-full flex-col items-center justify-center bg-zinc-50/60 px-4 py-12">
      <Logo to="/dashboard" className="mb-8" />
      <div className="w-full max-w-sm rounded-lg border border-zinc-200 bg-white p-6 text-center shadow-sm">
        {!invite && !error && <Spinner label="Checking invitation" className="py-6" />}

        {error && (
          <>
            <h1 className="text-lg font-semibold text-zinc-900">Can't use this invitation</h1>
            <p className="mt-2 text-sm text-zinc-600">{error}</p>
            <Link to="/dashboard" className="mt-5 inline-block">
              <Button variant="secondary">Go to dashboard</Button>
            </Link>
          </>
        )}

        {invite && !error && (
          <>
            <p className="text-sm text-zinc-600">{invite.ownerName} invited you to {ROLE_TEXT[invite.role]}</p>
            <h1 className="mt-1 break-words text-lg font-semibold text-zinc-900">{invite.boardTitle}</h1>
            {alreadyIn && (
              <p className="mt-3 text-sm text-zinc-600">
                You already have {invite.currentRole === "owner" ? "owner" : invite.currentRole} access to this board.
              </p>
            )}
            <div className="mt-6 flex justify-center gap-2">
              <Link to="/dashboard">
                <Button variant="secondary">Not now</Button>
              </Link>
              <Button onClick={accept} loading={joining}>
                {alreadyIn ? "Open board" : "Join board"}
              </Button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
