import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { boardsApi } from "../../api/endpoints.js";
import { errorMessage } from "../../api/client.js";
import { parseJoinInput } from "../../lib/joinInput.js";
import Modal from "../ui/Modal.jsx";
import Button from "../ui/Button.jsx";
import TextField from "../ui/TextField.jsx";

export function CreateBoardDialog({ open, onClose }) {
  const navigate = useNavigate();
  const [title, setTitle] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (open) {
      setTitle("");
      setError("");
    }
  }, [open]);

  const submit = async (e) => {
    e.preventDefault();
    setLoading(true);
    setError("");
    try {
      const { board } = await boardsApi.create(title.trim());
      navigate(`/b/${board.id}`);
    } catch (err) {
      setError(errorMessage(err, "Could not create the board"));
      setLoading(false);
    }
  };

  return (
    <Modal open={open} title="New board" onClose={onClose}>
      <form onSubmit={submit} className="space-y-4">
        <TextField
          label="Name"
          placeholder="Untitled Board"
          maxLength={100}
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          error={error}
        />
        <div className="flex justify-end gap-2">
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" loading={loading}>
            Create board
          </Button>
        </div>
      </form>
    </Modal>
  );
}

export function JoinBoardDialog({ open, onClose }) {
  const navigate = useNavigate();
  const [value, setValue] = useState("");
  const [error, setError] = useState("");

  useEffect(() => {
    if (open) {
      setValue("");
      setError("");
    }
  }, [open]);

  const submit = (e) => {
    e.preventDefault();
    const parsed = parseJoinInput(value);

    if (!parsed) {
      setError("Paste an invitation link, an invitation code, or a board link.");
      return;
    }

    onClose();
    navigate(parsed.type === "invite" ? `/join/${parsed.token}` : `/b/${parsed.id}`);
  };

  return (
    <Modal open={open} title="Join a board" onClose={onClose}>
      <form onSubmit={submit} className="space-y-4">
        <TextField
          label="Invitation link or code"
          placeholder="https://…/join/…"
          value={value}
          onChange={(e) => setValue(e.target.value)}
          error={error}
          hint="A board link only works if the owner has already shared the board with you."
        />
        <div className="flex justify-end gap-2">
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit">Continue</Button>
        </div>
      </form>
    </Modal>
  );
}

export function RenameBoardDialog({ board, onClose, onRenamed }) {
  const [title, setTitle] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (board) {
      setTitle(board.title);
      setError("");
      setLoading(false);
    }
  }, [board]);

  const submit = async (e) => {
    e.preventDefault();
    if (!title.trim()) {
      setError("Name must be between 1 and 100 characters");
      return;
    }

    setLoading(true);
    try {
      const { board: updated } = await boardsApi.rename(board.id, title.trim());
      onRenamed(updated);
      onClose();
    } catch (err) {
      setError(errorMessage(err, "Could not rename the board"));
      setLoading(false);
    }
  };

  return (
    <Modal open={Boolean(board)} title="Rename board" onClose={onClose}>
      <form onSubmit={submit} className="space-y-4">
        <TextField label="Name" maxLength={100} value={title} onChange={(e) => setTitle(e.target.value)} error={error} />
        <div className="flex justify-end gap-2">
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" loading={loading}>
            Save
          </Button>
        </div>
      </form>
    </Modal>
  );
}
