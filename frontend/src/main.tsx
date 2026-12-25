import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { BrowserRouter } from "react-router-dom";
import "@fontsource-variable/anek-latin/wdth.css";
import "@fontsource-variable/anek-devanagari/wght.css";
import App from "./App";
import { wakeServer } from "./api";
import { ToastProvider } from "./components/Toast";
import { ThemeProvider } from "./theme";
import "./styles.css";

wakeServer(); // start waking the free backend while the page is still loading

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <BrowserRouter>
      <ThemeProvider>
        <ToastProvider>
          <App />
        </ToastProvider>
      </ThemeProvider>
    </BrowserRouter>
  </StrictMode>,
);
