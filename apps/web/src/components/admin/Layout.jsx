import React, { useEffect, useState } from "react";
import { useNavigation, Link } from "../../lib/navigation.jsx";
import { useStore } from "../../lib/store.jsx";
import { Alert, Icon, Loading } from "../UI.jsx";
import "../../style/admin.css";
export function AdminAccess({ children }) {
  const { account, ready, sessionError, retrySession, preview } = useStore(),
    { path, navigate } = useNavigation();
  useEffect(() => {
    if (ready && !account && !sessionError)
      navigate("/dang-nhap?next=" + encodeURIComponent(path), {
        replace: true,
      });
  }, [ready, account, sessionError, path]);
  if (!ready)
    return (
      <div className="admin-access">
        <Loading />
      </div>
    );
  if (sessionError)
    return (
      <div className="admin-access">
        <Alert retry={retrySession}>{sessionError}</Alert>
      </div>
    );
  if (!account)
    return (
      <div className="admin-access">
        <Loading />
      </div>
    );
  if (account.role !== "admin" || preview)
    return (
      <div className="admin-access">
        <h1>Bạn không có quyền quản trị.</h1>
        <Link className="btn secondary" to="/">
          Xem cửa hàng
        </Link>
      </div>
    );
  return <React.Fragment key={account.id}>{children}</React.Fragment>;
}
export default function AdminLayout({
  title,
  section = "products",
  crumbs = [],
  children,
}) {
  const { path, navigate } = useNavigation(),
    { logout } = useStore(),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false);
  const parent =
    section === "orders"
      ? { label: "Đơn hàng", to: "/quan-tri/don-hang" }
      : { label: "Sản phẩm", to: "/quan-tri/san-pham" };
  useEffect(() => {
    document.title = title + " | Quản trị Huy Laptop";
  }, [title]);
  const signOut = async () => {
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      await logout();
      navigate("/dang-nhap?next=" + encodeURIComponent(path), {
        replace: true,
      });
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  };
  const nav = (to, label, icon, active) => (
    <Link
      to={to}
      title={label}
      aria-label={label}
      className={"admin-nav-link " + (active ? "active" : "")}
      aria-current={active ? "page" : undefined}
    >
      <Icon name={icon} />
      <span>{label}</span>
    </Link>
  );
  return (
    <div className="admin-app">
      <a className="skip-link" href="#main">
        Đến nội dung chính
      </a>
      <aside className="admin-sidebar">
        <div>
          <Link
            to="/quan-tri/san-pham"
            className="admin-brand"
            aria-label="Huy Laptop quản trị"
          >
            <Icon name="laptop" size={26} />
            <div>
              <strong>HUY LAPTOP</strong>
              <small>QUẢN TRỊ</small>
            </div>
          </Link>
          <nav aria-label="Menu quản trị">
            {nav(
              "/quan-tri/san-pham",
              "Sản phẩm",
              "laptop",
              section === "products",
            )}
            {nav("/quan-tri/don-hang", "Đơn hàng", "bag", section === "orders")}
          </nav>
        </div>
        <div className="admin-sidebar-bottom">
          {nav("/", "Xem cửa hàng", "bag", false)}
          <button
            className="admin-nav-link"
            aria-label="Đăng xuất"
            title="Đăng xuất"
            onClick={signOut}
            disabled={busy}
          >
            <Icon name="logout" />
            <span>Đăng xuất</span>
          </button>
        </div>
      </aside>
      <header className="admin-topbar">
        <nav aria-label="Đường dẫn trang">
          <ol>
            <li>
              <Link to="/quan-tri/san-pham">Quản trị</Link>
            </li>
            <li>
              <Icon name="chevron" size={16} />
              {crumbs.length ? (
                <Link to={parent.to}>{parent.label}</Link>
              ) : (
                <span aria-current="page">{parent.label}</span>
              )}
            </li>
            {crumbs.map((c, i) => (
              <li key={i}>
                <Icon name="chevron" size={16} />
                {c.to ? (
                  <Link to={c.to}>{c.label}</Link>
                ) : (
                  <span aria-current="page">{c.label}</span>
                )}
              </li>
            ))}
          </ol>
        </nav>
        <div className="admin-profile">
          <span className="admin-avatar">QT</span>
          <span>Quản trị viên</span>
        </div>
      </header>
      <main id="main" className="admin-main">
        {error && <Alert>{error}</Alert>}
        {children}
      </main>
    </div>
  );
}
