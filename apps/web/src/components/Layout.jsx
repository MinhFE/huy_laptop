import React, { useEffect, useState } from "react";
import { Link, useNavigation } from "../lib/navigation.jsx";
import { useStore } from "../lib/store.jsx";
import { itemCount } from "../lib/format.js";
import { Icon } from "./UI.jsx";

function Header({ active }) {
  const { query, navigate } = useNavigation();
  const { account, cart } = useStore();
  const [search, setSearch] = useState(query.get("search") || "");
  useEffect(() => {
    setSearch(query.get("search") || "");
  }, [query.toString()]);
  return (
    <header className="store-header" data-component="huy-store-header-v1">
      <div className="header-main container">
        <Link className="brand" to="/">
          <Icon name="laptop" size={24} />
          <span>HUY LAPTOP</span>
        </Link>
        <form
          role="search"
          className="header-search"
          onSubmit={(event) => {
            event.preventDefault();
            navigate(
              "/?" +
                new URLSearchParams(
                  search.trim() ? { search: search.trim() } : {},
                ),
            );
          }}
        >
          <button type="submit" aria-label="Tìm kiếm">
            <Icon name="search" />
          </button>
          <input
            aria-label="Tìm tên máy hoặc hãng"
            type="search"
            maxLength={120}
            placeholder="Tìm tên máy hoặc hãng..."
            value={search}
            onChange={(event) => setSearch(event.target.value)}
          />
        </form>
        <div className="header-actions">
          <Link to={account ? "/tai-khoan" : "/dang-nhap"}>
            <Icon name="person" />
            <span>Tài khoản</span>
          </Link>
          <Link to="/gio-hang">
            <Icon name="cart" />
            <span>Giỏ hàng</span>
            <span
              className="cart-count"
              aria-label={itemCount(cart) + " sản phẩm"}
            >
              {itemCount(cart)}
            </span>
          </Link>
        </div>
      </div>
      <div className="header-nav-border">
        <nav className="header-nav container" aria-label="Điều hướng chính">
          {[
            ["laptop", "/", "Laptop"],
            ["compare", "/so-sanh", "So sánh"],
            ["advisor", "/tu-van", "Tư vấn chọn máy"],
          ].map(([key, to, label]) => (
            <Link
              key={key}
              to={to}
              aria-current={active === key ? "page" : undefined}
            >
              {label}
            </Link>
          ))}
        </nav>
      </div>
    </header>
  );
}
export function Breadcrumb({ items }) {
  if (!items?.length) return null;
  const full = [{ label: "Trang chủ", to: "/" }, ...items];
  return (
    <div className="breadcrumb" data-component="huy-breadcrumb-v1">
      <nav className="container" aria-label="Đường dẫn trang">
        <ol>
          {full.map((item, index) => (
            <li
              key={index}
              className={index === full.length - 1 ? "current" : ""}
            >
              {index > 0 && <Icon name="chevron" size={16} />}
              {index === full.length - 1 ? (
                <span aria-current="page" title={item.label}>
                  {item.label}
                </span>
              ) : (
                <Link to={item.to}>{item.label}</Link>
              )}
            </li>
          ))}
        </ol>
      </nav>
    </div>
  );
}
export default function Layout({ active, crumbs, children, title }) {
  useEffect(() => {
    document.title = (title ? title + " — " : "") + "Huy Laptop";
  }, [title]);
  return (
    <>
      <a href="#main" className="skip-link">
        Đến nội dung chính
      </a>
      <Header active={active} />
      <Breadcrumb items={crumbs} />
      {children}
      <footer className="store-footer" data-component="huy-store-footer-v1">
        Huy Laptop
      </footer>
    </>
  );
}
