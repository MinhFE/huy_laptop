import React, {
  createContext,
  useContext,
  useEffect,
  useMemo,
  useSyncExternalStore,
} from "react";
const Navigation = createContext(null);
const subscribe = (listener) => {
  window.addEventListener("popstate", listener);
  return () => window.removeEventListener("popstate", listener);
};
const snapshot = () => location.pathname + location.search;

export function NavigationProvider({ children }) {
  const locationKey = useSyncExternalStore(subscribe, snapshot);
  const value = useMemo(() => {
    const url = new URL(locationKey, location.origin);
    const preview =
      import.meta.env.DEV &&
      (url.pathname === "/__preview" || url.pathname.startsWith("/__preview/"));
    const path = (preview ? url.pathname.slice(10) : url.pathname) || "/";
    const href = (to) => (preview ? "/__preview" : "") + to;
    const navigate = (to, { replace = false } = {}) => {
      window.history[replace ? "replaceState" : "pushState"]({}, "", href(to));
      window.dispatchEvent(new PopStateEvent("popstate"));
    };
    return {
      path,
      query: url.searchParams,
      locationKey,
      preview,
      href,
      navigate,
    };
  }, [locationKey]);
  useEffect(() => {
    window.scrollTo(0, 0);
  }, [value.path]);
  return <Navigation.Provider value={value}>{children}</Navigation.Provider>;
}
export const useNavigation = () => useContext(Navigation);
export function Link({ to, children, onClick, ...props }) {
  const { href, navigate } = useNavigation();
  return (
    <a
      {...props}
      href={href(to)}
      onClick={(event) => {
        onClick?.(event);
        if (
          !event.defaultPrevented &&
          event.button === 0 &&
          !event.ctrlKey &&
          !event.metaKey &&
          !event.shiftKey &&
          !event.altKey &&
          !props.target
        ) {
          event.preventDefault();
          navigate(to);
        }
      }}
    >
      {children}
    </a>
  );
}
