import React, { useState } from "react";
import Layout from "../components/Layout.jsx";
import AccountNav from "../components/AccountNav.jsx";
import { Alert, Field, Icon, PasswordField } from "../components/UI.jsx";
import { Link, useNavigation } from "../lib/navigation.jsx";
import { useStore } from "../lib/store.jsx";
import { safeReturnPath } from "../lib/catalog.js";

export function Auth({ registering = false }) {
  const { login, register } = useStore(),
    { navigate, query } = useNavigation();
  const [values, setValues] = useState({
    name: "",
    email: "",
    password: "",
    confirm: "",
  });
  const [errors, setErrors] = useState({}),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false);
  const input = (key) => ({
    value: values[key],
    onChange: (e) => {
      setValues({ ...values, [key]: e.target.value });
      setErrors({ ...errors, [key]: "" });
    },
  });
  const submit = async (e) => {
    e.preventDefault();
    if (busy) return;
    setError("");
    if (registering && values.password !== values.confirm) {
      setErrors({ confirm: "Mật khẩu xác nhận chưa khớp." });
      return;
    }
    if (registering && !values.name.trim()) {
      setErrors({ name: "Vui lòng nhập họ và tên." });
      return;
    }
    setBusy(true);
    try {
      const result = await (registering
        ? register({ ...values, name: values.name.trim() })
        : login(values));
      navigate(
        query.get("next")
          ? safeReturnPath(query.get("next"))
          : result?.account?.role === "admin"
            ? "/quan-tri/san-pham"
            : "/",
      );
    } catch (error) {
      setError(error.message);
    } finally {
      setBusy(false);
    }
  };
  const next = query.get("next")
    ? "?next=" + encodeURIComponent(safeReturnPath(query.get("next")))
    : "";
  return (
    <Layout
      title={registering ? "Đăng ký" : "Đăng nhập"}
      crumbs={[{ label: registering ? "Đăng ký" : "Đăng nhập" }]}
    >
      <main
        id="main"
        className={"auth-page " + (registering ? "register-page" : "")}
      >
        <div className="auth-wrap">
          <section className="auth-card panel">
            <div className="auth-heading">
              {!registering && (
                <span className="auth-icon">
                  <Icon name="person" size={24} />
                </span>
              )}
              <h1>
                {registering ? "Đăng ký tài khoản" : "Đăng nhập tài khoản"}
              </h1>
              <p>
                {registering
                  ? "Tạo tài khoản khách hàng để lưu giỏ hàng và đặt hàng."
                  : "Đăng nhập để quản lý giỏ hàng và theo dõi đơn hàng của bạn."}
              </p>
            </div>
            <form onSubmit={submit} className="form-stack">
              {registering && (
                <Field
                  label="Họ và tên"
                  required
                  autoComplete="name"
                  maxLength={120}
                  placeholder="Nguyễn Văn A"
                  error={errors.name}
                  {...input("name")}
                />
              )}
              <Field
                label="Email"
                type="email"
                required
                autoComplete="email"
                maxLength={254}
                placeholder="vidu@email.com"
                {...input("email")}
              />
              <PasswordField
                placeholder="Nhập mật khẩu"
                minLength={registering ? 8 : undefined}
                maxLength={128}
                autoComplete={registering ? "new-password" : "current-password"}
                hint={registering ? "Tối thiểu 8 ký tự" : undefined}
                {...input("password")}
              />
              {registering && (
                <PasswordField
                  label="Xác nhận mật khẩu"
                  placeholder="Nhập lại mật khẩu"
                  autoComplete="new-password"
                  error={errors.confirm}
                  {...input("confirm")}
                />
              )}
              {error && <Alert>{error}</Alert>}
              <button className="btn full" disabled={busy} type="submit">
                {busy
                  ? "Đang xử lý…"
                  : registering
                    ? "Tạo tài khoản"
                    : "Đăng nhập"}
                {!registering && <Icon name="arrow" />}
              </button>
            </form>
            <p className="auth-switch">
              {registering ? "Đã có tài khoản?" : "Chưa có tài khoản?"}{" "}
              <Link to={(registering ? "/dang-nhap" : "/dang-ky") + next}>
                {registering ? "Đăng nhập tại đây" : "Đăng ký ngay"}
              </Link>
            </p>
          </section>
          <Link className="auth-back" to="/">
            <Icon name="back" />
            Quay lại danh mục laptop
          </Link>
        </div>
      </main>
    </Layout>
  );
}
export function Profile() {
  const { account, saveProfile } = useStore();
  const [values, setValues] = useState({
    name: account.name,
    phone: account.phone,
    address: account.address,
  });
  const [error, setError] = useState(""),
    [saved, setSaved] = useState(false),
    [busy, setBusy] = useState(false);
  const change = (key) => (e) => {
    setValues({ ...values, [key]: e.target.value });
    setSaved(false);
  };
  const submit = async (e) => {
    e.preventDefault();
    if (busy) return;
    if (!values.name.trim()) {
      setError("Vui lòng nhập họ và tên.");
      return;
    }
    setBusy(true);
    setError("");
    setSaved(false);
    try {
      await saveProfile({ ...values, name: values.name.trim() });
      setSaved(true);
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <Layout title="Hồ sơ cá nhân" crumbs={[{ label: "Hồ sơ cá nhân" }]}>
      <main id="main" className="container page account-layout profile-layout">
        <AccountNav active="profile" />
        <section className="panel profile-panel">
          <div className="section-heading">
            <h1>Hồ sơ cá nhân</h1>
            <p className="muted">Quản lý thông tin liên hệ phục vụ nhận hàng</p>
          </div>
          {saved && (
            <p className="notice success-notice" role="status">
              <Icon name="circleCheck" />
              Đã lưu thông tin cá nhân.
            </p>
          )}
          <form onSubmit={submit} className="form-stack">
            <Field
              label="Họ và tên"
              required
              autoComplete="name"
              maxLength={120}
              value={values.name}
              onChange={change("name")}
            />
            <Field
              label="Email"
              value={account.email}
              readOnly
              hint="Email đăng ký không thể thay đổi."
            />
            <Field
              label="Số điện thoại"
              type="tel"
              autoComplete="tel"
              pattern="[+0-9 ()-]{9,20}"
              maxLength={20}
              placeholder="Ví dụ: 0912 345 678"
              value={values.phone}
              onChange={change("phone")}
            />
            <Field label="Địa chỉ nhận hàng">
              {(id) => (
                <textarea
                  id={id}
                  autoComplete="street-address"
                  maxLength={500}
                  rows={4}
                  placeholder="Số nhà, đường, phường/xã, tỉnh/thành phố..."
                  value={values.address}
                  onChange={change("address")}
                />
              )}
            </Field>
            {error && <Alert>{error}</Alert>}
            <div className="form-actions">
              <button className="btn" disabled={busy}>
                <Icon name="save" />
                {busy ? "Đang lưu…" : "Lưu thay đổi"}
              </button>
            </div>
          </form>
        </section>
      </main>
    </Layout>
  );
}
