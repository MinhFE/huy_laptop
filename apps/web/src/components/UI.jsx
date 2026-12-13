import React, { useId, useState } from "react";
import { Link } from "../lib/navigation.jsx";

const paths = {
  laptop: "M4 4h16v12H4z M2 19h20 M9 19v1h6v-1",
  search: "M21 21l-5-5 M10.5 18a7.5 7.5 0 1 0 0-15 7.5 7.5 0 0 0 0 15",
  person: "M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8 M4 21v-2c0-5 16-5 16 0v2z",
  cart: "M2 3h3l3 12h11l3-9H6 M9 20h.01 M18 20h.01",
  chevron: "m9 6 6 6-6 6",
  chevronLeft: "m15 6-6 6 6 6",
  arrow: "M4 12h16 m-6-6 6 6-6 6",
  back: "M20 12H4 m6-6-6 6 6 6",
  close: "m6 6 12 12 M18 6 6 18",
  plus: "M12 5v14 M5 12h14",
  minus: "M5 12h14",
  chat: "M3 4h18v14H8l-5 4z M7 8h10 M7 12h7",
  lock: "M6 10h12v11H6z M8 10V7a4 4 0 0 1 8 0v3 M12 14v3",
  compare: "M12 3v17 M6 20h12 M3 7h18 M6 7l-4 8h8z M18 7l-4 8h8z",
  check: "m5 12 4 4L19 6",
  circleCheck: "M22 12a10 10 0 1 1-4-8 M6 11l5 5L22 2",
  eye: "M2 12c5-9 15-9 20 0-5 9-15 9-20 0 M15 12a3 3 0 1 0-6 0 3 3 0 0 0 6 0",
  bag: "M5 7h14v14H5z M9 7V5a3 3 0 0 1 6 0v2",
  logout: "M9 3H3v18h6 M8 12h13 m-5-5 5 5-5 5",
  info: "M12 8h.01 M12 11v6 M22 12a10 10 0 1 1-20 0 10 10 0 0 1 20 0",
  trash: "M3 6h18 M9 6V3h6v3 M5 6l1 15h12l1-15 M10 10v7 M14 10v7",
  tune: "M3 6h8 M15 6h6 M11 3v6 M3 18h8 M15 18h6 M11 15v6 M3 12h13 M20 12h1 M16 9v6",
  refresh: "M21 4v6h-6 M20 10A8 8 0 1 0 20 17",
  pin: "M12 22s8-8 8-14A8 8 0 0 0 4 8c0 6 8 14 8 14 M15 8a3 3 0 1 0-6 0 3 3 0 0 0 6 0",
  save: "M3 3h15l3 3v15H3z M7 3v6h10V3 M7 21v-8h10v8",
  robot: "M4 7h16v13H4z M12 7V3 M9 3h6 M8 12h.01 M16 12h.01 M8 16h8",
  keyboard:
    "M2 5h20v14H2z M6 9h.01 M10 9h.01 M14 9h.01 M18 9h.01 M6 13h.01 M10 13h.01 M14 13h.01 M18 13h.01 M7 16h10",
  clock: "M12 7v5l3 3 M22 12a10 10 0 1 1-20 0 10 10 0 0 1 20 0",
};
export function Icon({ name, size = 20, ...props }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
      {...props}
    >
      <path d={paths[name] || paths.laptop} />
    </svg>
  );
}
export function Alert({ children, retry }) {
  return (
    <div className="notice" role="alert">
      <Icon name="info" />
      <div>{children}</div>
      {retry && (
        <button className="btn secondary" onClick={retry}>
          Thử lại
        </button>
      )}
    </div>
  );
}
export function Empty({
  title,
  children,
  to = "/",
  action = "Chọn laptop",
  icon = "laptop",
}) {
  return (
    <div className="empty panel">
      <Icon name={icon} size={40} />
      <h2>{title}</h2>
      <p>{children}</p>
      <Link className="btn" to={to}>
        {action}
      </Link>
    </div>
  );
}
export function Loading({ label = "Đang tải dữ liệu…" }) {
  return (
    <div className="loading" role="status">
      <span className="loading-dot" />
      {label}
    </div>
  );
}
export function PageHeading({ title, subtitle, children }) {
  return (
    <div className="page-heading">
      <div>
        <h1>{title}</h1>
        {subtitle && <p>{subtitle}</p>}
      </div>
      {children && <div className="row wrap">{children}</div>}
    </div>
  );
}
export function Field({ label, error, hint, required, children, ...input }) {
  const id = useId();
  return (
    <div className="field">
      <label htmlFor={id}>
        {label}
        {required && (
          <span className="required" aria-hidden="true">
            {" "}
            *
          </span>
        )}
      </label>
      {children ? (
        children(id)
      ) : (
        <input
          id={id}
          {...input}
          required={required}
          aria-invalid={!!error}
          aria-describedby={error || hint ? id + "-help" : undefined}
        />
      )}
      {(error || hint) && (
        <small id={id + "-help"} className={error ? "field-error" : "muted"}>
          {error || hint}
        </small>
      )}
    </div>
  );
}
export function PasswordField({
  label = "Mật khẩu",
  error,
  hint,
  autoComplete = "current-password",
  ...props
}) {
  const [show, setShow] = useState(false);
  return (
    <Field label={label} error={error} hint={hint} required>
      {(id) => (
        <div className="password-input">
          <input
            id={id}
            type={show ? "text" : "password"}
            {...props}
            autoComplete={autoComplete}
            required
            aria-invalid={!!error}
            aria-describedby={error || hint ? id + "-help" : undefined}
          />
          <button
            type="button"
            className="icon-button"
            onClick={() => setShow(!show)}
            aria-label={(show ? "Ẩn " : "Hiện ") + label.toLowerCase()}
            aria-pressed={show}
          >
            <Icon name="eye" />
          </button>
        </div>
      )}
    </Field>
  );
}
export function Quantity({
  value,
  onChange,
  max = 99,
  disabled = false,
  label = "Số lượng",
}) {
  return (
    <div className="quantity" role="group" aria-label={label}>
      <button
        type="button"
        disabled={disabled || value <= 1}
        aria-label={"Giảm " + label.toLowerCase()}
        onClick={() => onChange(value - 1)}
      >
        <Icon name="minus" size={16} />
      </button>
      <output aria-live="polite">{value}</output>
      <button
        type="button"
        disabled={disabled || value >= max}
        aria-label={"Tăng " + label.toLowerCase()}
        onClick={() => onChange(value + 1)}
      >
        <Icon name="plus" size={16} />
      </button>
    </div>
  );
}
