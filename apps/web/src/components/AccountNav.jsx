import React, { useState } from "react";
import { useStore } from "../lib/store.jsx";
import { Link, useNavigation } from "../lib/navigation.jsx";
import { Alert, Icon } from "./UI.jsx";
export default function AccountNav({ active }) {
  const { account, logout } = useStore(),
    { navigate } = useNavigation();
  const [error, setError] = useState(""),
    [busy, setBusy] = useState(false);
  const signOut = async () => {
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      await logout();
      navigate("/dang-nhap");
    } catch (error) {
      setError(error.message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <aside className="account-nav panel">
      <div className="account-identity">
        <span className="avatar">
          {account.name
            .split(" ")
            .slice(-2)
            .map((x) => x[0])
            .join("")}
        </span>
        <div>
          <strong>{account.name}</strong>
          <p>{account.email}</p>
        </div>
      </div>
      <nav aria-label="Tài khoản cá nhân">
        <Link
          to="/tai-khoan"
          aria-current={active === "profile" ? "page" : undefined}
        >
          <Icon name="person" />
          Hồ sơ cá nhân
          <Icon name="chevron" size={16} />
        </Link>
        <Link
          to="/don-hang"
          aria-current={active === "orders" ? "page" : undefined}
        >
          <Icon name="bag" />
          Đơn hàng của tôi
          <Icon name="chevron" size={16} />
        </Link>
        <button className="text-button" disabled={busy} onClick={signOut}>
          <Icon name="logout" />
          Đăng xuất
        </button>
      </nav>
      {error && <Alert>{error}</Alert>}
    </aside>
  );
}
