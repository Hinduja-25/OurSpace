import { LayoutDashboard, LogOut } from "lucide-react";
import { useNavigate } from "react-router-dom";
import { useAuthStore } from "../stores/authStore.js";
import Menu, { MenuItem } from "./ui/Menu.jsx";
import { Avatar } from "./ui/Brand.jsx";

export default function UserMenu() {
  const user = useAuthStore((s) => s.user);
  const logout = useAuthStore((s) => s.logout);
  const navigate = useNavigate();

  if (!user) return null;

  return (
    <Menu
      trigger={({ toggle, open }) => (
        <button type="button" onClick={toggle} aria-haspopup="menu" aria-expanded={open} aria-label="Account menu" className="rounded-full">
          <Avatar user={user} />
        </button>
      )}
    >
      <div className="border-b border-zinc-100 px-3 py-2">
        <p className="truncate text-sm font-medium text-zinc-900">{user.name}</p>
        <p className="truncate text-xs text-zinc-500">{user.email}</p>
      </div>
      <MenuItem icon={LayoutDashboard} onClick={() => navigate("/dashboard")}>
        Dashboard
      </MenuItem>
      <MenuItem
        icon={LogOut}
        onClick={async () => {
          await logout();
          navigate("/login");
        }}
      >
        Log out
      </MenuItem>
    </Menu>
  );
}
