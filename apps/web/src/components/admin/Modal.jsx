import React, { useEffect, useId, useRef } from "react";
import { Icon } from "../UI.jsx";
export default function Modal({
  title,
  onClose,
  busy = false,
  children,
  wide = false,
  returnFocusRef,
  fallbackFocusRef,
  className = "",
}) {
  const ref = useRef(),
    id = useId();
  useEffect(() => {
    const previous = returnFocusRef?.current ?? document.activeElement,
      dialog = ref.current,
      overflow = document.body.style.overflow;
    dialog.showModal();
    document.body.style.overflow = "hidden";
    return () => {
      dialog.close();
      document.body.style.overflow = overflow;
      if (previous?.isConnected && previous.getClientRects().length)
        previous.focus();
      else
        (
          fallbackFocusRef?.current ??
          document.querySelector(".admin-heading h1")
        )?.focus();
    };
  }, []);
  return (
    <dialog
      ref={ref}
      className={"admin-modal " + (wide ? "wide " : "") + className}
      aria-labelledby={id}
      onCancel={(e) => {
        e.preventDefault();
        if (!busy) onClose();
      }}
    >
      <div className="admin-modal-heading">
        <h2 id={id}>{title}</h2>
        <button
          className="icon-button"
          type="button"
          aria-label="Đóng"
          onClick={onClose}
          disabled={busy}
        >
          <Icon name="close" />
        </button>
      </div>
      {children}
    </dialog>
  );
}
