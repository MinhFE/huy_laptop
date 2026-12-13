import React, {
  createContext,
  useContext,
  useEffect,
  useRef,
  useState,
} from "react";
import { useNavigation } from "./navigation.jsx";
import { productService, accountService } from "./services.js";
import { toggleComparison } from "./catalog.js";
import { useCommerce } from "./commerce.jsx";
const Store = createContext(null);
function readComparison() {
  try {
    const raw = JSON.parse(localStorage.getItem("huy-laptop-compare") || "[]");
    return Array.isArray(raw)
      ? [
          ...new Set(
            raw.filter(
              (x) => typeof x === "string" && /^[A-Z0-9]{1,40}$/.test(x),
            ),
          ),
        ].slice(0, 3)
      : [];
  } catch {
    return [];
  }
}
export function StoreProvider({ children }) {
  const { preview } = useNavigation();
  const [fixture, setFixture] = useState(null);
  const [comparison, setComparison] = useState(readComparison);
  const [account, setAccount] = useState(null);
  const [accountGeneration, setAccountGeneration] = useState(0);
  const [loadedMode, setLoadedMode] = useState(null);
  const [sessionError, setSessionError] = useState("");
  const [sessionAttempt, setSessionAttempt] = useState(0);
  const authVersion = useRef(0);
  const pendingAccountAction = useRef(null);
  useEffect(() => {
    const version = ++authVersion.current;
    let active = true;
    const abort = new AbortController();
    setLoadedMode(null);
    setSessionError("");
    setFixture(null);
    setAccount(null);
    if (import.meta.env.DEV && preview) {
      import("../preview/fixtures.js").then(({ createPreview }) => {
        if (!active) return;
        const data = createPreview();
        setFixture(data);
        setAccount(data.account);
        setComparison(["M1L001", "M1L004"]);
        setLoadedMode(true);
      });
    } else {
      setComparison(readComparison());
      accountService
        .session(abort.signal)
        .then(({ account }) => {
          if (active && authVersion.current === version) {
            setAccount(account);
            setLoadedMode(false);
          }
        })
        .catch((error) => {
          if (
            active &&
            authVersion.current === version &&
            !abort.signal.aborted
          ) {
            setSessionError(error.message);
            setLoadedMode(false);
          }
        });
    }
    return () => {
      active = false;
      abort.abort();
      authVersion.current++;
      pendingAccountAction.current = null;
    };
  }, [preview, sessionAttempt]);
  useEffect(() => {
    if (!preview)
      try {
        localStorage.setItem("huy-laptop-compare", JSON.stringify(comparison));
      } catch {}
  }, [comparison, preview]);
  const service = preview && fixture ? fixture.service : productService;
  const changeComparison = (sku) =>
    setComparison((previous) => toggleComparison(previous, sku));
  const requirePreview = () => {
    if (!preview || !fixture)
      throw new Error("Chức năng này chưa sẵn sàng. Vui lòng thử lại sau.");
  };
  const runMutation = async (
    work,
    apply = (result) => result,
    { protectedAction = true } = {},
  ) => {
    if (pendingAccountAction.current !== null)
      throw new Error("Vui lòng chờ thao tác hiện tại hoàn tất rồi thử lại.");
    const version = ++authVersion.current;
    pendingAccountAction.current = version;
    try {
      const result = await work();
      if (authVersion.current !== version)
        throw new Error("Phiên làm việc đã thay đổi. Vui lòng thử lại.");
      apply(result);
      return result;
    } catch (error) {
      if (
        protectedAction &&
        error.status === 401 &&
        authVersion.current === version
      )
        setAccount(null);
      throw error;
    } finally {
      if (pendingAccountAction.current === version)
        pendingAccountAction.current = null;
    }
  };
  const accountAction = (
    work,
    { clearCommerce = false, protectedAction = false } = {},
  ) =>
    runMutation(
      work,
      (result) => {
        setAccount(result.account ?? null);
        setSessionError("");
        if (clearCommerce) setAccountGeneration((n) => n + 1);
      },
      { protectedAction },
    );
  const login = async (values) => {
    if (!preview)
      return accountAction(() => accountService.login(values), {
        clearCommerce: true,
      });
    requirePreview();
    setAccount(fixture.account);
  };
  const register = async (values) => {
    if (!preview)
      return accountAction(() => accountService.register(values), {
        clearCommerce: true,
      });
    requirePreview();
    setAccount({
      ...fixture.account,
      name: values.name,
      email: values.email,
      phone: "",
      address: "",
    });
  };
  const logout = async () => {
    if (!preview)
      return accountAction(accountService.logout, { clearCommerce: true });
    setAccount(null);
  };
  const saveProfile = async (values) => {
    if (!preview)
      return accountAction(() => accountService.saveProfile(values), {
        protectedAction: true,
      });
    requirePreview();
    setAccount((previous) => ({
      ...previous,
      name: values.name,
      phone: values.phone,
      address: values.address,
    }));
  };
  const commerce = useCommerce({
    preview,
    fixture,
    account,
    accountGeneration,
    runMutation,
  });
  return (
    <Store.Provider
      value={{
        preview,
        ready: loadedMode === preview,
        sessionError,
        retrySession: () => setSessionAttempt((x) => x + 1),
        service,
        comparison,
        changeComparison,
        clearComparison: () => setComparison([]),
        account,
        accountGeneration,
        login,
        register,
        logout,
        saveProfile,
        runAdminMutation: (work) => runMutation(work),
        ...commerce,
        fixture,
      }}
    >
      {children}
    </Store.Provider>
  );
}
export const useStore = () => useContext(Store);

export function useProducts(skus) {
  const { service, ready } = useStore();
  const [state, setState] = useState({ items: [], loading: true, error: "" });
  const [attempt, setAttempt] = useState(0);
  const key = skus.join(",");
  useEffect(() => {
    if (!ready) return;
    const abort = new AbortController();
    setState({ items: [], loading: !!skus.length, error: "" });
    Promise.all(skus.map((sku) => service.getProduct(sku, abort.signal)))
      .then((items) => {
        if (!abort.signal.aborted)
          setState({ items, loading: false, error: "" });
      })
      .catch((error) => {
        if (!abort.signal.aborted)
          setState({ items: [], loading: false, error: error.message });
      });
    return () => abort.abort();
  }, [key, service, ready, attempt]);
  return { ...state, retry: () => setAttempt((x) => x + 1) };
}
