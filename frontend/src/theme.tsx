// Day or night colours: follows the phone until the person picks one. index.html sets it before the first paint.
import { createContext, useContext, useEffect, useState, type ReactNode } from "react";

export type Theme = "light" | "dark";
const ThemeContext = createContext<{ theme: Theme; flip: () => void }>({ theme: "light", flip: () => undefined });
export const useTheme = () => useContext(ThemeContext);

export function ThemeProvider({ children }: { children: ReactNode }) {
  const [theme, setTheme] = useState<Theme>(document.documentElement.dataset.theme === "dark" ? "dark" : "light");
  useEffect(() => { document.documentElement.dataset.theme = theme; }, [theme]);
  const flip = () => setTheme((now) => {
    const next = now === "dark" ? "light" : "dark";
    localStorage.setItem("theme", next);
    return next;
  });
  return <ThemeContext.Provider value={{ theme, flip }}>{children}</ThemeContext.Provider>;
}
