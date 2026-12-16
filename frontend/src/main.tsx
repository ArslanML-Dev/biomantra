import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { BrowserRouter } from "react-router-dom";
import "@fontsource-variable/figtree";
import "@fontsource-variable/fraunces";
import App from "./App";
import { wakeServer } from "./api";
import { ToastProvider } from "./components/Toast";
import "./styles.css";

wakeServer(); // start waking the free backend while the user is still on the user picker

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <BrowserRouter>
      <ToastProvider>
        <App />
      </ToastProvider>
    </BrowserRouter>
  </StrictMode>,
);
