import React, { useEffect } from "react";
import { NavigationProvider, useNavigation } from "./lib/navigation.jsx";
import { StoreProvider, useStore } from "./lib/store.jsx";
import Layout from "./components/Layout.jsx";
import { Alert, Empty, Loading } from "./components/UI.jsx";
import Catalog from "./pages/Catalog.jsx";
import Product from "./pages/Product.jsx";
import Compare from "./pages/Compare.jsx";
import Advisor from "./pages/Advisor.jsx";
import { Auth, Profile } from "./pages/Account.jsx";
import {
  Cart,
  Checkout,
  Orders,
  OrderDetail,
  OrderSuccess,
} from "./pages/Commerce.jsx";
import AdminLayout, { AdminAccess } from "./components/admin/Layout.jsx";
import AdminProducts from "./pages/admin/Products.jsx";
import AdminProductForm from "./pages/admin/ProductForm.jsx";
import AdminOrders from "./pages/admin/Orders.jsx";
import AdminOrderDetail from "./pages/admin/OrderDetail.jsx";

function RequireAccount({ children, commerce = false }) {
  const {
      account,
      sessionError,
      retrySession,
      commerceReady,
      commerceError,
      retryCommerce,
    } = useStore(),
    { path, navigate } = useNavigation();
  useEffect(() => {
    if (!account && !sessionError)
      navigate("/dang-nhap?next=" + encodeURIComponent(path), {
        replace: true,
      });
  }, [account, path, sessionError]);
  if (sessionError)
    return (
      <Layout title="Tài khoản">
        <main id="main" className="container page">
          <Alert retry={retrySession}>{sessionError}</Alert>
        </main>
      </Layout>
    );
  if (account && commerce && (!commerceReady || commerceError))
    return (
      <Layout title="Huy Laptop">
        <main id="main" className="container page">
          {commerceError ? (
            <Alert retry={retryCommerce}>{commerceError}</Alert>
          ) : (
            <Loading />
          )}
        </main>
      </Layout>
    );
  return account ? (
    children
  ) : (
    <Layout title="Đăng nhập">
      <main id="main" className="container page">
        <Loading />
      </main>
    </Layout>
  );
}
function Routes() {
  const { path } = useNavigation(),
    { ready } = useStore();
  if (path === "/quan-tri" || path.startsWith("/quan-tri/")) {
    let adminPage;
    if (path === "/quan-tri" || path === "/quan-tri/san-pham")
      adminPage = <AdminProducts />;
    else if (path === "/quan-tri/san-pham/them")
      adminPage = <AdminProductForm key="create" />;
    else if (/^\/quan-tri\/san-pham\/[A-Z0-9]+\/sua$/.test(path))
      adminPage = <AdminProductForm key={path} sku={path.split("/")[3]} />;
    else if (path === "/quan-tri/don-hang") adminPage = <AdminOrders />;
    else if (/^\/quan-tri\/don-hang\/[^/]+$/.test(path))
      adminPage = <AdminOrderDetail key={path} id={path.split("/")[3]} />;
    else
      adminPage = (
        <AdminLayout title="Không tìm thấy trang">
          <Alert>Không tìm thấy trang quản trị.</Alert>
        </AdminLayout>
      );
    return <AdminAccess>{adminPage}</AdminAccess>;
  }
  if (!ready)
    return (
      <Layout title="Huy Laptop">
        <main id="main" className="container page">
          <Loading />
        </main>
      </Layout>
    );
  if (path === "/") return <Catalog />;
  if (/^\/san-pham\/[A-Z0-9]+$/.test(path))
    return <Product key={path} sku={path.split("/")[2]} />;
  if (path === "/so-sanh") return <Compare />;
  if (path === "/tu-van") return <Advisor />;
  if (path === "/dang-nhap") return <Auth key="login" />;
  if (path === "/dang-ky") return <Auth key="register" registering />;
  let page;
  if (path === "/tai-khoan") page = <Profile />;
  else if (path === "/gio-hang") page = <Cart />;
  else if (path === "/thanh-toan") page = <Checkout />;
  else if (path === "/don-hang") page = <Orders />;
  else if (/^\/don-hang\/[^/]+$/.test(path))
    page = <OrderDetail key={path} id={path.split("/")[2]} />;
  else if (/^\/dat-hang-thanh-cong\/[^/]+$/.test(path))
    page = <OrderSuccess id={path.split("/")[2]} />;
  if (page)
    return (
      <RequireAccount commerce={path !== "/tai-khoan"}>{page}</RequireAccount>
    );
  return (
    <Layout
      title="Không tìm thấy trang"
      crumbs={[{ label: "Không tìm thấy trang" }]}
    >
      <main id="main" className="container page">
        <Empty title="Không tìm thấy trang">
          Đường dẫn có thể đã thay đổi. Hãy quay lại danh mục laptop.
        </Empty>
      </main>
    </Layout>
  );
}
export default function App() {
  return (
    <NavigationProvider>
      <StoreProvider>
        <Routes />
      </StoreProvider>
    </NavigationProvider>
  );
}
