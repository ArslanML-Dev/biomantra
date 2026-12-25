import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

// Same path as on the live site (vercel.json): /api/admin/* goes to the backend, so the admin cookie is first-party.
const proxy = { "/api/admin": { target: "http://localhost:8000", rewrite: (path: string) => path.replace(/^\/api/, "") } };

export default defineConfig({ plugins: [react()], server: { proxy }, preview: { proxy } });
